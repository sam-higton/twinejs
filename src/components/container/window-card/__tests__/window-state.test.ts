import {
	createWindowStateStore,
	parseWindowStates,
	WindowState
} from '../window-state';

const state: WindowState = {
	mode: 'floating',
	rect: {height: 300, left: 10, top: 20, width: 400}
};

describe('parseWindowStates()', () => {
	it('returns well-formed window states', () =>
		expect(
			parseWindowStates({
				one: state,
				two: {...state, mode: 'left'}
			})
		).toEqual({one: state, two: {...state, mode: 'left'}}));

	it.each([
		['undefined', undefined],
		['null', null],
		['a string', 'bad'],
		['a number', 1],
		['an array', [state]]
	])('returns nothing if given %s', (_, value) =>
		expect(parseWindowStates(value)).toEqual({})
	);

	it.each([
		['null', null],
		['a string', 'bad'],
		['a state with no mode', {rect: state.rect}],
		['a state with an unknown mode', {...state, mode: 'bad'}],
		['a state with no rect', {mode: 'floating'}],
		['a state with a non-object rect', {...state, rect: 'bad'}],
		[
			'a state missing part of its rect',
			{...state, rect: {height: 1, left: 1}}
		],
		[
			'a state with a non-numeric rect',
			{...state, rect: {...state.rect, width: '400'}}
		],
		[
			'a state with a non-finite rect',
			{...state, rect: {...state.rect, width: null}}
		]
	])('leaves out %s', (_, value) =>
		expect(parseWindowStates({bad: value, good: state})).toEqual({
			good: state
		})
	);

	it('leaves out anything extra in a state', () =>
		expect(
			parseWindowStates({
				one: {...state, extra: true, rect: {...state.rect, extra: true}}
			})
		).toEqual({one: state}));

	it('renumbers how windows are layered from 2, keeping their order', () =>
		expect(
			parseWindowStates({
				front: {...state, zIndex: 900},
				back: {...state, zIndex: 17},
				middle: {...state, zIndex: 250},
				none: state
			})
		).toEqual({
			front: {...state, zIndex: 4},
			back: {...state, zIndex: 2},
			middle: {...state, zIndex: 3},
			none: state
		}));

	it('keeps how much space a window had', () =>
		expect(
			parseWindowStates({
				one: {...state, bounds: {height: 800, width: 1000, extra: true}}
			})
		).toEqual({one: {...state, bounds: {height: 800, width: 1000}}}));

	it.each([
		['is not an object', 'bad'],
		['is null', null],
		['is missing a dimension', {height: 800}],
		['is not numeric', {height: '800', width: 1000}]
	])('ignores how much space a window had if that %s', (_, bounds) =>
		expect(parseWindowStates({one: {...state, bounds}})).toEqual({
			one: state
		})
	);

	it('ignores layering that is not a number', () =>
		expect(parseWindowStates({one: {...state, zIndex: 'bad'}})).toEqual({
			one: state
		}));
});

describe('createWindowStateStore()', () => {
	it('starts with the states it is given', () => {
		const store = createWindowStateStore({one: state});

		expect(store.get('one')).toEqual(state);
		expect(store.all()).toEqual({one: state});
	});

	it('starts empty by default', () =>
		expect(createWindowStateStore().all()).toEqual({}));

	it('returns undefined for a window it does not know', () => {
		const store = createWindowStateStore({one: state});

		expect(store.get('two')).toBeUndefined();
		expect(store.get('toString')).toBeUndefined();
	});

	it('remembers a state that is set', () => {
		const store = createWindowStateStore();

		store.set('one', {...state, zIndex: 5});
		expect(store.get('one')).toEqual({...state, zIndex: 5});
	});

	it('is not affected by later changes to an object it was given', () => {
		const store = createWindowStateStore();
		const changing = {...state, rect: {...state.rect}};

		store.set('one', changing);
		changing.rect.left = 999;
		expect(store.get('one')).toEqual(state);
	});

	it('forgets a state that is deleted', () => {
		const store = createWindowStateStore({one: state, two: state});

		store.delete('one');
		expect(store.all()).toEqual({two: state});
	});

	it('forgets how a window was layered but nothing else about it', () => {
		const remembered = {...state, bounds: {height: 800, width: 1000}};
		const store = createWindowStateStore({one: {...remembered, zIndex: 5}});

		store.forgetStacking('one');
		expect(store.get('one')).toEqual(remembered);
	});

	it('notices a change in how much space a window had', () => {
		const store = createWindowStateStore();
		const listener = jest.fn();

		store.set('one', {...state, bounds: {height: 800, width: 1000}});
		store.subscribe(listener);
		store.set('one', {...state, bounds: {height: 800, width: 1000}});
		expect(listener).not.toHaveBeenCalled();
		store.set('one', {...state, bounds: {height: 600, width: 1000}});
		expect(listener).toHaveBeenCalledTimes(1);
		expect(store.get('one')?.bounds).toEqual({height: 600, width: 1000});
	});

	describe('when reset', () => {
		it('forgets every window', () => {
			const store = createWindowStateStore({one: state, two: state});

			store.reset();
			expect(store.all()).toEqual({});
		});

		it('tells reset listeners, then subscribers', () => {
			const store = createWindowStateStore({one: state});
			const calls: string[] = [];

			store.subscribe(() => calls.push(`changed ${Object.keys(store.all())}`));
			store.onReset(() => {
				calls.push('reset');
				store.set('one', {...state, mode: 'left'});
			});
			store.reset();
			expect(calls).toEqual(['reset', 'changed one', 'changed one']);
			expect(store.get('one')).toEqual({...state, mode: 'left'});
		});

		it('stops telling a reset listener once it unsubscribes', () => {
			const store = createWindowStateStore();
			const listener = jest.fn();
			const unsubscribe = store.onReset(listener);

			unsubscribe();
			store.reset();
			expect(listener).not.toHaveBeenCalled();
		});
	});

	it('tells subscribers about changes', () => {
		const store = createWindowStateStore({one: {...state, zIndex: 5}});
		const listener = jest.fn();

		store.subscribe(listener);
		store.set('two', state);
		expect(listener).toHaveBeenCalledTimes(1);
		store.set('two', {...state, mode: 'left'});
		expect(listener).toHaveBeenCalledTimes(2);
		store.set('two', {...state, mode: 'left', zIndex: 3});
		expect(listener).toHaveBeenCalledTimes(3);
		store.forgetStacking('one');
		expect(listener).toHaveBeenCalledTimes(4);
		store.delete('one');
		expect(listener).toHaveBeenCalledTimes(5);
	});

	it("doesn't tell subscribers when nothing has changed", () => {
		const store = createWindowStateStore({one: state});
		const listener = jest.fn();

		store.subscribe(listener);
		store.set('one', {...state, rect: {...state.rect}});
		store.delete('two');
		store.forgetStacking('one');
		store.forgetStacking('two');
		expect(listener).not.toHaveBeenCalled();
	});

	it('stops telling a subscriber once it unsubscribes', () => {
		const store = createWindowStateStore();
		const listener = jest.fn();
		const unsubscribe = store.subscribe(listener);

		unsubscribe();
		store.set('one', state);
		expect(listener).not.toHaveBeenCalled();
	});
});
