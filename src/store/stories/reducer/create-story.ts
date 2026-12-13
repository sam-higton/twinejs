import {v4 as uuid} from '@lukeed/uuid';
import {passageDefaults, storyDefaults} from '../defaults';
import {Story, StoriesState} from '../stories.types';
import {remoteStoryId} from '../../persistence/remote/stories/ids';
import {isRemoteStorage} from '../../../util/storage-mode';

export function createStory(state: StoriesState, storyProps: Partial<Story>) {
	if ('id' in storyProps && state.some(story => story.id === storyProps.id)) {
		console.warn(
			`There is already a story in state with ID "${storyProps.id}", taking no action`
		);
		return state;
	}

	if (
		'name' in storyProps &&
		state.some(story => story.name === storyProps.name)
	) {
		console.warn(
			`There is already a story in state with name "${storyProps.name}", taking no action`
		);
		return state;
	}

	const story: Story = {
		id: uuid(),
		...storyDefaults(),
		ifid: uuid().toUpperCase(),
		lastUpdate: new Date(),
		passages: [],
		tags: [],
		tagColors: {},
		...storyProps
	};

	if (!('id' in storyProps) && isRemoteStorage()) {
		// When stories are kept in online storage, a story's ID comes from its
		// IFID when it's loaded. Use the same ID now if we can, so that links to
		// the story keep working after the app is reloaded.

		const id = remoteStoryId(story);

		if (id !== '' && !state.some(other => other.id === id)) {
			story.id = id;
		}
	}

	// If we are prepopulating the story with passages, make sure they have the
	// correct ID linkage, and at least make sure basic properties are set.

	story.passages = story.passages.map(passage => ({
		...passageDefaults,
		...passage,
		story: story.id
	}));

	return [...state, story];
}
