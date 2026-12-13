import {PrefsAction, PrefsState} from '../../../prefs';
import {prefsFile} from './prefs-file';

/**
 * A middleware function to save changes to online storage. This should be
 * called *after* the main reducer runs.
 */
export function saveMiddleware(state: PrefsState, action: PrefsAction) {
	if (action.type === 'repair' || action.type === 'update') {
		prefsFile.save(state);
	}
}
