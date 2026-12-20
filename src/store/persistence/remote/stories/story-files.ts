// Keeps each story's Twee file in online storage up to date.
//
// Each story is also kept in the offline copy in this browser (see
// offline-store.ts): the file as it was online when we last saw it, and any
// changes that haven't been saved there yet. That's what lets the app be used
// without a connection, and what's saved online once there is one again.

import {Story} from '../../../stories';
import {tweeFileContents} from '../../../twee-sync';
import {
	ConflictError,
	deleteObject,
	getObject,
	listObjects,
	putObject,
	PutObjectOptions,
	storiesPrefix,
	storyKey,
	storyNameFromKey
} from '../client';
import {offlineStore} from '../offline-store';
import {flushSaves} from '../save-status';
import {createSaver, Saver} from '../saver';
import {reloadApp} from '../session';
import {remoteStoryId} from './ids';
import {removeLibraryEntry, setLibraryEntry, storyExtras} from './library';

/**
 * What we know to be in online storage for a story.
 */
export interface StoredStory {
	/**
	 * Identifies the version of the file we last saw.
	 */
	etag?: string;
	/**
	 * The story name the file is stored under. This can differ from the story's
	 * current name if it's just been renamed.
	 */
	name: string;
	/**
	 * Contents of the file.
	 */
	twee: string;
}

/**
 * What's kept in the offline copy for a story.
 */
export interface LocalStory {
	ifid: string;
	/**
	 * Name to show the user for this story.
	 */
	name: string;
	/**
	 * A change that hasn't been saved online yet: either the story as it should
	 * be saved, or that it's been deleted.
	 */
	pending?: {deleted: true} | {deleted?: false; name: string; twee: string};
	/**
	 * Files left behind by renaming that still need to be deleted.
	 */
	staleKeys: string[];
	/**
	 * The story's file as it was online when we last saw it. Undefined if it's
	 * never been saved there.
	 */
	stored?: StoredStory;
	/**
	 * When the story was last changed here.
	 */
	updatedAt: string;
}

/**
 * Stories in the offline copy are kept under this, followed by their ID.
 */
export const localStoryPrefix = 'story:';

/**
 * An ETag that no file ever has. Giving a story this as the version we last
 * saw means the next save of it is refused as a conflict, unless what's
 * online turns out to be identical.
 */
export const conflictingEtag = '"changed-elsewhere"';

interface StoryRecord {
	/**
	 * The story as it should be saved.
	 */
	current?: Story;
	/**
	 * Has the story been deleted here?
	 */
	deleted: boolean;
	/**
	 * Has the user decided to overwrite whatever is in storage?
	 */
	force: boolean;
	id: string;
	ifid: string;
	/**
	 * Waiting to update the offline copy.
	 */
	localTimer?: number;
	/**
	 * Name to show the user for this story.
	 */
	name: string;
	saver: Saver;
	/**
	 * Files left behind by renaming that still need to be deleted.
	 */
	staleKeys: string[];
	stored?: StoredStory;
	updatedAt: Date;
}

const records = new Map<string, StoryRecord>();

// How long to wait after a change before putting it in the offline copy, in
// milliseconds. This is short, because it's what protects a change if the
// page is closed.

const localDelay = 300;

// Resolves when every update to the offline copy that's been started has
// finished.

let localWrites: Promise<unknown> = Promise.resolve();

// Have stories been loaded, so that `records` describes all of them?

let loaded = false;

// Changes to story files happen one at a time, in the order they were asked
// for, even across stories. Otherwise, deleting a story and then creating
// another with the same name might happen in the wrong order.

let queue: Promise<unknown> = Promise.resolve();

function inOrder<T>(task: () => Promise<T>): Promise<T> {
	const result = queue.then(task, task);

	queue = result.catch(() => {});
	return result;
}

/**
 * Returns what the offline copy should hold for a story, or undefined if it
 * shouldn't hold anything.
 */
function localValue(record: StoryRecord): LocalStory | undefined {
	const {current, stored} = record;
	let pending: LocalStory['pending'];

	if (record.deleted) {
		// Once there's nothing online left to delete, there's nothing to
		// remember either.

		if (stored || record.staleKeys.length > 0) {
			pending = {deleted: true};
		}
	} else if (current) {
		const twee = tweeFileContents(current);

		if (!stored || stored.name !== current.name || stored.twee !== twee) {
			pending = {twee, name: current.name};
		}
	}

	if (!stored && !pending && record.staleKeys.length === 0) {
		return;
	}

	return {
		pending,
		stored,
		ifid: record.ifid,
		name: record.name,
		staleKeys: [...record.staleKeys],
		updatedAt: record.updatedAt.toISOString()
	};
}

