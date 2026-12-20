import {isConnected, OfflineError, RequestOptions} from './client';
import {hasOfflineCopy} from './offline-store';

/**
 * How long to wait for online storage when loading, if there's an offline
 * copy to fall back on, in milliseconds. A connection that's this slow is
 * treated like no connection.
 */
export const offlineLoadTimeout = 8000;

/**
 * Runs a task that loads something from online storage, and resolves to its
 * result. If online storage can't be reached and there's an offline copy to
 * use instead, this resolves to undefined. Any other failure rejects.
 */
export async function loadOnline<T>(
	task: (options?: RequestOptions) => Promise<T>
): Promise<{value: T} | undefined> {
	const canWorkOffline = await hasOfflineCopy();

	if (!canWorkOffline) {
		return {value: await task()};
	}

	// If something else has just found that there's no connection, don't make
	// the user wait while we find out again.

	if (isConnected() === false) {
		return;
	}

	try {
		return {value: await task({timeout: offlineLoadTimeout})};
	} catch (error) {
		if (error instanceof OfflineError) {
			return;
		}

		throw error;
	}
}
