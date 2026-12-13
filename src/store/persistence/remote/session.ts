import {endSession} from './client';
import {goToLogin} from './navigation';
import {flushSaves, hasUnsavedChanges} from './save-status';

export * from './navigation';

/**
 * Signs the user out: saves anything waiting to be saved, ends their session,
 * then goes to the sign in page.
 *
 * @param confirmUnsaved - asks the user whether to go ahead even though some
 * changes couldn't be saved, and returns their answer
 */
export async function signOut(confirmUnsaved: () => boolean = () => true) {
	await flushSaves();

	if (hasUnsavedChanges() && !confirmUnsaved()) {
		return;
	}

	await endSession();
	goToLogin();
}
