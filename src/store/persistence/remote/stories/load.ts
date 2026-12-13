import {v4 as uuid} from '@lukeed/uuid';
import {Story} from '../../../stories/stories.types';
import {storyFromTwee} from '../../../../util/twee';
import {
	getObject,
	listObjects,
	RemoteObjectInfo,
	storiesPrefix,
	storyNameFromKey
} from '../client';
import {handleLoadError} from '../load-error';
import {remotePassageId, remoteStoryId} from './ids';
import {Library, loadLibrary} from './library';
import {storyLoaded} from './story-files';

/**
 * Gives a story parsed from Twee the IDs it should have, so that they're the
 * same every time it's loaded.
 */
function assignIds(story: Story, usedStoryIds: Set<string>) {
	let id = remoteStoryId(story);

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

export async function load(): Promise<Story[]> {
	try {
		const [objects, library] = await Promise.all([
			listObjects(storiesPrefix),
			loadLibrary()
		]);
		const usedStoryIds = new Set<string>();
		const result: Story[] = [];

		// Stories are fetched all at once, but put in order afterward so that
		// which story keeps its ID if there are duplicates doesn't depend on
		// timing.

		const files = objects
			.map(info => ({info, name: storyNameFromKey(info.key)}))
			.filter(
				(file): file is {info: RemoteObjectInfo; name: string} =>
					file.name !== undefined
			);
		const bodies = await Promise.all(
			files.map(({info}) => getObject(info.key))
		);

		files.forEach(({info, name}, index) => {
			const object = bodies[index];

			if (!object) {
				// It's been deleted since we listed it.

				return;
			}

			let story: Story;

			try {
				story = storyFromTwee(object.body);
			} catch (error) {
				console.warn(
					`Could not load story from "${info.key}", skipping`,
					error
				);
				return;
			}

			assignIds(story, usedStoryIds);
			applyLibrary(story, library);
			story.lastUpdate = object.lastModified ?? info.lastModified ?? new Date();
			storyLoaded(story, {
				name,
				etag: object.etag ?? info.etag,
				twee: object.body
			});
			result.push(story);
		});

		return result;
	} catch (error) {
		return handleLoadError(error);
	}
}
