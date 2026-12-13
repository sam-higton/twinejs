import {
	groupWithPassage,
	movePassageInLayout,
	normalizePassageEditLayout,
	PassageEditLayout,
	selectedPassageId
} from '../passage-edit-groups';

describe('groupWithPassage', () => {
	const groups = [
		{id: 0, passageIds: ['a', 'b']},
		{id: 1, passageIds: ['c']}
	];

	it('returns the group that contains a passage', () => {
		expect(groupWithPassage(groups, 'a')).toBe(groups[0]);
		expect(groupWithPassage(groups, 'b')).toBe(groups[0]);
		expect(groupWithPassage(groups, 'c')).toBe(groups[1]);
	});

	it("returns undefined if the passage isn't in a group", () => {
		expect(groupWithPassage(groups, 'd')).toBeUndefined();
		expect(groupWithPassage([], 'a')).toBeUndefined();
	});
});

describe('selectedPassageId', () => {
	const group = {id: 0, passageIds: ['a', 'b', 'c']};

	it('returns whichever passage in the group was used most recently', () => {
		expect(selectedPassageId(group, ['b', 'a', 'c'])).toBe('b');
		expect(selectedPassageId(group, ['c', 'b', 'a'])).toBe('c');
	});

	it('ignores passages in other groups', () => {
		expect(selectedPassageId(group, ['x', 'y', 'c', 'a', 'b'])).toBe('c');
	});

	it("returns the group's first passage if none of them are in the list of passages", () => {
		expect(selectedPassageId(group, ['x'])).toBe('a');
		expect(selectedPassageId(group, [])).toBe('a');
	});

	it('returns undefined if the group is empty', () => {
		expect(selectedPassageId({id: 0, passageIds: []}, ['a'])).toBeUndefined();
	});
});

