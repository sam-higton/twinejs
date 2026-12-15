/**
 * How a window is laid out inside its layer. `floating` windows have a
 * user-controlled position and size; the others are snapped to part of the
 * layer and ignore the window's floating rect until they're unsnapped.
 */
export type WindowMode = 'floating' | 'left' | 'right' | 'maximized';

export interface WindowRect {
	height: number;
	left: number;
	top: number;
	width: number;
}

export interface WindowBounds {
	height: number;
	width: number;
}

/**
 * Which edges of a window a resize drag is moving.
 */
export type WindowResizeEdge = 'e' | 's' | 'se' | 'sw' | 'w';

/**
 * Smallest size a window can be resized to.
 */
export const minWindowSize = {height: 200, width: 280};

/**
 * How much of a window must stay inside its layer horizontally, so that it
 * can always be grabbed and dragged back.
 */
export const minVisibleWidth = 80;

/**
 * Height of a window's title bar. This must stay inside the layer vertically.
 * It corresponds to --control-height in CSS.
 */
export const titleBarHeight = 40;

/**
 * Gap between cascaded windows. This is the title bar height so that every
 * title bar in a cascade stays visible.
 */
export const cascadeOffset = titleBarHeight;

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(value, max));
}

/**
 * Constrains a window rect so that its size is sensible and its title bar is
 * reachable inside the bounds.
 */
export function clampWindowRect(
	rect: WindowRect,
	bounds: WindowBounds
): WindowRect {
	const width = clamp(
		rect.width,
		Math.min(minWindowSize.width, bounds.width),
		Math.max(bounds.width, minWindowSize.width)
	);
	const height = clamp(
		rect.height,
		Math.min(minWindowSize.height, bounds.height),
		Math.max(bounds.height, minWindowSize.height)
	);

	return {
		height,
		width,
		left: clamp(
			rect.left,
			minVisibleWidth - width,
			Math.max(bounds.width - minVisibleWidth, 0)
		),
		top: clamp(rect.top, 0, Math.max(bounds.height - titleBarHeight, 0))
	};
}

/**
 * Constrains a window rect so that all of it is inside the bounds, making it
 * smaller if that's what it takes. Use this to put a window somewhere it's
 * easy to find; `clampWindowRect()` only makes sure it can be found at all.
 */
export function fitWindowRect(
	rect: WindowRect,
	bounds: WindowBounds
): WindowRect {
	const {height, width} = clampWindowRect(rect, bounds);

	return {
		height,
		width,
		left: clamp(rect.left, 0, Math.max(bounds.width - width, 0)),
		top: clamp(rect.top, 0, Math.max(bounds.height - height, 0))
	};
}

/**
 * Returns a rect moved by an offset, constrained to the bounds.
 */
export function moveWindowRect(
	rect: WindowRect,
	deltaLeft: number,
	deltaTop: number,
	bounds: WindowBounds
) {
	return clampWindowRect(
		{...rect, left: rect.left + deltaLeft, top: rect.top + deltaTop},
		bounds
	);
}

/**
 * Returns a rect resized by dragging one of its edges by an offset. The
 * opposite edges stay where they are.
 */
export function resizeWindowRect(
	rect: WindowRect,
	edge: WindowResizeEdge,
	deltaLeft: number,
	deltaTop: number,
	bounds: WindowBounds
): WindowRect {
	const result = {...rect};

	if (edge === 'e' || edge === 'se') {
		result.width = clamp(
			rect.width + deltaLeft,
			minWindowSize.width,
			Math.max(bounds.width - rect.left, minWindowSize.width)
		);
	}

	if (edge === 'w' || edge === 'sw') {
		// The right edge is fixed, so the left edge can't move so far right that
		// the window becomes too narrow, or so far left that it leaves the layer.

		const right = rect.left + rect.width;
		const left = clamp(
			rect.left + deltaLeft,
			Math.min(0, rect.left),
			right - minWindowSize.width
		);

		result.left = left;
		result.width = right - left;
	}

	if (edge === 's' || edge === 'se' || edge === 'sw') {
		result.height = clamp(
			rect.height + deltaTop,
			minWindowSize.height,
			Math.max(bounds.height - rect.top, minWindowSize.height)
		);
	}

	return result;
}

/**
 * Returns a rect for a window in a cascade along the right side of the
 * bounds. Slot 0 fills the full height at the right edge; each later slot
 * steps down and to the left so that every title bar is visible.
 *
 * @param rightInset - extra space to leave on the right, e.g. for something
 * else that is docked there
 */
export function cascadedWindowRect(
	bounds: WindowBounds,
	slot: number,
	width: number,
	rightInset = 0
): WindowRect {
	const clampedWidth = Math.min(width, bounds.width);

	// Wrap the cascade if it'd push the window too far down or left.

	const maxSteps = Math.max(
		1,
		Math.min(
			Math.floor((bounds.height - minWindowSize.height) / cascadeOffset),
			Math.floor((bounds.width - clampedWidth - rightInset) / cascadeOffset)
		) + 1
	);
	const offset = (slot % maxSteps) * cascadeOffset;

	// If there isn't room to leave the inset, overlapping what's docked is
	// better than putting part of the window out of view.

	return clampWindowRect(
		{
			height: bounds.height - offset,
			left: Math.max(bounds.width - clampedWidth - rightInset - offset, 0),
			top: offset,
			width: clampedWidth
		},
		bounds
	);
}