/**
 * Brings the offline copy of a story up to date right now.
 */
function writeLocal(record: StoryRecord) {
	window.clearTimeout(record.localTimer);
	record.localTimer = undefined;

	// A story whose ID doesn't come from its IFID has a different ID every
	// time it's loaded, so there'd be no telling which story a copy belonged
	// to. This only happens if two stories have the same IFID.

	if (record.id !== remoteStoryId(record)) {
		return;
	}

	const key = localStoryPrefix + record.id;
	const value = localValue(record);
	const write = value
		? offlineStore().set(key, value)
		: offlineStore().delete(key);

	localWrites = Promise.all([localWrites, write.catch(() => {})]);
}

/**
 * Brings the offline copy of a story up to date soon.
 */
function writeLocalSoon(record: StoryRecord) {
	window.clearTimeout(record.localTimer);
	record.localTimer = window.setTimeout(() => writeLocal(record), localDelay);
}

function forget(record: StoryRecord) {
	window.clearTimeout(record.localTimer);
	record.localTimer = undefined;
	record.saver.dispose();

	if (records.get(record.id) === record) {
		records.delete(record.id);
	}
}

async function deleteStaleFiles(record: StoryRecord) {
	while (record.staleKeys.length > 0) {
		await deleteObject(record.staleKeys[0]);
		record.staleKeys.shift();
	}
}

/**
 * Saves a story's file, and resolves to its new ETag.
 */
async function putStory(key: string, twee: string, options: PutObjectOptions) {
	try {
		return (await putObject(key, twee, options)).etag;
	} catch (error) {
		if (!(error instanceof ConflictError)) {
			throw error;
		}

		// The file isn't in the state we expected. If it's exactly what we were
		// trying to save, though, there's nothing in conflict: an earlier save
		// of ours got through without us hearing back, or another tab of this
		// browser has saved the same change.

		const existing = await getObject(key);

		if (!existing || existing.body !== twee) {
			throw error;
		}

		return existing.etag;
	}
}

async function save(record: StoryRecord) {
	await deleteStaleFiles(record);

	if (record.deleted) {
		if (record.stored) {
			await deleteObject(storyKey(record.stored.name));
			record.stored = undefined;
		}

		removeLibraryEntry(record.ifid);
		writeLocal(record);
		forget(record);
		return;
	}

	const story = record.current;

	if (!story) {
		return;
	}

	const twee = tweeFileContents(story);
	const renamed = !!record.stored && record.stored.name !== story.name;

	// Many changes to a story, like selecting a passage, don't affect its Twee.

	if (!record.stored || renamed || record.stored.twee !== twee) {
		const options: PutObjectOptions = {
			contentType: 'text/plain; charset=utf-8'
		};

		if (!record.force) {
			// Don't overwrite anything we haven't seen: either a newer version of
			// this story's file, or a file that someone else has made with the name
			// we're about to use.

			if (record.stored && !renamed) {
				options.ifMatch = record.stored.etag;
			} else {
				options.ifNoneMatch = '*';
			}
		}

		const etag = await putStory(storyKey(story.name), twee, options);

		if (renamed) {
			record.staleKeys.push(storyKey(record.stored!.name));
		}

		record.stored = {etag, twee, name: story.name};
		record.force = false;
		writeLocal(record);
		await deleteStaleFiles(record);
	}

	writeLocal(record);
	setLibraryEntry(story.ifid, storyExtras(story));
}

function createRecord(
	story: Pick<Story, 'id' | 'ifid' | 'name'>,
	stored?: StoredStory
) {
	const record: StoryRecord = {
		stored,
		deleted: false,
		force: false,
		id: story.id,
		ifid: story.ifid,
		name: story.name,
		saver: createSaver({
			conflict: () => ({
				id: record.id,
				name: record.name,
				keepMine() {
					record.force = true;
					record.saver.retry();
				},
				loadTheirs() {
					// Give up our version of this story, make sure everything else is
					// saved, then load everything again.

					record.current = undefined;
					record.deleted = false;
					writeLocal(record);
					forget(record);
					Promise.all([flushSaves(), flushLocalWrites()]).then(
						reloadApp,
						reloadApp
					);
				}
			}),
			run: () => inOrder(() => save(record))
		}),
		staleKeys: [],
		updatedAt: new Date()
	};

	records.set(story.id, record);
	return record;
}

