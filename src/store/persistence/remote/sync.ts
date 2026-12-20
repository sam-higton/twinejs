// Notices when the connection to online storage comes and goes, and catches
// up when it comes back: changes that were made without it are saved, and we
// check whether anything changed online in the meantime.

import {
	checkConnection,
	connectionLost,
	isConnected,
	subscribeToConnection
} from './client';
import {isViewerTab, offlineStore} from './offline-store';
import {
	flushSaves,
	hasUnsavedChanges,
	retrySaves,
	setUpdateAvailable
} from './save-status';
import {flushLocalWrites, storiesChangedOnline} from './stories/story-files';

/**
 * How often to look for a connection while there isn't one, in milliseconds.
 * The browser tells us when it thinks it's back, but it can't know whether
 * online storage in particular can be reached.
 */
export const reconnectInterval = 30000;

async function catchUp() {
	retrySaves();
	await flushSaves();

	// Tabs that only show a story have no use for a newer one.

	if (isViewerTab()) {
		return;
	}

	try {
		if (await storiesChangedOnline()) {
			setUpdateAvailable(true);
		}
	} catch (error) {
		// We'll find out the next time the connection comes back, or when a
		// story that's changed is saved.
	}
}

/**
 * Should the user be warned before leaving the page that they'd lose
 * changes? Changes that can't be saved online for want of a connection are
 * safe in the offline copy, as long as the browser is keeping one.
 */
export function wouldLoseChanges() {
	if (!hasUnsavedChanges()) {
		return false;
	}

	// Start putting the very latest changes in the offline copy. The browser
	// finishes this even if the page goes away.

	flushLocalWrites();
	return isConnected() !== false || !offlineStore().persistent();
}

/**
 * Starts watching the connection. Returns a function that stops.
 */
export function startSync() {
	let wasOffline = isConnected() === false;
	const stopListening = subscribeToConnection(connected => {
		if (!connected) {
			wasOffline = true;
		} else if (wasOffline) {
			wasOffline = false;
			catchUp();
		}
	});

	function handleOnline() {
		checkConnection();
	}

	function handleFocus() {
		// What was wrong may have been fixed while the user was elsewhere, like
		// signing in again in another tab.

		if (isConnected() === false) {
			checkConnection();
		} else {
			retrySaves();
		}
	}

	function handleHidden() {
		if (document.visibilityState === 'hidden') {
			flushLocalWrites();
		}
	}

	const interval = window.setInterval(() => {
		if (isConnected() === false) {
			checkConnection();
		}
	}, reconnectInterval);

	window.addEventListener('online', handleOnline);
	window.addEventListener('offline', connectionLost);
	window.addEventListener('focus', handleFocus);
	window.addEventListener('pagehide', flushLocalWrites);
	document.addEventListener('visibilitychange', handleHidden);

	return () => {
		stopListening();
		window.clearInterval(interval);
		window.removeEventListener('online', handleOnline);
		window.removeEventListener('offline', connectionLost);
		window.removeEventListener('focus', handleFocus);
		window.removeEventListener('pagehide', flushLocalWrites);
		document.removeEventListener('visibilitychange', handleHidden);
	};
}
