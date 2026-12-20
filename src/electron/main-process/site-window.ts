// Shows a Twine site that keeps stories online. The site is a web page like
// any other, and is treated as one: it gets no preload script, so it has no
// way to reach this computer's files or anything else the app can do. As far
// as the site can tell, it's running in a browser.

import {app, BrowserWindow, dialog, screen, session, shell} from 'electron';
import {i18n} from './locales';

/**
 * Where the site's sign-in and offline copy are kept, apart from anything the
 * app keeps when it's used on its own.
 */
export const sitePartition = 'persist:twine-site';

/**
 * The event a site window emits when the user decides not to close it after
 * all, because they have changes that haven't been saved.
 */
export const closeCancelledEvent = 'twine-close-cancelled';

// What a site may ask the user's permission for. Everything else is refused.
// These are copying to the clipboard, which the site's Copy Address button
// does, and going full screen, which a story might.

const allowedPermissions = ['clipboard-sanitized-write', 'fullscreen'];

// Returns where a web page is: its scheme, host, and port. Anything that
// isn't a web page--a file, a script, data, a blob--has none.

function originOf(url: string) {
	try {
		const {host, protocol} = new URL(url);

		return /^https?:$/.test(protocol) && host !== ''
			? `${protocol}//${host}`
			: undefined;
	} catch {
		return;
	}
}

/**
 * Is a URL part of a site?
 */
export function isSiteUrl(url: string, siteUrl: string) {
	const origin = originOf(url);

	return origin !== undefined && origin === originOf(siteUrl);
}

/**
 * Decides what should happen when a site window is asked to show a URL,
 * either in itself or in a new window:
 *
 * - `allow`: it's part of the site, so show it.
 * - `external`: it's somewhere else on the web, so hand it to the user's
 *   browser.
 * - `deny`: it's something we shouldn't open at all.
 */
export function siteNavigation(
	url: string,
	siteUrl: string
): 'allow' | 'deny' | 'external' {
	if (isSiteUrl(url, siteUrl)) {
		return 'allow';
	}

	return originOf(url) ? 'external' : 'deny';
}

/**
 * Should a site be given a permission it's asked for?
 */
export function sitePermissionAllowed(
	permission: string,
	requestingUrl: string,
	siteUrl: string
) {
	return (
		allowedPermissions.includes(permission) && isSiteUrl(requestingUrl, siteUrl)
	);
}

/**
 * Returns the user agent a site should see: the usual one without the parts
 * that say this is an app. The site decides whether it's running as the app,
 * with stories in files, by looking for them, and here it isn't.
 */
export function siteUserAgent(
	userAgent: string,
	appName: string,
	appVersion: string
) {
	const escape = (value: string) =>
		value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

	return userAgent
		.replace(/\s*\bElectron\/\S+/gi, '')
		.replace(
			new RegExp(`\\s*${escape(appName)}/${escape(appVersion)}(?=\\s|$)`, 'gi'),
			''
		)
		.trim();
}

let appUserAgent: string | undefined;

/**
 * Returns the user agent that says this is the app. A window that shows the
 * app proper, as opposed to a site, must be given this, because once a site
 * has been shown it's no longer what windows get by default.
 */
export function getAppUserAgent() {
	return appUserAgent ?? app.userAgentFallback;
}

function initSiteSession(siteUrl: string) {
	const siteSession = session.fromPartition(sitePartition);

	// Windows that the site opens don't pick up a user agent set on the
	// session or on the window that opened them, only the app-wide one. So
	// that's what has to change.

	appUserAgent = getAppUserAgent();

	const userAgent = siteUserAgent(
		appUserAgent,
		app.getName(),
		app.getVersion()
	);

	app.userAgentFallback = userAgent;
	siteSession.setUserAgent(userAgent);
	siteSession.setPermissionRequestHandler(
		(webContents, permission, callback, details) =>
			callback(
				sitePermissionAllowed(
					permission,
					details.requestingUrl ?? webContents?.getURL() ?? '',
					siteUrl
				)
			)
	);
	siteSession.setPermissionCheckHandler(
		(webContents, permission, requestingOrigin) =>
			sitePermissionAllowed(permission, requestingOrigin, siteUrl)
	);
}

