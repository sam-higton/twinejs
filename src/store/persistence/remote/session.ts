import {endSession} from './client';
import {goToLogin} from './navigation';
import {offlineStore} from './offline-store';
import {flushSaves, hasUnsavedChanges} from './save-status';

export * from './navigation';

/**
 * Signs the user out: saves anything waiting to be saved, ends their session,
 * removes the offline copy of their work from this browser, then goes to the
 * sign in page.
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

	// Whoever uses this browser next shouldn't find the user's stories in it.

	await offlineStore().clear();
	goToLogin();
}
