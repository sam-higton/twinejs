import {
	cascadedWindowRect,
	cascadeOffset,
	clampWindowRect,
	fitWindowRect,
	minVisibleWidth,
	minWindowSize,
	moveWindowRect,
	resizeWindowRect,
	titleBarHeight
} from '../window-geometry';

const bounds = {height: 800, width: 1000};

describe('clampWindowRect', () => {
	it('returns a rect that fits inside bounds unchanged', () => {
		const rect = {height: 300, left: 100, top: 50, width: 400};

		expect(clampWindowRect(rect, bounds)).toEqual(rect);
	});

	it('enforces a minimum size', () =>
		expect(
			clampWindowRect({height: 10, left: 100, top: 50, width: 20}, bounds)
		).toEqual({
			height: minWindowSize.height,
			left: 100,
			top: 50,
			width: minWindowSize.width
		}));

	it('limits size to the bounds', () =>
		expect(
			clampWindowRect({height: 2000, left: 0, top: 0, width: 3000}, bounds)
		).toEqual({height: bounds.height, left: 0, top: 0, width: bounds.width}));

	it('allows a rect smaller than the minimum if the bounds are smaller than that', () => {
		const tinyBounds = {height: 100, width: 150};

		expect(
			clampWindowRect({height: 100, left: 0, top: 0, width: 150}, tinyBounds)
		).toEqual({height: 100, left: 0, top: 0, width: 150});
	});

	it("doesn't allow the rect to go above the bounds", () =>
		expect(
			clampWindowRect({height: 300, left: 100, top: -50, width: 400}, bounds).top
		).toBe(0));

	it('keeps the title bar inside the bottom of the bounds', () =>
		expect(
			clampWindowRect({height: 300, left: 100, top: 5000, width: 400}, bounds)
				.top
		).toBe(bounds.height - titleBarHeight));

	it('keeps part of the rect visible at the left of the bounds', () =>
		expect(
			clampWindowRect({height: 300, left: -5000, top: 50, width: 400}, bounds)
				.left
		).toBe(minVisibleWidth - 400));

	it('keeps part of the rect visible at the right of the bounds', () =>
		expect(
			clampWindowRect({height: 300, left: 5000, top: 50, width: 400}, bounds)
				.left
		).toBe(bounds.width - minVisibleWidth));
});

describe('moveWindowRect', () => {
	const rect = {height: 300, left: 100, top: 50, width: 400};

	it('moves the rect by the offset', () =>
		expect(moveWindowRect(rect, 25, -10, bounds)).toEqual({
			height: 300,
			left: 125,
			top: 40,
			width: 400
		}));

	it('constrains the result to the bounds', () => {
		expect(moveWindowRect(rect, 0, -1000, bounds).top).toBe(0);
		expect(moveWindowRect(rect, 10000, 0, bounds).left).toBe(
			bounds.width - minVisibleWidth
		);
	});

	it("doesn't change the original rect", () => {
		moveWindowRect(rect, 25, -10, bounds);
		expect(rect).toEqual({height: 300, left: 100, top: 50, width: 400});
	});
});

describe('resizeWindowRect', () => {
	const rect = {height: 300, left: 100, top: 50, width: 400};

	describe('when dragging the east edge', () => {
		it('changes width only', () =>
			expect(resizeWindowRect(rect, 'e', 50, 70, bounds)).toEqual({
				...rect,
				width: 450
			}));

		it('enforces a minimum width', () =>
			expect(resizeWindowRect(rect, 'e', -1000, 0, bounds).width).toBe(
				minWindowSize.width
			));

		it("doesn't allow the edge to leave the bounds", () =>
			expect(resizeWindowRect(rect, 'e', 5000, 0, bounds).width).toBe(
				bounds.width - rect.left
			));
	});

	describe('when dragging the south edge', () => {
		it('changes height only', () =>
			expect(resizeWindowRect(rect, 's', 50, 70, bounds)).toEqual({
				...rect,
				height: 370
			}));

		it('enforces a minimum height', () =>
			expect(resizeWindowRect(rect, 's', 0, -1000, bounds).height).toBe(
				minWindowSize.height
			));

		it("doesn't allow the edge to leave the bounds", () =>
			expect(resizeWindowRect(rect, 's', 0, 5000, bounds).height).toBe(
				bounds.height - rect.top
			));
	});

	describe('when dragging the southeast corner', () => {
		it('changes width and height', () =>
			expect(resizeWindowRect(rect, 'se', 50, 70, bounds)).toEqual({
				...rect,
				height: 370,
				width: 450
			}));

		it('enforces a minimum size', () =>
			expect(resizeWindowRect(rect, 'se', -1000, -1000, bounds)).toEqual({
				...rect,
				...minWindowSize
			}));
	});

	describe('when dragging the west edge', () => {
		it('moves the left edge while keeping the right edge in place', () =>
			expect(resizeWindowRect(rect, 'w', -30, 70, bounds)).toEqual({
				...rect,
				left: 70,
				width: 430
			}));

		it('enforces a minimum width', () =>
			expect(resizeWindowRect(rect, 'w', 1000, 0, bounds)).toEqual({
				...rect,
				left: rect.left + rect.width - minWindowSize.width,
				width: minWindowSize.width
			}));

		it("doesn't allow the edge to leave the bounds", () =>
			expect(resizeWindowRect(rect, 'w', -5000, 0, bounds)).toEqual({
				...rect,
				left: 0,
				width: rect.left + rect.width
			}));

		it("doesn't pull the edge back into the bounds if it's already outside them", () => {
			const outside = {...rect, left: -50};

			expect(resizeWindowRect(outside, 'w', -5000, 0, bounds)).toEqual(outside);
		});
	});

	describe('when dragging the southwest corner', () => {
		it('moves the left edge and changes height', () =>
			expect(resizeWindowRect(rect, 'sw', -30, 70, bounds)).toEqual({
				height: 370,
				left: 70,
				top: 50,
				width: 430
			}));

		it('enforces a minimum size', () =>
			expect(resizeWindowRect(rect, 'sw', 1000, -1000, bounds)).toEqual({
				height: minWindowSize.height,
				left: rect.left + rect.width - minWindowSize.width,
				top: 50,
				width: minWindowSize.width
			}));
	});

	it("doesn't change the original rect", () => {
		resizeWindowRect(rect, 'sw', -30, 70, bounds);
		expect(rect).toEqual({height: 300, left: 100, top: 50, width: 400});
	});
});