// Keeps a window that's showing a site on the site.

function guardSiteWindow(window: BrowserWindow, siteUrl: string) {
	const {webContents} = window;

	function handleNavigation(event: {preventDefault: () => void}, url: string) {
		const action = siteNavigation(url, siteUrl);

		if (action === 'allow') {
			return;
		}

		event.preventDefault();

		if (action === 'external') {
			shell.openExternal(url);
		}
	}

	webContents.on('will-navigate', handleNavigation);
	webContents.on('will-redirect', handleNavigation);
	webContents.setWindowOpenHandler(({url}) => {
		// The site opens a blank window before it knows where to send it, so
		// that browsers don't treat it as a pop-up. Where it's then sent is
		// checked like any other navigation.

		if (url === 'about:blank' || siteNavigation(url, siteUrl) === 'allow') {
			return {
				action: 'allow',
				overrideBrowserWindowOptions: {
					webPreferences: siteWebPreferences()
				}
			};
		}

		if (siteNavigation(url, siteUrl) === 'external') {
			shell.openExternal(url);
		}

		return {action: 'deny'};
	});
	webContents.on('did-create-window', child => guardSiteWindow(child, siteUrl));

	// The site stops the window closing or reloading while it has changes it
	// hasn't saved. A browser asks the user what to do at that point, and so
	// must we, or the window would just refuse to close.

	webContents.on('will-prevent-unload', event => {
		const leave =
			dialog.showMessageBoxSync(window, {
				buttons: [i18n.t('electron.site.leave'), i18n.t('electron.site.stay')],
				cancelId: 1,
				defaultId: 1,
				detail: i18n.t('electron.site.unsavedDetail'),
				message: i18n.t('electron.site.unsavedMessage'),
				type: 'question'
			}) === 0;

		if (leave) {
			event.preventDefault();
		} else {
			window.emit(closeCancelledEvent);
		}
	});
}

function siteWebPreferences() {
	return {
		contextIsolation: true,
		nodeIntegration: false,
		partition: sitePartition,
		sandbox: true,
		webviewTag: false
	};
}

export interface SiteWindowOptions {
	/**
	 * Called if the site can't be loaded at all, with the window that tried.
	 */
	onLoadFailed?: (window: BrowserWindow) => void;
}

/**
 * Opens a window showing a Twine site. The URL must have been through
 * `normalizeSiteUrl()`.
 */
export function createSiteWindow(
	siteUrl: string,
	{onLoadFailed}: SiteWindowOptions = {}
) {
	const screenSize = screen.getPrimaryDisplay().workAreaSize;

	initSiteSession(siteUrl);

	const window = new BrowserWindow({
		height: Math.round(screenSize.height * 0.9),
		width: Math.round(screenSize.width * 0.9),
		show: false,
		webPreferences: siteWebPreferences()
	});

	guardSiteWindow(window, siteUrl);
	window.once('ready-to-show', () => window.show());
	window.webContents.on(
		'did-fail-load',
		(event, errorCode, errorDescription, validatedUrl, isMainFrame) => {
			// -3 is a load that was abandoned for another, which isn't a failure.

			if (isMainFrame && errorCode !== -3) {
				console.warn(
					`Couldn't load ${validatedUrl}: ${errorDescription} (${errorCode})`
				);
				onLoadFailed?.(window);
			}
		}
	);
	window.loadURL(siteUrl);
	return window;
}

/**
 * Asks a window to close, resolving to whether it did. A window showing a
 * site doesn't if the user decides to stay because of unsaved changes.
 */
export function closeWindow(target: BrowserWindow) {
	return new Promise<boolean>(resolve => {
		if (target.isDestroyed()) {
			resolve(true);
			return;
		}

		const handleClosed = () => {
			target.off(closeCancelledEvent as any, handleCancelled);
			resolve(true);
		};
		const handleCancelled = () => {
			target.off('closed', handleClosed);
			resolve(false);
		};

		target.once('closed', handleClosed);
		target.once(closeCancelledEvent as any, handleCancelled);
		target.close();
	});
}
