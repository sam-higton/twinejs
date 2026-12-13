import {DialogsState} from '../../dialogs.types';
import {PassageEditStack} from '../../passage-edit';
import {
	addPassageEditors,
	defaultPassageEditorLimit,
	movePassageEditor,
	removePassageEditors,
	setActivePassageEditorGroup
} from '../action-creators';

function stackState(props: Record<string, unknown>): DialogsState {
	return [
		{
			props,
			collapsed: false,
			component: PassageEditStack,
			highlighted: false,
			maximized: false
		}
	];
}

describe('addPassageEditors', () => {
	it("dispatches an action to create a passage editor stack if one doesn't exist", () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['test-passage-id'])(dispatch, () => []);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					component: PassageEditStack,
					props: {
						activeGroupId: 0,
						groups: [{id: 0, passageIds: ['test-passage-id']}],
						passageIds: ['test-passage-id'],
						storyId: 'test-story-id'
					},
					type: 'addDialog'
				}
			]
		]);
	});

	it('puts all passages in one window as tabs when creating a stack', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['a', 'b', 'c'])(dispatch, () => []);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					component: PassageEditStack,
					props: {
						activeGroupId: 0,
						groups: [{id: 0, passageIds: ['a', 'b', 'c']}],
						passageIds: ['a', 'b', 'c'],
						storyId: 'test-story-id'
					},
					type: 'addDialog'
				}
			]
		]);
	});

	it('dispatches an action to add passages to the top of an existing stack', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['test-passage-id'])(dispatch, () =>
			stackState({
				passageIds: ['existing-passage-id'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 0,
						groups: [
							{id: 0, passageIds: ['existing-passage-id', 'test-passage-id']}
						],
						passageIds: ['test-passage-id', 'existing-passage-id'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('dispatches an action to brings existing passages to the top of the stack', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['test-passage-id'])(dispatch, () =>
			stackState({
				passageIds: ['existing-passage-id', 'test-passage-id'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 0,
						groups: [
							{id: 0, passageIds: ['existing-passage-id', 'test-passage-id']}
						],
						passageIds: ['test-passage-id', 'existing-passage-id'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('adds a passage that is not open yet as the last tab of the active group', () => {
		const dispatch = jest.fn();

		// The active group isn't the one with the most recently used passage.
		// This happens when the user has moved a window without working in it.

		addPassageEditors('test-story-id', ['c'])(dispatch, () =>
			stackState({
				activeGroupId: 1,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['a', 'b'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 1,
						groups: [
							{id: 0, passageIds: ['a']},
							{id: 1, passageIds: ['b', 'c']}
						],
						passageIds: ['c', 'a', 'b'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('adds several passages that are not open yet to the active group in order', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['c', 'd'])(dispatch, () =>
			stackState({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['b', 'a'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls[0][0].props).toEqual({
			activeGroupId: 0,
			groups: [
				{id: 0, passageIds: ['a', 'c', 'd']},
				{id: 1, passageIds: ['b']}
			],
			passageIds: ['c', 'd', 'b', 'a'],
			storyId: 'test-story-id'
		});
	});

	it('makes the group of a passage that is already open the active one, without moving its tab', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['b'])(dispatch, () =>
			stackState({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['c', 'b']}
				],
				passageIds: ['a', 'b', 'c'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 1,
						groups: [
							{id: 0, passageIds: ['a']},
							{id: 1, passageIds: ['c', 'b']}
						],
						passageIds: ['b', 'a', 'c'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('keeps other props of the stack', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['b'])(dispatch, () =>
			stackState({
				mockProp: true,
				passageIds: ['a'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls[0][0].props).toEqual(
			expect.objectContaining({mockProp: true, storyId: 'test-story-id'})
		);
	});

	it('finds the stack among other dialogs', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['b'])(dispatch, () => [
			{
				collapsed: false,
				component: () => null,
				highlighted: false,
				maximized: false
			},
			...stackState({passageIds: ['a'], storyId: 'test-story-id'})
		]);
		expect(dispatch.mock.calls).toEqual([
			[expect.objectContaining({index: 1, type: 'setDialogProps'})]
		]);
	});

	it('clamps the size of the editor stack to the limit specified', () => {
		const dispatch = jest.fn();

		addPassageEditors(
			'test-story-id',
			['test-passage-id'],
			3
		)(dispatch, () =>
			stackState({
				passageIds: [
					'existing-passage-id-1',
					'existing-passage-id-2',
					'existing-passage-id-3'
				],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 0,
						groups: [
							{
								id: 0,
								passageIds: [
									'existing-passage-id-1',
									'existing-passage-id-2',
									'test-passage-id'
								]
							}
						],
						passageIds: [
							'test-passage-id',
							'existing-passage-id-1',
							'existing-passage-id-2'
						],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('clamps the size of a new editor stack to the limit specified', () => {
		const dispatch = jest.fn();

		addPassageEditors('test-story-id', ['a', 'b', 'c'], 2)(dispatch, () => []);
		expect(dispatch.mock.calls[0][0].props).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a', 'b']}],
			passageIds: ['a', 'b'],
			storyId: 'test-story-id'
		});
	});

	it('removes a group if the limit closes every passage in it', () => {
		const dispatch = jest.fn();

		addPassageEditors(
			'test-story-id',
			['c'],
			2
		)(dispatch, () =>
			stackState({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['a', 'b'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls[0][0].props).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a', 'c']}],
			passageIds: ['c', 'a'],
			storyId: 'test-story-id'
		});
	});

	it('allows 12 passages to be open by default', () => {
		const dispatch = jest.fn();
		const existing = Array.from(
			{length: 12},
			(_, index) => `existing-${index}`
		);

		expect(defaultPassageEditorLimit).toBe(12);
		addPassageEditors('test-story-id', ['test-passage-id'])(dispatch, () =>
			stackState({passageIds: existing, storyId: 'test-story-id'})
		);

		const {groups, passageIds} = dispatch.mock.calls[0][0].props;

		expect(passageIds).toEqual(['test-passage-id', ...existing.slice(0, 11)]);
		expect(groups).toEqual([
			{id: 0, passageIds: [...existing.slice(0, 11), 'test-passage-id']}
		]);
	});
});

describe('removePassageEditors', () => {
	it('dispatches an action to remove passages from a stack', () => {
		const dispatch = jest.fn();

		removePassageEditors(['test-passage-id'])(dispatch, () =>
			stackState({
				passageIds: [
					'existing-passage-id-1',
					'test-passage-id',
					'existing-passage-id-2'
				],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 0,
						groups: [
							{
								id: 0,
								passageIds: ['existing-passage-id-1', 'existing-passage-id-2']
							}
						],
						passageIds: ['existing-passage-id-1', 'existing-passage-id-2'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('removes the passages from their groups, and removes groups left empty', () => {
		const dispatch = jest.fn();

		removePassageEditors(['b', 'c'])(dispatch, () =>
			stackState({
				activeGroupId: 1,
				groups: [
					{id: 0, passageIds: ['a', 'b']},
					{id: 1, passageIds: ['c']},
					{id: 2, passageIds: ['d']}
				],
				passageIds: ['c', 'd', 'a', 'b'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						// The active group was removed, so it becomes the one with the
						// most recently used passage.
						activeGroupId: 2,
						groups: [
							{id: 0, passageIds: ['a']},
							{id: 2, passageIds: ['d']}
						],
						passageIds: ['d', 'a'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it('dispatches an action to close a stack if all passages have been removed from it', () => {
		const dispatch = jest.fn();

		removePassageEditors(['test-passage-id'])(dispatch, () =>
			stackState({
				passageIds: ['test-passage-id'],
				storyId: 'test-story-id'
			})
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					type: 'removeDialog'
				}
			]
		]);
	});

	it('does nothing if no passage stack is in state', () => {
		const dispatch = jest.fn();
		const warnSpy = jest.spyOn(console, 'warn').mockReturnValue();

		removePassageEditors(['test-passage-id'])(dispatch, () => []);
		expect(dispatch).not.toHaveBeenCalled();
		warnSpy.mockRestore();
	});
});

describe('movePassageEditor', () => {
	const props = {
		activeGroupId: 0,
		groups: [
			{id: 0, passageIds: ['a', 'b']},
			{id: 1, passageIds: ['c']}
		],
		passageIds: ['a', 'b', 'c'],
		storyId: 'test-story-id'
	};

	it("dispatches an action to move the passage's tab to another group", () => {
		const dispatch = jest.fn();

		movePassageEditor('b', {groupId: 1, index: 0})(dispatch, () =>
			stackState(props)
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 1,
						groups: [
							{id: 0, passageIds: ['a']},
							{id: 1, passageIds: ['b', 'c']}
						],
						passageIds: ['b', 'a', 'c'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it("dispatches an action to move the passage's tab within its group", () => {
		const dispatch = jest.fn();

		movePassageEditor('a', {groupId: 0, index: 1})(dispatch, () =>
			stackState(props)
		);
		expect(dispatch.mock.calls[0][0].props).toEqual({
			activeGroupId: 0,
			groups: [
				{id: 0, passageIds: ['b', 'a']},
				{id: 1, passageIds: ['c']}
			],
			passageIds: ['a', 'b', 'c'],
			storyId: 'test-story-id'
		});
	});

	it("dispatches an action to move the passage's tab to a new group", () => {
		const dispatch = jest.fn();

		movePassageEditor('b', {origin: {left: 10, top: 20}})(dispatch, () =>
			stackState(props)
		);
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {
						activeGroupId: 2,
						groups: [
							{id: 0, passageIds: ['a']},
							{id: 1, passageIds: ['c']},
							{id: 2, origin: {left: 10, top: 20}, passageIds: ['b']}
						],
						passageIds: ['b', 'a', 'c'],
						storyId: 'test-story-id'
					},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it("works if the stack doesn't have groups yet", () => {
		const dispatch = jest.fn();

		movePassageEditor('b', {origin: {left: 10, top: 20}})(dispatch, () =>
			stackState({passageIds: ['a', 'b'], storyId: 'test-story-id'})
		);
		expect(dispatch.mock.calls[0][0].props).toEqual({
			activeGroupId: 1,
			groups: [
				{id: 0, passageIds: ['a']},
				{id: 1, origin: {left: 10, top: 20}, passageIds: ['b']}
			],
			passageIds: ['b', 'a'],
			storyId: 'test-story-id'
		});
	});

	it('does nothing if no passage stack is in state', () => {
		const dispatch = jest.fn();
		const warnSpy = jest.spyOn(console, 'warn').mockReturnValue();

		movePassageEditor('a', {groupId: 1})(dispatch, () => []);
		expect(dispatch).not.toHaveBeenCalled();
		expect(warnSpy).toHaveBeenCalledTimes(1);
		warnSpy.mockRestore();
	});
});

describe('setActivePassageEditorGroup', () => {
	const props = {
		activeGroupId: 0,
		groups: [
			{id: 0, passageIds: ['a', 'b']},
			{id: 1, passageIds: ['c']}
		],
		passageIds: ['a', 'b', 'c'],
		storyId: 'test-story-id'
	};

	it('dispatches an action to change the active group', () => {
		const dispatch = jest.fn();

		setActivePassageEditorGroup(1)(dispatch, () => stackState(props));
		expect(dispatch.mock.calls).toEqual([
			[
				{
					index: 0,
					props: {...props, activeGroupId: 1},
					type: 'setDialogProps'
				}
			]
		]);
	});

	it("doesn't change which passage was used most recently", () => {
		const dispatch = jest.fn();

		setActivePassageEditorGroup(1)(dispatch, () => stackState(props));
		expect(dispatch.mock.calls[0][0].props.passageIds).toEqual(['a', 'b', 'c']);
	});

	it("works if the stack doesn't have groups yet", () => {
		const dispatch = jest.fn();

		// Without groups, every passage is in group 0, and it's the active one.

		setActivePassageEditorGroup(0)(dispatch, () =>
			stackState({passageIds: ['a', 'b'], storyId: 'test-story-id'})
		);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it('does nothing if the group is already active', () => {
		const dispatch = jest.fn();

		setActivePassageEditorGroup(0)(dispatch, () => stackState(props));
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("does nothing if the group doesn't exist", () => {
		const dispatch = jest.fn();

		setActivePassageEditorGroup(99)(dispatch, () => stackState(props));
		expect(dispatch).not.toHaveBeenCalled();
	});

	it('does nothing if no passage stack is in state', () => {
		const dispatch = jest.fn();

		setActivePassageEditorGroup(1)(dispatch, () => []);
		expect(dispatch).not.toHaveBeenCalled();
	});
});