describe('normalizePassageEditLayout', () => {
	it('puts every passage in one new group if there are no groups', () => {
		expect(normalizePassageEditLayout({passageIds: ['a', 'b', 'c']})).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a', 'b', 'c']}],
			passageIds: ['a', 'b', 'c']
		});
		expect(
			normalizePassageEditLayout({groups: [], passageIds: ['a', 'b']})
		).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a', 'b']}],
			passageIds: ['a', 'b']
		});
	});

	it('returns no groups and no active group if there are no passages', () => {
		expect(normalizePassageEditLayout({passageIds: []})).toEqual({
			activeGroupId: undefined,
			groups: [],
			passageIds: []
		});
	});

	it('adds passages that are not in a group to the end of the active group, in order', () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 1,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['c', 'd', 'a', 'b']
			})
		).toEqual({
			activeGroupId: 1,
			groups: [
				{id: 0, passageIds: ['a']},
				{id: 1, passageIds: ['b', 'c', 'd']}
			],
			passageIds: ['c', 'd', 'a', 'b']
		});
	});

	it('treats the group with the most recently used passage as active if no active group is set', () => {
		const groups = [
			{id: 0, passageIds: ['a']},
			{id: 1, passageIds: ['b']}
		];

		expect(
			normalizePassageEditLayout({groups, passageIds: ['b', 'a']}).activeGroupId
		).toBe(1);
		expect(
			normalizePassageEditLayout({groups, passageIds: ['a', 'b']}).activeGroupId
		).toBe(0);
	});

	it("treats the group with the most recently used passage as active if the active group doesn't exist", () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 99,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['b', 'a']
			}).activeGroupId
		).toBe(1);
	});

	it('adds passages that are not in a group to the group with the most recently used passage if no active group is set', () => {
		expect(
			normalizePassageEditLayout({
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']}
				],
				passageIds: ['c', 'b', 'a']
			})
		).toEqual({
			activeGroupId: 1,
			groups: [
				{id: 0, passageIds: ['a']},
				{id: 1, passageIds: ['b', 'c']}
			],
			passageIds: ['c', 'b', 'a']
		});
	});

	it('removes passages that are no longer being edited from their groups', () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a', 'b', 'c']},
					{id: 1, passageIds: ['d', 'e']}
				],
				passageIds: ['a', 'c', 'e']
			})
		).toEqual({
			activeGroupId: 0,
			groups: [
				{id: 0, passageIds: ['a', 'c']},
				{id: 1, passageIds: ['e']}
			],
			passageIds: ['a', 'c', 'e']
		});
	});

	it('removes groups that are left empty', () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 1, passageIds: ['b']},
					{id: 2, passageIds: []}
				],
				passageIds: ['a']
			})
		).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a']}],
			passageIds: ['a']
		});
	});

	it('chooses another active group if the active one is removed', () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 1,
				groups: [
					{id: 0, passageIds: ['a', 'b']},
					{id: 1, passageIds: ['c']}
				],
				passageIds: ['a', 'b']
			})
		).toEqual({
			activeGroupId: 0,
			groups: [{id: 0, passageIds: ['a', 'b']}],
			passageIds: ['a', 'b']
		});
	});

	it('keeps other properties of a group when it removes passages from it', () => {
		expect(
			normalizePassageEditLayout({
				groups: [{id: 0, origin: {left: 10, top: 20}, passageIds: ['a', 'b']}],
				passageIds: ['a']
			}).groups
		).toEqual([{id: 0, origin: {left: 10, top: 20}, passageIds: ['a']}]);
	});

	it('keeps a passage only in the first group it appears in', () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 0,
				groups: [
					{id: 0, passageIds: ['a', 'b']},
					{id: 1, passageIds: ['b', 'c']},
					{id: 2, passageIds: ['a']}
				],
				passageIds: ['a', 'b', 'c']
			})
		).toEqual({
			activeGroupId: 0,
			groups: [
				{id: 0, passageIds: ['a', 'b']},
				{id: 1, passageIds: ['c']}
			],
			passageIds: ['a', 'b', 'c']
		});
	});

	it('keeps a passage only once in a group', () => {
		expect(
			normalizePassageEditLayout({
				groups: [{id: 0, passageIds: ['a', 'b', 'a']}],
				passageIds: ['a', 'b']
			}).groups
		).toEqual([{id: 0, passageIds: ['a', 'b']}]);
	});

	it('keeps only the first group with a particular ID, and moves passages in the others to the active group', () => {
		expect(
			normalizePassageEditLayout({
				groups: [
					{id: 0, passageIds: ['a']},
					{id: 0, passageIds: ['b']},
					{id: 1, passageIds: ['c']}
				],
				passageIds: ['c', 'a', 'b']
			})
		).toEqual({
			activeGroupId: 1,
			groups: [
				{id: 0, passageIds: ['a']},
				{id: 1, passageIds: ['c', 'b']}
			],
			passageIds: ['c', 'a', 'b']
		});
	});

	it("never gives a new group the ID of a group it's just removed", () => {
		expect(
			normalizePassageEditLayout({
				activeGroupId: 3,
				groups: [
					{id: 1, passageIds: ['x']},
					{id: 3, passageIds: ['y']}
				],
				passageIds: ['a']
			})
		).toEqual({
			activeGroupId: 4,
			groups: [{id: 4, passageIds: ['a']}],
			passageIds: ['a']
		});
	});

	it('returns the same groups if nothing needed to change', () => {
		const groups = [
			{id: 0, passageIds: ['a', 'b']},
			{id: 5, origin: {left: 1, top: 2}, passageIds: ['c']}
		];
		const result = normalizePassageEditLayout({
			groups,
			activeGroupId: 5,
			passageIds: ['b', 'c', 'a']
		});

		expect(result.groups).toBe(groups);
		expect(result.activeGroupId).toBe(5);
		expect(result.passageIds).toEqual(['b', 'c', 'a']);
	});

	it("doesn't change groups that it leaves alone", () => {
		const groups = [
			{id: 0, passageIds: ['a', 'b']},
			{id: 1, passageIds: ['c', 'd']}
		];
		const result = normalizePassageEditLayout({
			groups,
			activeGroupId: 0,
			passageIds: ['a', 'b', 'c']
		});

		expect(result.groups).not.toBe(groups);
		expect(result.groups[0]).toBe(groups[0]);
		expect(result.groups[1]).toEqual({id: 1, passageIds: ['c']});
	});

	it("doesn't change what it's passed", () => {
		const layout = {
			activeGroupId: 9,
			groups: [
				{id: 0, passageIds: ['a', 'b']},
				{id: 1, passageIds: ['c']}
			],
			passageIds: ['d', 'a']
		};
		const copy = JSON.parse(JSON.stringify(layout));

		normalizePassageEditLayout(layout);
		expect(layout).toEqual(copy);
	});

	it('gives the same result when run on its own result', () => {
		const result = normalizePassageEditLayout({
			activeGroupId: 9,
			groups: [
				{id: 0, passageIds: ['a', 'b']},
				{id: 0, passageIds: ['x']},
				{id: 1, passageIds: ['b', 'c']}
			],
			passageIds: ['d', 'c', 'a', 'x']
		});
		const again = normalizePassageEditLayout(result);

		expect(again).toEqual(result);
		expect(again.groups).toBe(result.groups);
	});
});

