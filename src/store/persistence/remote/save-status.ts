// Tracks whether changes have made it to online storage. Savers (see
// saver.ts) register themselves here, and this module summarizes all of them
// for the UI.

import * as React from 'react';
import {isConnected, subscribeToConnection} from './client';

/**
 * Overall state of saving to online storage:
 *
 * - `idle`: nothing has needed saving yet
 * - `saving`: there are changes that haven't been saved yet
 * - `saved`: everything has been saved
 * - `failed`: a save failed and will be retried when asked, or when something
 *   else changes
 * - `offline`: there are changes that can't be saved until there's a
 *   connection again
 * - `conflict`: something couldn't be saved because it was changed somewhere
 *   else, and the user needs to decide what to do
 * - `signedOut`: saves are being refused because the user is signed out
 */
export type SaveState =
	'idle' | 'saving' | 'saved' | 'failed' | 'offline' | 'conflict' | 'signedOut';

/**
 * Something that couldn't be saved because it was changed somewhere else.
 */
export interface SaveConflict {
	/**
	 * Uniquely identifies what's in conflict.
	 */
	id: string;
	/**
	 * Resolves the conflict by overwriting the other version with ours.
	 */
	keepMine: () => void;
	/**
	 * Resolves the conflict by discarding our version and loading the other one.
	 */
	loadTheirs: () => void;
	/**
	 * User-facing name of what's in conflict, e.g. a story name.
	 */
	name: string;
}

export interface SaveStatus {
	conflicts: SaveConflict[];
	/**
	 * Can online storage be reached, as far as we know?
	 */
	connected: boolean;
	/**
	 * The most recent error, if state is `failed`.
	 */
	error?: Error;
	state: SaveState;
	/**
	 * Has something changed in online storage that this copy of the app
	 * doesn't have? The app needs to be loaded again to pick it up.
	 */
	updateAvailable: boolean;
}

export type SaverState =
	| 'idle'
	| 'pending'
	| 'saving'
	| 'failed'
	| 'offline'
	| 'conflict'
	| 'signedOut';

/**
 * What this module needs to know about a saver.
 */
export interface StatusSource {
	conflict?: () => SaveConflict;
	error?: Error;
	flush: () => Promise<void>;
	hasUnsavedChanges: () => boolean;
	retry: () => void;
	state: SaverState;
}

const sources = new Set<StatusSource>();
const listeners = new Set<(status: SaveStatus) => void>();
let hasSaved = false;
let updateAvailable = false;
let stopWatchingConnection: (() => void) | undefined;

const initialStatus = (): SaveStatus => ({
	conflicts: [],
	connected: true,
	state: 'idle',
	updateAvailable: false
});

let status = initialStatus();

function computeState(
	all: StatusSource[]
): Pick<SaveStatus, 'error' | 'state'> {
	if (all.some(source => source.state === 'conflict')) {
		return {state: 'conflict'};
	}

	if (all.some(source => source.state === 'signedOut')) {
		return {state: 'signedOut'};
	}

	const failed = all.find(source => source.state === 'failed');

	if (failed) {
		return {error: failed.error, state: 'failed'};
	}

	if (all.some(source => source.state === 'offline')) {
		return {state: 'offline'};
	}

	if (
		all.some(source => source.state === 'pending' || source.state === 'saving')
	) {
		return {state: 'saving'};
	}

	return {state: hasSaved ? 'saved' : 'idle'};
}

function computeStatus(): SaveStatus {
	const all = Array.from(sources);

	return {
		...computeState(all),
		updateAvailable,
		conflicts: all
			.filter(source => source.state === 'conflict' && source.conflict)
			.map(source => source.conflict!()),
		connected: isConnected() !== false
	};
}

function sameStatus(a: SaveStatus, b: SaveStatus) {
	return (
		a.state === b.state &&
		a.error === b.error &&
		a.connected === b.connected &&
		a.updateAvailable === b.updateAvailable &&
		a.conflicts.length === b.conflicts.length &&
		a.conflicts.every(
			(conflict, index) =>
				conflict.id === b.conflicts[index].id &&
				conflict.name === b.conflicts[index].name
		)
	);
}

/**
 * Should be called by a saver whenever its state changes.
 *
 * @param saved - true if the saver has just finished saving something
 */
export function saveStatusChanged(saved = false) {
	if (saved) {
		hasSaved = true;
	}

	// The status includes whether we're connected, so it changes when that
	// does.

	if (!stopWatchingConnection) {
		stopWatchingConnection = subscribeToConnection(() => saveStatusChanged());
	}

	const newStatus = computeStatus();

	if (sameStatus(status, newStatus)) {
		return;
	}

	status = newStatus;
	listeners.forEach(listener => listener(status));
}

/**
 * Adds a saver to the ones that are summarized.
 */
export function addStatusSource(source: StatusSource) {
	sources.add(source);
	saveStatusChanged();
}

/**
 * Removes a saver from the ones that are summarized.
 */
export function removeStatusSource(source: StatusSource) {
	sources.delete(source);
	saveStatusChanged();
}

/**
 * Returns the current state of saving.
 */
export function getSaveStatus() {
	return status;
}

/**
 * Calls a function whenever the state of saving changes. Returns a function
 * that stops this.
 */
export function subscribeToSaveStatus(listener: (status: SaveStatus) => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * Are there changes that haven't been saved? This includes changes that
 * couldn't be saved because of an error.
 */
export function hasUnsavedChanges() {
	return Array.from(sources).some(source => source.hasUnsavedChanges());
}

/**
 * Saves everything that's waiting to be saved right now, and resolves once
 * that's finished. It resolves whether or not saving succeeded, so check
 * `hasUnsavedChanges()` afterward if it matters.
 */
export async function flushSaves() {
	// Saving one thing can leave another needing to be saved--a story's entry
	// in the library after the story itself, for example--so we keep going
	// until nothing is waiting. Things that have failed to save aren't waiting:
	// they need something else to happen first.

	for (;;) {
		const waiting = Array.from(sources).filter(
			source => source.state === 'pending' || source.state === 'saving'
		);

		if (waiting.length === 0) {
			return;
		}

		await Promise.all(waiting.map(source => source.flush()));
	}
}

/**
 * Tries again to save anything that failed to save, including because the
 * user was signed out or there was no connection. Conflicts aren't retried,
 * because they need a decision from the user.
 */
export function retrySaves() {
	Array.from(sources)
		.filter(
			source =>
				source.state === 'failed' ||
				source.state === 'offline' ||
				source.state === 'signedOut'
		)
		.forEach(source => source.retry());
}

/**
 * Records whether online storage has something this copy of the app doesn't.
 */
export function setUpdateAvailable(value: boolean) {
	updateAvailable = value;
	saveStatusChanged();
}

/**
 * A React hook that returns the current state of saving.
 */
export function useSaveStatus() {
	const [current, setCurrent] = React.useState(status);

	React.useEffect(() => {
		// Catch up on anything that changed before this effect ran, including
		// the connection, which nothing may have told us about yet.

		saveStatusChanged();
		setCurrent(status);
		return subscribeToSaveStatus(setCurrent);
	}, []);

	return current;
}

/**
 * Forgets everything. This is for tests.
 */
export function resetSaveStatus() {
	sources.clear();
	listeners.clear();
	hasSaved = false;
	updateAvailable = false;
	stopWatchingConnection?.();
	stopWatchingConnection = undefined;
	status = initialStatus();
}
