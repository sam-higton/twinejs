import {
	ConflictError,
	isConnected,
	OfflineError,
	SignedOutError
} from './client';
import {
	addStatusSource,
	removeStatusSource,
	SaveConflict,
	SaverState,
	saveStatusChanged,
	StatusSource
} from './save-status';

export interface SaverOptions {
	/**
	 * Describes this saver's work to the user if it's in conflict. If omitted,
	 * conflicts are treated as ordinary failures.
	 */
	conflict?: () => SaveConflict;
	/**
	 * How long to wait after being asked to save before doing it, in
	 * milliseconds. Asking again during this time restarts the wait.
	 */
	delay?: number;
	/**
	 * Does the actual saving. This should look up what needs saving when it's
	 * called. If this rejects, the saver considers the work still to be done.
	 */
	run: () => Promise<void>;
}

export interface Saver extends StatusSource {
	/**
	 * Forgets any work waiting to be done and removes this saver from the save
	 * status. A run that's already started will finish.
	 */
	dispose: () => void;
	/**
	 * Asks for a save to happen soon.
	 */
	schedule: () => void;
}

/**
 * Creates something that saves in the background: it waits for changes to
 * settle down, never runs two saves at once, and keeps track of whether the
 * latest changes have been saved. Its state is reflected in the save status.
 */
export function createSaver(options: SaverOptions): Saver {
	const {delay = 1000, run} = options;
	let dirty = false;
	let disposed = false;
	let running: Promise<void> | undefined;
	let timeout: number | undefined;

	function setState(state: SaverState, error?: Error, saved?: boolean) {
		saver.state = state;
		saver.error = error;
		saveStatusChanged(saved);
	}

	function clearTimer() {
		if (timeout !== undefined) {
			window.clearTimeout(timeout);
			timeout = undefined;
		}
	}

	function start(): Promise<void> {
		clearTimer();

		if (running) {
			return running;
		}

		dirty = false;
		setState('saving');
		running = run().then(
			() => {
				running = undefined;

				if (disposed) {
					return;
				}

				if (dirty) {
					// Something changed while we were saving. We'll go around again
					// when the timer set by that change fires--or right now, if it
					// already has.

					setState('pending', undefined, true);

					if (timeout === undefined) {
						start();
					}
				} else {
					setState('idle', undefined, true);
				}
			},
			error => {
				running = undefined;

				if (disposed) {
					return;
				}

				// We still have work to do.

				dirty = true;

				if (error instanceof SignedOutError) {
					setState('signedOut', error);
				} else if (error instanceof OfflineError) {
					// Nothing's wrong with what we're saving. It has to wait until
					// there's a connection again.

					setState('offline', error);
				} else if (error instanceof ConflictError && options.conflict) {
					setState('conflict', error);
				} else {
					console.warn('Could not save to online storage', error);
					setState('failed', error);
				}
			}
		);

		return running;
	}

	const saver: Saver = {
		conflict: options.conflict,
		state: 'idle',

		dispose() {
			disposed = true;
			dirty = false;
			clearTimer();
			removeStatusSource(saver);
		},

		async flush() {
			// Finish anything in progress, then save any changes that arrived in
			// the meantime. We stop if a save fails, since trying again right away
			// probably won't help.

			while (!disposed) {
				if (running) {
					await running;
				} else if (dirty && saver.state === 'pending') {
					await start();
				} else {
					break;
				}
			}
		},

		hasUnsavedChanges() {
			return !disposed && (dirty || !!running);
		},

		retry() {
			if (disposed || !dirty || running) {
				return;
			}

			start();
		},

		schedule() {
			if (disposed) {
				return;
			}

			dirty = true;

			// A conflict needs a decision from the user, and being signed out needs
			// them to sign in. Trying again by ourselves wouldn't accomplish
			// anything. A plain failure is worth trying again, though.

			if (saver.state === 'conflict' || saver.state === 'signedOut') {
				return;
			}

			// Likewise, while we know there's no connection. We're asked to try
			// again when it comes back.

			if (saver.state === 'offline' && isConnected() === false) {
				return;
			}

			if (saver.state !== 'saving') {
				setState('pending');
			}

			clearTimer();
			timeout = window.setTimeout(() => {
				timeout = undefined;
				start();
			}, delay);
		}
	};

	addStatusSource(saver);
	return saver;
}
