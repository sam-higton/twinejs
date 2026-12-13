import {act, renderHook} from '@testing-library/react-hooks';
import {useWindowStacking} from '../use-window-stacking';

describe('useWindowStacking()', () => {
	it('gives each new instance a higher z-index than the last', () => {
		const first = renderHook(() => useWindowStacking());
		const second = renderHook(() => useWindowStacking());
		const third = renderHook(() => useWindowStacking());

		expect(second.result.current.zIndex).toBeGreaterThan(
			first.result.current.zIndex
		);
		expect(third.result.current.zIndex).toBeGreaterThan(
			second.result.current.zIndex
		);
	});

	it('keeps the same z-index across renders', () => {
		const {rerender, result} = renderHook(() => useWindowStacking());
		const {zIndex} = result.current;

		rerender();
		expect(result.current.zIndex).toBe(zIndex);
	});

	it('puts an instance above all others when raise() is called', () => {
		const first = renderHook(() => useWindowStacking());
		const second = renderHook(() => useWindowStacking());
		const third = renderHook(() => useWindowStacking());

		act(() => first.result.current.raise());
		expect(first.result.current.zIndex).toBeGreaterThan(
			second.result.current.zIndex
		);
		expect(first.result.current.zIndex).toBeGreaterThan(
			third.result.current.zIndex
		);

		// The others should keep their relative order.

		expect(third.result.current.zIndex).toBeGreaterThan(
			second.result.current.zIndex
		);
		act(() => second.result.current.raise());
		expect(second.result.current.zIndex).toBeGreaterThan(
			first.result.current.zIndex
		);
	});

	it('does nothing when raise() is called on the topmost instance', () => {
		renderHook(() => useWindowStacking());

		const top = renderHook(() => useWindowStacking());
		const {zIndex} = top.result.current;

		act(() => top.result.current.raise());
		expect(top.result.current.zIndex).toBe(zIndex);
		act(() => top.result.current.raise());
		expect(top.result.current.zIndex).toBe(zIndex);

		// A new instance should get the very next z-index.

		const next = renderHook(() => useWindowStacking());

		expect(next.result.current.zIndex).toBe(zIndex + 1);
	});

	it('returns a raise function that stays the same across renders', () => {
		const {rerender, result} = renderHook(() => useWindowStacking());
		const {raise} = result.current;

		act(() => raise());
		rerender();
		expect(result.current.raise).toBe(raise);
	});
});
