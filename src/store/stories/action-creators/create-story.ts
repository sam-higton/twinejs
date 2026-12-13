import {v4 as uuid} from '@lukeed/uuid';
import {Thunk} from 'react-hook-thunk-reducer';
import {PrefsState} from '../../prefs';
import {StoriesAction, StoriesState, Story} from '../stories.types';
import {remoteStoryId} from '../../persistence/remote/stories/ids';
import {isRemoteStorage} from '../../../util/storage-mode';

/**
 * Creates a new story with the default story format.
 */
export function createStory(
	stories: Story[],
	prefs: PrefsState,
	props: Partial<Omit<Story, 'id'>> & Pick<Story, 'name'>
): Thunk<StoriesState, StoriesAction> {
	let id = uuid();
	let ifid = props.ifid;

	if (isRemoteStorage()) {
		// When stories are kept in online storage, a story's ID comes from its
		// IFID when it's loaded. Use the same ID now, so that links to the story
		// keep working after the app is reloaded.

		ifid = ifid ?? uuid().toUpperCase();
		id = remoteStoryId({ifid});
	}

	if (props.name.trim() === '') {
		throw new Error('Story name cannot be empty');
	}

	if (
		stories.some(story => story.name.toLowerCase() === props.name.toLowerCase())
	) {
		throw new Error(`There is already a story named "${props.name}"`);
	}

	return dispatch => {
		dispatch({
			type: 'createStory',
			props: {
				id,
				storyFormat: prefs.storyFormat.name,
				storyFormatVersion: prefs.storyFormat.version,
				...props,
				...(ifid ? {ifid} : {})
			}
		});

		return id;
	};
}
