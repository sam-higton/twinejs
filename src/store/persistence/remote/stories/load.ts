import {v4 as uuid} from '@lukeed/uuid';
import {Story} from '../../../stories/stories.types';
import {storyFromTwee} from '../../../../util/twee';
import {
	getObject,
	listObjects,
	RemoteObject,
	RemoteObjectInfo,
	RequestOptions,
	storiesPrefix,
	storyNameFromKey
} from '../client';
import {handleLoadError} from '../load-error';
import {loadOnline} from '../offline-load';
import {
	isViewerTab,
	markOfflineCopyComplete,
	offlineStore
} from '../offline-store';
import {remotePassageId, remoteStoryId} from './ids';
import {Library, loadLibrary} from './library';
import {
	conflictingEtag,
	LocalStory,
	localStoryPrefix,
	storiesLoaded,
	StoredStory,
	storyDeletionRestored,
	storyLoaded,
	storyRestored
} from './story-files';

interface StoryFile {
	info: RemoteObjectInfo;
	name: string;
	object?: RemoteObject;
}

/**
 * Gives a story parsed from Twee the IDs it should have, so that they're the
 * same every time it's loaded.
 *
 * @param storyId - the ID the story must have, if that's already known
 */
function assignIds(story: Story, usedStoryIds: Set<string>, storyId?: string) {
	let id = storyId ?? remoteStoryId(story);

	if (id === '' || usedStoryIds.has(id)) {
		console.warn(
			`More than one story in online storage has the IFID ${story.ifid}`
		);
		id = uuid();
	}

	usedStoryIds.add(id);

	const passageIds = new Map<string, string>();
	const usedPassageIds = new Set<string>();

	story.id = id;
	story.passages = story.passages.map(passage => {
		const baseId = remotePassageId(id, passage.name);
		let passageId = baseId;

		// This should only happen if the Twee has two passages with the same
		// name.

		for (let suffix = 2; usedPassageIds.has(passageId); suffix++) {
			passageId = `${baseId}-${suffix}`;
		}

		usedPassageIds.add(passageId);
		passageIds.set(passage.id, passageId);
		return {...passage, id: passageId, story: id};
	});
	story.startPassage = passageIds.get(story.startPassage) ?? '';
}

function applyLibrary(story: Story, library: Library) {
	const extras = library[story.ifid];

	if (extras) {
		story.snapToGrid = extras.snapToGrid;
		story.tags = [...extras.tags];
	}
}

function parseStory(twee: string, source: string) {
	try {
		return storyFromTwee(twee);
	} catch (error) {
		console.warn(`Could not load story from ${source}, skipping`, error);
	}
}

function parseDate(value: string | undefined) {
	const result = new Date(value ?? '');

	return isNaN(result.getTime()) ? new Date() : result;
}

async function fetchStoryFiles(options?: RequestOptions): Promise<StoryFile[]> {
	// These take an extra argument only when there is one, so that what's
	// asked of online storage is the same as it's always been otherwise.

	const objects = await (options
		? listObjects(storiesPrefix, options)
		: listObjects(storiesPrefix));
	const files = objects
		.map(info => ({info, name: storyNameFromKey(info.key)}))
		.filter(
			(file): file is {info: RemoteObjectInfo; name: string} =>
				file.name !== undefined
		);
	const bodies = await Promise.all(
		files.map(({info}) =>
			options ? getObject(info.key, options) : getObject(info.key)
		)
	);

	return files.map((file, index) => ({...file, object: bodies[index]}));
}

