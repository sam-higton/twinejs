import * as React from 'react';
import {
	hasUnsavedChanges,
	retrySaves
} from '../../store/persistence/remote/save-status';
import {isRemoteStorage} from '../../util/storage-mode';

/**
 * Renders nothing, but when the app keeps its data in online storage:
 *
 * - warns the user if they try to leave while there are unsaved changes
 * - tries saving again when the user comes back to the window, in case what
 *   was wrong has been fixed (like signing in again in another tab)
 */
export const RemoteStorageGuard: React.FC = () => {
	React.useEffect(() => {
		if (!isRemoteStorage()) {
			return;
		}

		function handleBeforeUnload(event: BeforeUnloadEvent) {
			if (hasUnsavedChanges()) {
				event.preventDefault();

				// Some browsers need this instead of preventDefault().

				event.returnValue = '';
			}
		}

		function handleFocus() {
			retrySaves();
		}

		window.addEventListener('beforeunload', handleBeforeUnload);
		window.addEventListener('focus', handleFocus);
		return () => {
			window.removeEventListener('beforeunload', handleBeforeUnload);
			window.removeEventListener('focus', handleFocus);
		};
	}, []);

	return null;
};
