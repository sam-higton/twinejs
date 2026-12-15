import * as React from 'react';

// The highest z-index handed out so far. This is shared by everything that
// uses this hook so that they can all be layered relative to each other.

let topZIndex = 1;

/**
 * Manages a z-index for something that can be brought in front of its
 * siblings, like a window. Whatever was most recently raised (or created)
 * is on top.
 *
 * @param initial - if set, start with this z-index instead of on top. This
 * is for putting things back in the order they were once in.
 */
export function useWindowStacking(initial?: number) {
	const [zIndex, setZIndex] = React.useState(() => {
		if (initial === undefined) {
			return ++topZIndex;
		}

		// Anything raised or created after this still has to end up on top.

		topZIndex = Math.max(topZIndex, initial);
		return initial;
	});
	const current = React.useRef(zIndex);
	const raise = React.useCallback(() => {
		if (current.current !== topZIndex) {
			current.current = ++topZIndex;
			setZIndex(current.current);
		}
	}, []);

	return {raise, zIndex};
}
