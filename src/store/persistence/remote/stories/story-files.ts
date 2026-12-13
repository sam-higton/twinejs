// Keeps each story's Twee file in online storage up to date.

import {Story} from '../../../stories';
import {tweeFileContents} from '../../../twee-sync';
import {deleteObject, putObject, PutObjectOptions, storyKey} from '../client';
import {flushSaves} from '../save-status';
import {createSaver, Saver} from '../saver';
import {reloadApp} from '../session';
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

interface StoryRecord {
	/**
	 * The story as it should be saved. Undefined if it's been deleted.
	 */
	current?: Story;
	/**
	 * Has the user decided to overwrite whatever is in storage?
	 */
	force: boolean;
	id: string;
	ifid: string;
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
}

const records = new Map<string, StoryRecord>();

// Changes to story files happen one at a time, in the order they were asked
// for, even across stories. Otherwise, deleting a story and then creating
// another with the same name might happen in the wrong order.

let queue: Promise<unknown> = Promise.resolve();

function inOrder<T>(task: () => Promise<T>): Promise<T> {
	const result = queue.then(task, task);

	queue = result.catch(() => {});
	return result;
}

async function deleteStaleFiles(record: StoryRecord) {
	while (record.staleKeys.length > 0) {
		await deleteObject(record.staleKeys[0]);
		record.staleKeys.shift();
	}
}

async function save(record: StoryRecord) {
	await deleteStaleFiles(record);

	const story = record.current;

	if (!story) {
		// The story's been deleted.

		if (record.stored) {
			await deleteObject(storyKey(record.stored.name));
			record.stored = undefined;
		}

		removeLibraryEntry(record.ifid);
		records.delete(record.id);
		record.saver.dispose();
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

		const {etag} = await putObject(storyKey(story.name), twee, options);

		if (renamed) {
			record.staleKeys.push(storyKey(record.stored!.name));
		}

		record.stored = {etag, twee, name: story.name};
		record.force = false;
		await deleteStaleFiles(record);
	}

	setLibraryEntry(story.ifid, storyExtras(story));
}

function createRecord(story: Story, stored?: StoredStory) {
	const record: StoryRecord = {
		stored,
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

					record.saver.dispose();
					records.delete(record.id);
					flushSaves().then(reloadApp, reloadApp);
				}
			}),
			run: () => inOrder(() => save(record))
		}),
		staleKeys: []
	};

	records.set(story.id, record);
	return record;
}

/**
 * Records what's in online storage for a story that's just been loaded.
 */
export function storyLoaded(story: Story, stored: StoredStory) {
	records.get(story.id)?.saver.dispose();
	createRecord(story, stored);
}

/**
 * Saves a story to online storage soon. This does nothing if the story is the
 * same as what's stored, as far as its Twee file goes.
 */
export function saveStory(story: Story) {
	const record = records.get(story.id) ?? createRecord(story);

	if (record.current === story) {
		return;
	}

	record.current = story;
	record.ifid = story.ifid;
	record.name = story.name;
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
	record.saver.schedule();
}

/**
 * Forgets everything. This is for tests.
 */
export function resetStoryFiles() {
	records.forEach(record => record.saver.dispose());
	records.clear();
	queue = Promise.resolve();
}