describe('movePassageInLayout', () => {
	let layout: PassageEditLayout;

	beforeEach(() => {
		layout = {
			activeGroupId: 0,
			groups: [
				{id: 0, passageIds: ['a', 'b', 'c']},
				{id: 1, passageIds: ['d', 'e']}
			],
			passageIds: ['a', 'b', 'c', 'd', 'e']
		};
	});

	describe('when moving to another group', () => {
		it('puts the passage at the position asked for', () => {
			expect(
				movePassageInLayout(layout, 'b', {groupId: 1, index: 1}).groups
			).toEqual([
				{id: 0, passageIds: ['a', 'c']},
				{id: 1, passageIds: ['d', 'b', 'e']}
			]);
			expect(
				movePassageInLayout(layout, 'b', {groupId: 1, index: 0}).groups
			).toEqual([
				{id: 0, passageIds: ['a', 'c']},
				{id: 1, passageIds: ['b', 'd', 'e']}
			]);
		});

		it('puts the passage last if no position is asked for', () => {
			expect(movePassageInLayout(layout, 'b', {groupId: 1}).groups).toEqual([
				{id: 0, passageIds: ['a', 'c']},
				{id: 1, passageIds: ['d', 'e', 'b']}
			]);
		});

		it('limits the position to the tabs the group has', () => {
			expect(
				movePassageInLayout(layout, 'b', {groupId: 1, index: 99}).groups[1]
					.passageIds
			).toEqual(['d', 'e', 'b']);
			expect(
				movePassageInLayout(layout, 'b', {groupId: 1, index: -5}).groups[1]
					.passageIds
			).toEqual(['b', 'd', 'e']);
		});

		it('removes the group the passage came from if that leaves it empty', () => {
			layout.groups = [
				{id: 0, passageIds: ['a']},
				{id: 1, passageIds: ['d', 'e']}
			];
			layout.passageIds = ['a', 'd', 'e'];
			expect(movePassageInLayout(layout, 'a', {groupId: 1}).groups).toEqual([
				{id: 1, passageIds: ['d', 'e', 'a']}
			]);
		});

		it('makes the group the passage moved to the active one', () => {
			expect(movePassageInLayout(layout, 'b', {groupId: 1}).activeGroupId).toBe(
				1
			);
		});
	});

	describe('when moving within a group', () => {
		it("puts the passage at the position asked for, which doesn't count the passage itself", () => {
			expect(
				movePassageInLayout(layout, 'a', {groupId: 0, index: 2}).groups[0]
					.passageIds
			).toEqual(['b', 'c', 'a']);
			expect(
				movePassageInLayout(layout, 'a', {groupId: 0, index: 1}).groups[0]
					.passageIds
			).toEqual(['b', 'a', 'c']);
			expect(
				movePassageInLayout(layout, 'c', {groupId: 0, index: 0}).groups[0]
					.passageIds
			).toEqual(['c', 'a', 'b']);
		});

		it('leaves the order alone if the passage is put back where it was', () => {
			expect(
				movePassageInLayout(layout, 'b', {groupId: 0, index: 1}).groups
			).toEqual(layout.groups);
		});

		it('puts the passage last if no position is asked for', () => {
			expect(
				movePassageInLayout(layout, 'a', {groupId: 0}).groups[0].passageIds
			).toEqual(['b', 'c', 'a']);
		});

		it('keeps a group whose only passage is moved within it', () => {
			layout.groups = [{id: 0, passageIds: ['a']}];
			layout.passageIds = ['a'];
			expect(
				movePassageInLayout(layout, 'a', {groupId: 0, index: 0}).groups
			).toEqual([{id: 0, passageIds: ['a']}]);
		});
	});

	describe('when moving to a new group', () => {
		it('creates a group for the passage at the origin, after the others', () => {
			expect(
				movePassageInLayout(layout, 'b', {origin: {left: 30, top: 40}}).groups
			).toEqual([
				{id: 0, passageIds: ['a', 'c']},
				{id: 1, passageIds: ['d', 'e']},
				{id: 2, origin: {left: 30, top: 40}, passageIds: ['b']}
			]);
		});

		it('makes the new group the active one', () => {
			expect(
				movePassageInLayout(layout, 'b', {origin: {left: 30, top: 40}})
					.activeGroupId
			).toBe(2);
		});

		it('removes the group the passage came from if that leaves it empty, without reusing its ID', () => {
			layout.groups = [
				{id: 0, passageIds: ['a', 'b']},
				{id: 7, passageIds: ['c']}
			];
			layout.passageIds = ['a', 'b', 'c'];
			expect(
				movePassageInLayout(layout, 'c', {origin: {left: 0, top: 0}}).groups
			).toEqual([
				{id: 0, passageIds: ['a', 'b']},
				{id: 8, origin: {left: 0, top: 0}, passageIds: ['c']}
			]);
		});
	});

	it('makes the passage the most recently used one', () => {
		expect(movePassageInLayout(layout, 'c', {groupId: 1}).passageIds).toEqual([
			'c',
			'a',
			'b',
			'd',
			'e'
		]);
		expect(
			movePassageInLayout(layout, 'e', {origin: {left: 0, top: 0}}).passageIds
		).toEqual(['e', 'a', 'b', 'c', 'd']);
		expect(
			movePassageInLayout(layout, 'b', {groupId: 0, index: 0}).passageIds
		).toEqual(['b', 'a', 'c', 'd', 'e']);
	});

	it("leaves the layout alone if the passage isn't being edited", () => {
		expect(movePassageInLayout(layout, 'nonexistent', {groupId: 1})).toEqual(
			layout
		);
		expect(
			movePassageInLayout(layout, 'nonexistent', {origin: {left: 0, top: 0}})
		).toEqual(layout);
	});

	it("leaves the layout alone if the group to move to doesn't exist", () => {
		expect(movePassageInLayout(layout, 'a', {groupId: 99})).toEqual(layout);
	});

	it('makes the layout consistent before moving the passage', () => {
		expect(
			movePassageInLayout(
				{
					groups: [{id: 0, passageIds: ['a', 'gone']}],
					passageIds: ['a', 'b']
				},
				'b',
				{origin: {left: 1, top: 2}}
			)
		).toEqual({
			activeGroupId: 1,
			groups: [
				{id: 0, passageIds: ['a']},
				{id: 1, origin: {left: 1, top: 2}, passageIds: ['b']}
			],
			passageIds: ['b', 'a']
		});
	});

	it("doesn't change what it's passed", () => {
		const copy = JSON.parse(JSON.stringify(layout));

		movePassageInLayout(layout, 'a', {groupId: 1, index: 0});
		movePassageInLayout(layout, 'a', {origin: {left: 0, top: 0}});
		expect(layout).toEqual(copy);
	});
});
