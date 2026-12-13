import {loginUrl} from './client';

// These are kept apart from anything with logic in it because a real page
// navigation can't be observed in tests.

/**
 * Sends the browser to the sign in page.
 */
export function goToLogin() {
	window.location.assign(loginUrl);
}

/**
 * Opens the sign in page in a new tab, so that the user can sign in again
 * without losing what's in this one.
 */
export function openLogin() {
	window.open(loginUrl, '_blank');
}

/**
 * Reloads the app, which loads everything from online storage again.
 */
export function reloadApp() {
	window.location.reload();
}
