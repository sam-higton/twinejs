import {goToLogin} from './navigation';

/**
 * Handles an error that happened while loading state. If it was because the
 * user is signed out, we send them to sign in and never resolve, since the
 * page is about to go away. Otherwise, this rejects with the error.
 */
export function handleLoadError(error: unknown): Promise<never> {
	if ((error as Error)?.name === 'SignedOutError') {
		goToLogin();
		return new Promise(() => {});
	}

	return Promise.reject(error);
}
