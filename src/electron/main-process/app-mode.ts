// Decides how the app is being used: on its own, with stories kept in files on
// this computer, or as a window onto a Twine site that keeps them online.

import {getAppPref, setAppPref} from './app-prefs';

/**
 * How the app is being used.
 *
 * - `standalone`: stories are kept in files on this computer. This is how
 *   Twine has always worked as an app.
 * - `cloud`: the app shows a Twine site that keeps stories online, and that
 *   the user signs in to.
 */
export type AppMode = 'cloud' | 'standalone';

let activeMode: AppMode | undefined;

/**
 * Turns what a user typed as the address of a Twine site into the URL to
 * load, or returns undefined if it isn't an address we're willing to load.
 * Only the site itself is kept--any path is dropped--and it must use HTTPS,
 * because the user is going to sign in to it. The exception is a site on this
 * computer, which is for people working on a site of their own.
 */
export function normalizeSiteUrl(value: unknown) {
	if (typeof value !== 'string') {
		return;
	}

	let text = value.trim();

	if (text === '' || /\s/.test(text)) {
		return;
	}

	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
		text = `https://${text}`;
	}

	let url: URL;

	try {
		url = new URL(text);
	} catch {
		return;
	}

	const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

	if (
		(url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) ||
		url.hostname === '' ||
		url.username !== '' ||
		url.password !== ''
	) {
		return;
	}

	return `${url.origin}/`;
}

/**
 * Returns the address of the Twine site the user last chose, if they have and
 * it's still one we're willing to load.
 */
export function getSavedSiteUrl() {
	return normalizeSiteUrl(getAppPref('cloudSiteUrl'));
}

/**
 * Returns how the user has chosen to use the app, or undefined if they haven't
 * yet, or what was saved doesn't make sense.
 */
export function getSavedAppMode(): AppMode | undefined {
	const mode = getAppPref('appMode');

	if (mode === 'standalone') {
		return mode;
	}

	if (mode === 'cloud' && getSavedSiteUrl()) {
		return mode;
	}
}

/**
 * Remembers how the user has chosen to use the app.
 */
export async function saveAppMode(mode: AppMode, siteUrl?: string) {
	if (mode === 'cloud') {
		const normalized = normalizeSiteUrl(siteUrl);

		if (!normalized) {
			throw new Error('A site is needed to use the app with one');
		}

		await setAppPref('cloudSiteUrl', normalized);
	}

	await setAppPref('appMode', mode);
}

/**
 * Returns how the app is being used right now. This is undefined until the
 * user has chosen.
 */
export function getActiveAppMode() {
	return activeMode;
}

/**
 * Records how the app is being used right now.
 */
export function setActiveAppMode(mode: AppMode | undefined) {
	activeMode = mode;
}