export async function load(): Promise<Story[]> {
	try {
		const store = offlineStore();
		const [local, online, library] = await Promise.all([
			store.entries<LocalStory>(localStoryPrefix),
			loadOnline(fetchStoryFiles),
			loadLibrary()
		]);

		// What the offline copy holds for each story, by story ID. Entries are
		// removed from this as they're dealt with.

		const copies = new Map(
			local.map(([key, value]) => [
				key.substring(localStoryPrefix.length),
				value
			])
		);

		// Tabs that only show a story leave saving changes to the tab that made
		// them.

		const sync = !isViewerTab();
		const usedStoryIds = new Set<string>();
		const result: Story[] = [];

		const addUnchanged = (story: Story, stored: StoredStory, updated: Date) => {
			applyLibrary(story, library);
			story.lastUpdate = updated;
			storyLoaded(story, stored);
			result.push(story);
		};

		// Adds a story as it was left here, with changes that haven't been
		// saved online yet.

		const addChanged = (
			id: string,
			copy: LocalStory,
			stored: StoredStory | undefined
		) => {
			if (!copy.pending || copy.pending.deleted) {
				return false;
			}

			const story = parseStory(copy.pending.twee, 'the offline copy');

			if (!story) {
				return false;
			}

			assignIds(story, usedStoryIds, id);
			applyLibrary(story, library);
			story.lastUpdate = parseDate(copy.updatedAt);
			storyRestored(story, stored, copy.staleKeys ?? [], sync);
			result.push(story);
			return true;
		};

		if (online) {
			// Stories are fetched all at once, but put in order afterward so that
			// which story keeps its ID if there are duplicates doesn't depend on
			// timing.

			for (const {info, name, object} of online.value) {
				if (!object) {
					// It's been deleted since we listed it.

					continue;
				}

				const story = parseStory(object.body, `"${info.key}"`);

				if (!story) {
					continue;
				}

				const stored: StoredStory = {
					name,
					etag: object.etag ?? info.etag,
					twee: object.body
				};
				const updated = object.lastModified ?? info.lastModified ?? new Date();
				const ownId = remoteStoryId(story);
				const copy = usedStoryIds.has(ownId) ? undefined : copies.get(ownId);

				if (!copy?.pending) {
					assignIds(story, usedStoryIds);
					addUnchanged(story, stored, updated);
					copies.delete(story.id);
					continue;
				}

				copies.delete(ownId);

				// We have changes to this story that never made it online. If the
				// story hasn't changed there since we last saw it, they can be
				// saved as usual. If it has, saving them has to be refused, so that
				// the user is asked which version to keep.

				const unchangedOnline =
					!!copy.stored &&
					copy.stored.name === stored.name &&
					copy.stored.etag === stored.etag;
				const base = unchangedOnline
					? stored
					: {...stored, etag: conflictingEtag};

				if (copy.pending.deleted) {
					if (unchangedOnline) {
						usedStoryIds.add(ownId);
						storyDeletionRestored(
							{id: ownId, ifid: story.ifid, name: story.name},
							stored,
							copy.staleKeys ?? [],
							sync
						);
						continue;
					}

					// It was deleted here, but changed somewhere else. Keep it.
				} else if (
					copy.pending.name === stored.name &&
					copy.pending.twee === stored.twee
				) {
					// Our changes are what's online already.
				} else if (addChanged(ownId, copy, base)) {
					continue;
				}

				assignIds(story, usedStoryIds);
				addUnchanged(story, stored, updated);
			}

			// What's left in the offline copy is no longer online: deleted
			// somewhere else, or never saved there.

			for (const [id, copy] of Array.from(copies)) {
				if (
					!usedStoryIds.has(id) &&
					addChanged(
						id,
						copy,
						copy.stored && {...copy.stored, etag: conflictingEtag}
					)
				) {
					continue;
				}

				store.delete(localStoryPrefix + id);
			}

			await markOfflineCopyComplete();
		} else {
			// There's no connection. Show everything as it was left here.

			for (const [id, copy] of Array.from(copies)) {
				if (copy.pending?.deleted) {
					storyDeletionRestored(
						{id, ifid: copy.ifid, name: copy.name},
						copy.stored,
						copy.staleKeys ?? [],
						sync
					);
					continue;
				}

				if (addChanged(id, copy, copy.stored) || !copy.stored) {
					continue;
				}

				const story = parseStory(copy.stored.twee, 'the offline copy');

				if (story) {
					assignIds(story, usedStoryIds, id);
					addUnchanged(story, copy.stored, parseDate(copy.updatedAt));
				}
			}
		}

		storiesLoaded();
		return result;
	} catch (error) {
		return handleLoadError(error);
	}
}