function replaceRecord(
	story: Pick<Story, 'id' | 'ifid' | 'name'>,
	stored?: StoredStory
) {
	const existing = records.get(story.id);

	if (existing) {
		forget(existing);
	}

	return createRecord(story, stored);
}

/**
 * Records what's in online storage for a story that's just been loaded.
 */
export function storyLoaded(story: Story, stored: StoredStory) {
	const record = replaceRecord(story, stored);

	record.updatedAt = story.lastUpdate;
	writeLocal(record);
}

/**
 * Records a story that's been loaded with changes that haven't been saved
 * online yet, from the offline copy.
 *
 * @param stored - the story's file online, as far as we know. Undefined if
 * it's never been saved there.
 * @param staleKeys - files left behind by renaming that still need to be
 * deleted
 * @param sync - save the changes online soon? Otherwise, that's left to
 * another tab.
 */
export function storyRestored(
	story: Story,
	stored: StoredStory | undefined,
	staleKeys: string[],
	sync: boolean
) {
	const record = replaceRecord(story, stored);

	record.current = story;
	record.staleKeys = [...staleKeys];
	record.updatedAt = story.lastUpdate;

	if (sync) {
		writeLocal(record);
		record.saver.schedule();
	}
}

/**
 * Records a story that was deleted here, but hasn't been deleted online yet.
 * See `storyRestored()`.
 */
export function storyDeletionRestored(
	story: Pick<Story, 'id' | 'ifid' | 'name'>,
	stored: StoredStory | undefined,
	staleKeys: string[],
	sync: boolean
) {
	const record = replaceRecord(story, stored);

	record.deleted = true;
	record.staleKeys = [...staleKeys];

	if (sync) {
		record.saver.schedule();
	}
}

/**
 * Should be called once every story has been loaded.
 */
export function storiesLoaded() {
	loaded = true;
}

/**
 * Saves a story to online storage soon. This does nothing if the story is the
 * same as what's stored, as far as its Twee file goes.
 */
export function saveStory(story: Story) {
	const record = records.get(story.id) ?? createRecord(story);

	if (record.current === story && !record.deleted) {
		return;
	}

	record.current = story;
	record.deleted = false;
	record.ifid = story.ifid;
	record.name = story.name;
	record.updatedAt = new Date();
	writeLocalSoon(record);
	record.saver.schedule();
}

/**
 * Deletes a story from online storage soon.
 */
export function deleteStory(storyId: string) {
	const record = records.get(storyId);

	if (!record) {
		return;
	}

	record.current = undefined;
	record.deleted = true;
	writeLocal(record);
	record.saver.schedule();
}

/**
 * Puts every change that's been made so far into the offline copy right now,
 * and resolves once that's done.
 */
export async function flushLocalWrites() {
	records.forEach(record => {
		if (record.localTimer !== undefined) {
			writeLocal(record);
		}
	});

	// Finishing one update can't start another, so there's nothing to wait
	// for after this.

	await localWrites;
}

/**
 * Resolves to whether stories in online storage differ from what was loaded
 * here, leaving aside stories with changes of our own that haven't been saved
 * yet (if those have changed online too, saving them says so). Rejects if
 * online storage can't be asked.
 */
export async function storiesChangedOnline() {
	if (!loaded) {
		return false;
	}

	const online = new Map<string, string | undefined>();

	for (const info of await listObjects(storiesPrefix)) {
		const name = storyNameFromKey(info.key);

		if (name !== undefined) {
			online.set(name, info.etag);
		}
	}

	for (const record of Array.from(records.values())) {
		if (record.saver.hasUnsavedChanges()) {
			if (record.stored) {
				online.delete(record.stored.name);
			}

			if (record.current) {
				online.delete(record.current.name);
			}

			continue;
		}

		if (!record.stored) {
			continue;
		}

		if (
			!online.has(record.stored.name) ||
			online.get(record.stored.name) !== record.stored.etag
		) {
			return true;
		}

		online.delete(record.stored.name);
	}

	// Anything left is a story we've never seen.

	return online.size > 0;
}

/**
 * Forgets everything. This is for tests.
 */
export function resetStoryFiles() {
	records.forEach(record => {
		window.clearTimeout(record.localTimer);
		record.saver.dispose();
	});
	records.clear();
	queue = Promise.resolve();
	localWrites = Promise.resolve();
	loaded = false;
}
