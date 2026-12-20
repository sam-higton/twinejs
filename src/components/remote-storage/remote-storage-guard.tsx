import * as React from 'react';
import {startSync, wouldLoseChanges} from '../../store/persistence/remote/sync';
import {isRemoteStorage} from '../../util/storage-mode';

/**
 * Renders nothing, but when the app keeps its data in online storage:
 *
 * - warns the user if they try to leave while there are changes that would
 *   be lost
 * - tries saving again when the user comes back to the window, in case what
 *   was wrong has been fixed (like signing in again in another tab)
 * - saves changes made without a connection once there's one again
 */
export const RemoteStorageGuard: React.FC = () => {
	React.useEffect(() => {
		if (!isRemoteStorage()) {
			return;
		}

		function handleBeforeUnload(event: BeforeUnloadEvent) {
			if (wouldLoseChanges()) {
				event.preventDefault();

				// Some browsers need this instead of preventDefault().

				event.returnValue = '';
			}
		}

		const stopSync = startSync();

		window.addEventListener('beforeunload', handleBeforeUnload);
		return () => {
			stopSync();
			window.removeEventListener('beforeunload', handleBeforeUnload);
		};
	}, []);

	return null;
};
