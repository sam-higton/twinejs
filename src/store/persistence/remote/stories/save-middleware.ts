import {
	StoriesAction,
	StoriesState,
	storyWithId,
	storyWithName
} from '../../../stories';
import {
	isPersistablePassageChange,
	isPersistableStoryChange
} from '../../persistable-changes';
import {deleteStory, saveStory} from './story-files';

/**
 * A middleware function to save changes to online storage. This should be
 * called *after* the main reducer runs.
 *
 * Saving happens in the background a little while after this is called, so
 * that a burst of changes to a story causes one save. See story-files.ts.
 */
export function saveMiddleware(state: StoriesState, action: StoriesAction) {
	switch (action.type) {
		case 'init':
		case 'repair':
			// We take no action here on a repair action. This is to prevent messing
			// up a story's last modified date. If the user then edits the story,
			// we'll save their change and the repair then.
			break;

		case 'createStory':
			if (!action.props.name) {
				throw new Error('Story was created but with no name specified');
			}

			saveStory(storyWithName(state, action.props.name));
			break;

		case 'deleteStory':
			deleteStory(action.storyId);
			break;

		case 'updateStory':
			// Renaming is handled when the story is saved.

			if (isPersistableStoryChange(action.props)) {
				saveStory(storyWithId(state, action.storyId));
			}
			break;

		case 'createPassage':
		case 'createPassages':
		case 'deletePassage':
		case 'deletePassages':
			saveStory(storyWithId(state, action.storyId));
			break;

		case 'updatePassage':
			// Skip updates that wouldn't be saved.

			if (isPersistablePassageChange(action.props)) {
				saveStory(storyWithId(state, action.storyId));
			}
			break;

		case 'updatePassages':
			// Skip updates that wouldn't be saved.

			if (
				Object.keys(action.passageUpdates).some(passageId =>
					isPersistablePassageChange(action.passageUpdates[passageId])
				)
			) {
				saveStory(storyWithId(state, action.storyId));
			}
			break;

		default:
			console.warn(
				`Story action ${
					(action as any).type
				} has no online storage persistence handler`
			);
	}
}
