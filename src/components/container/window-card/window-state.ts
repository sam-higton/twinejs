import * as React from 'react';
import {WindowMode, WindowRect} from './window-geometry';

/**
 * Where a window is, in a form that can be saved and given back to it later.
 */
export interface WindowState {
	mode: WindowMode;
	/**
	 * Position and size of the window when it's floating.
	 */
	rect: WindowRect;
	/**
	 * How the window is layered among other windows: one with a higher number
	 * is in front. This is only kept while the window is open, so that a window
	 * that's closed and opened again appears in front.
	 */
	zIndex?: number;
}

/**
 * Remembers where windows are, by an ID each window is given, so that a
 * window can be put back where it was the next time it appears--after the
 * page is reloaded, say.
 */
export interface WindowStateStore {
	/**
	 * Returns the state of every window that's known about.
	 */
	all: () => Record<string, WindowState>;
	/**
	 * Forgets a window.
	 */
	delete: (id: string) => void;
	/**
	 * Forgets how a window was layered, but not where it was.
	 */
	forgetStacking: (id: string) => void;
	get: (id: string) => WindowState | undefined;
	set: (id: string, state: WindowState) => void;
	/**
	 * Calls a function whenever anything in the store changes. Returns a
	 * function that stops that.
	 */
	subscribe: (listener: () => void) => () => void;
}

const modes: WindowMode[] = ['floating', 'left', 'right', 'maximized'];

function isRect(value: any): value is WindowRect {
	return (
		typeof value === 'object' &&
		value !== null &&
		['height', 'left', 'top', 'width'].every(
			name => typeof value[name] === 'number' && Number.isFinite(value[name])
		)
	);
}

/**
 * Returns the usable window states in a value that's come from somewhere we
 * can't trust to be well-formed, like browser storage. How the windows are
 * layered is kept, but renumbered from 2 up so that the numbers stay small
 * however many times they're saved and loaded.
 */
export function parseWindowStates(value: unknown): Record<string, WindowState> {
	const result: Record<string, WindowState> = {};

	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		return result;
	}

	for (const [id, state] of Object.entries(value as Record<string, any>)) {
		if (
			typeof state === 'object' &&
			state !== null &&
			modes.includes(state.mode) &&
			isRect(state.rect)
		) {
			const {height, left, top, width} = state.rect;

			result[id] = {mode: state.mode, rect: {height, left, top, width}};

			if (Number.isFinite(state.zIndex)) {
				result[id].zIndex = state.zIndex;
			}
		}
	}

	Object.values(result)
		.filter(({zIndex}) => zIndex !== undefined)
		.sort((a, b) => (a.zIndex as number) - (b.zIndex as number))
		.forEach((state, index) => (state.zIndex = index + 2));
	return result;
}

function sameState(a: WindowState | undefined, b: WindowState) {
	return (
		a !== undefined &&
		a.mode === b.mode &&
		a.zIndex === b.zIndex &&
		a.rect.height === b.rect.height &&
		a.rect.left === b.rect.left &&
		a.rect.top === b.rect.top &&
		a.rect.width === b.rect.width
	);
}

export function createWindowStateStore(
	initial: Record<string, WindowState> = {}
): WindowStateStore {
	let states = {...initial};
	const listeners = new Set<() => void>();

	function changed() {
		// A listener might unsubscribe, or subscribe another, while we do this.

		for (const listener of Array.from(listeners)) {
			listener();
		}
	}

	const has = (id: string) => Object.hasOwnProperty.call(states, id);

	return {
		all: () => ({...states}),
		delete(id) {
			if (has(id)) {
				states = {...states};
				delete states[id];
				changed();
			}
		},
		forgetStacking(id) {
			if (has(id) && states[id].zIndex !== undefined) {
				const {mode, rect} = states[id];

				states = {...states, [id]: {mode, rect}};
				changed();
			}
		},
		get: id => (has(id) ? states[id] : undefined),
		set(id, state) {
			if (!has(id) || !sameState(states[id], state)) {
				states = {...states, [id]: {...state, rect: {...state.rect}}};
				changed();
			}
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
	};
}

/**
 * If this provides a store, windows that have a `stateId` start out where the
 * store says they were, and tell it when they move.
 */
export const WindowStateContext = React.createContext<
	WindowStateStore | undefined
>(undefined);

WindowStateContext.displayName = 'WindowState';
