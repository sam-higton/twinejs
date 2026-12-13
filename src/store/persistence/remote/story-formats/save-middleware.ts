import {StoryFormatsAction, StoryFormatsState} from '../../../story-formats';
import {isPersistableStoryFormatChange} from '../../persistable-changes';
import {formatsFile} from './formats-file';

/**
 * A middleware function to save changes to online storage. This should be
 * called *after* the main reducer runs.
 */
export function saveMiddleware(
	state: StoryFormatsState,
	action: StoryFormatsAction
) {
	const shouldSave =
		action.type === 'create' ||
		action.type === 'delete' ||
		action.type === 'repair' ||
		(action.type === 'update' && isPersistableStoryFormatChange(action.props));

	if (shouldSave) {
		// IDs aren't saved because they're only meaningful while the app is
		// running. New ones are made when formats are loaded.

		formatsFile.save(
			state.map(format => ({
				name: format.name,
				version: format.version,
				url: format.url,
				userAdded: format.userAdded
			}))
		);
	}
}