describe('cascadedWindowRect', () => {
	it('puts slot 0 at the right edge of the bounds, at full height', () =>
		expect(cascadedWindowRect(bounds, 0, 600)).toEqual({
			height: bounds.height,
			left: 400,
			top: 0,
			width: 600
		}));

	it('steps later slots down and to the left', () => {
		expect(cascadedWindowRect(bounds, 1, 600)).toEqual({
			height: bounds.height - cascadeOffset,
			left: 400 - cascadeOffset,
			top: cascadeOffset,
			width: 600
		});
		expect(cascadedWindowRect(bounds, 3, 600)).toEqual({
			height: bounds.height - 3 * cascadeOffset,
			left: 400 - 3 * cascadeOffset,
			top: 3 * cascadeOffset,
			width: 600
		});
	});

	it('leaves space at the right for the right inset', () => {
		expect(cascadedWindowRect(bounds, 0, 300, 310)).toEqual({
			height: bounds.height,
			left: 390,
			top: 0,
			width: 300
		});
		expect(cascadedWindowRect(bounds, 1, 300, 310)).toEqual({
			height: bounds.height - cascadeOffset,
			left: 390 - cascadeOffset,
			top: cascadeOffset,
			width: 300
		});
	});

	it('keeps the window fully in view if there is no room for the right inset', () => {
		// 1024 - 600 - 610 would put the left edge at -186.

		expect(cascadedWindowRect({height: 768, width: 1024}, 0, 600, 610)).toEqual({
			height: 768,
			left: 0,
			top: 0,
			width: 600
		});
	});

	it('wraps the cascade when it would run out of horizontal space', () => {
		// (1000 - 600) / 40 = 10 steps are possible after slot 0.

		expect(cascadedWindowRect(bounds, 10, 600).left).toBe(0);
		expect(cascadedWindowRect(bounds, 11, 600)).toEqual(
			cascadedWindowRect(bounds, 0, 600)
		);
		expect(cascadedWindowRect(bounds, 12, 600)).toEqual(
			cascadedWindowRect(bounds, 1, 600)
		);
	});

	it('wraps the cascade when it would run out of vertical space', () => {
		const shortBounds = {height: 280, width: 2000};

		// (280 - 200) / 40 = 2 steps are possible after slot 0.

		expect(cascadedWindowRect(shortBounds, 2, 600).top).toBe(2 * cascadeOffset);
		expect(cascadedWindowRect(shortBounds, 3, 600)).toEqual(
			cascadedWindowRect(shortBounds, 0, 600)
		);
	});

	it('limits width to the bounds and never cascades if there is no room', () => {
		const narrowBounds = {height: 800, width: 500};
		const expected = {height: 800, left: 0, top: 0, width: 500};

		expect(cascadedWindowRect(narrowBounds, 0, 600)).toEqual(expected);
		expect(cascadedWindowRect(narrowBounds, 1, 600)).toEqual(expected);
		expect(cascadedWindowRect(narrowBounds, 5, 600)).toEqual(expected);
	});
});

describe('fitWindowRect', () => {
	it('returns a rect that fits inside bounds unchanged', () => {
		const rect = {height: 300, left: 100, top: 50, width: 400};

		expect(fitWindowRect(rect, bounds)).toEqual(rect);
	});

	it('moves a rect that sticks out past the right or bottom so that all of it is inside', () =>
		expect(
			fitWindowRect({height: 300, left: 900, top: 700, width: 400}, bounds)
		).toEqual({height: 300, left: 600, top: 500, width: 400}));

	it('moves a rect that sticks out past the left or top so that all of it is inside', () =>
		expect(
			fitWindowRect({height: 300, left: -50, top: -20, width: 400}, bounds)
		).toEqual({height: 300, left: 0, top: 0, width: 400}));

	it('moves a rect that is entirely outside so that all of it is inside', () =>
		expect(
			fitWindowRect({height: 300, left: 5000, top: 4000, width: 400}, bounds)
		).toEqual({height: 300, left: 600, top: 500, width: 400}));

	it('shrinks a rect that is bigger than the bounds to fill them', () =>
		expect(
			fitWindowRect({height: 2000, left: 300, top: 200, width: 3000}, bounds)
		).toEqual({height: 800, left: 0, top: 0, width: 1000}));

	it('enforces a minimum size', () =>
		expect(
			fitWindowRect({height: 10, left: 100, top: 50, width: 20}, bounds)
		).toEqual({
			height: minWindowSize.height,
			left: 100,
			top: 50,
			width: minWindowSize.width
		}));
});
