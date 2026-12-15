/**
 * A set of passages being edited as tabs in one window.
 */
export interface PassageEditGroup {
	/**
	 * Identifies the group for as long as it exists.
	 */
	id: number;
	/**
	 * Where the title bar of the group's window should first appear, in the
	 * coordinates of the layer that contains it. This is set when a group is
	 * created by dragging a tab out of another window; otherwise, the window is
	 * placed automatically.
	 */
	origin?: {left: number; top: number};
	/**
	 * IDs of the passages in the group, in the order their tabs are shown.
	 */
	passageIds: string[];
}

/**
 * How open passage editors are arranged.
 */
export interface PassageEditLayout {
	/**
	 * ID of the group whose window the user last used. This is where a passage
	 * goes when it's opened.
	 */
	activeGroupId?: number;
	groups: PassageEditGroup[];
	/**
	 * IDs of every passage being edited, most recently used first. The first is
	 * the passage the user is working on.
	 */
	passageIds: string[];
}

/**
 * Where a tab can be moved to: either a position among the tabs of an existing
 * group, or a new group whose window appears at a point.
 */
export type PassageEditMoveTarget =
	| {
			groupId: number;
			/**
			 * Position among the group's tabs, not counting the tab being moved if
			 * it's already there. If omitted, the tab goes last.
			 */
			index?: number;
	  }
	| {origin: {left: number; top: number}};

/**
 * What the ID of every passage editor window starts with, where window
 * positions are remembered.
 */
export const passageEditWindowStatePrefix = 'passage-editors-';

/**
 * Returns the ID that a group's window is remembered by.
 */
export function passageEditWindowStateId(groupId: number) {
	return `${passageEditWindowStatePrefix}${groupId}`;
}

function nextGroupId(groups: PassageEditGroup[]) {
	return groups.reduce((result, {id}) => Math.max(result, id), -1) + 1;
}

/**
 * Returns the group that contains a passage, if any.
 */
export function groupWithPassage(
	groups: PassageEditGroup[],
	passageId: string
) {
	return groups.find(group => group.passageIds.includes(passageId));
}

/**
 * Returns the ID of the passage whose tab is selected in a group: whichever of
 * its passages was used most recently.
 */
export function selectedPassageId(
	group: PassageEditGroup,
	passageIds: string[]
): string | undefined {
	return (
		passageIds.find(id => group.passageIds.includes(id)) ?? group.passageIds[0]
	);
}

/**
 * Makes a layout consistent with the passages that are being edited:
 *
 * - Passages that aren't being edited any more are removed from their groups,
 *   and groups left empty are removed.
 * - Passages that aren't in a group yet become tabs in the active group. If
 *   there isn't one, they get a new group.
 * - The active group is always one that exists.
 *
 * A layout that's already consistent is returned with the same groups.
 */
export function normalizePassageEditLayout(
	layout: Partial<PassageEditLayout> & Pick<PassageEditLayout, 'passageIds'>
): PassageEditLayout {
	const {passageIds} = layout;
	const incoming = layout.groups ?? [];
	const seen = new Set<string>();
	const seenGroups = new Set<number>();
	let changed = false;
	let groups = incoming.reduce<PassageEditGroup[]>((result, group) => {
		if (seenGroups.has(group.id)) {
			// Two groups can't share an ID. The passages in this one will be put
			// in the active group below.

			changed = true;
			return result;
		}

		const kept = group.passageIds.filter(id => {
			if (!passageIds.includes(id) || seen.has(id)) {
				return false;
			}

			seen.add(id);
			return true;
		});

		if (kept.length === 0) {
			changed = true;
			return result;
		}

		seenGroups.add(group.id);

		if (kept.length !== group.passageIds.length) {
			changed = true;
			return [...result, {...group, passageIds: kept}];
		}

		return [...result, group];
	}, []);

	let activeGroupId = groups.some(({id}) => id === layout.activeGroupId)
		? layout.activeGroupId
		: undefined;
	const ungrouped = passageIds.filter(id => !seen.has(id));

	// If we don't know which group is active, it's the one with the most
	// recently used passage.

	if (activeGroupId === undefined) {
		const mostRecent = passageIds.find(id => seen.has(id));

		if (mostRecent !== undefined) {
			activeGroupId = groupWithPassage(groups, mostRecent)?.id;
		}
	}

	if (ungrouped.length > 0) {
		changed = true;

		if (activeGroupId === undefined) {
			// Use an ID that's never been used, even by a group we just removed, so
			// that a new window isn't mistaken for an old one.

			activeGroupId = nextGroupId(incoming);
			groups = [...groups, {id: activeGroupId, passageIds: ungrouped}];
		} else {
			groups = groups.map(group =>
				group.id === activeGroupId
					? {...group, passageIds: [...group.passageIds, ...ungrouped]}
					: group
			);
		}
	}

	return {
		activeGroupId,
		passageIds,
		groups: changed || !layout.groups ? groups : layout.groups
	};
}

/**
 * Moves a passage's tab to another group, to a different place in its own
 * group, or to a new group of its own. The passage becomes the one being
 * worked on.
 */
export function movePassageInLayout(
	layout: PassageEditLayout,
	passageId: string,
	target: PassageEditMoveTarget
): PassageEditLayout {
	const normalized = normalizePassageEditLayout(layout);

	if (!normalized.passageIds.includes(passageId)) {
		return normalized;
	}

	const passageIds = [
		passageId,
		...normalized.passageIds.filter(id => id !== passageId)
	];
	const without = normalized.groups.map(group =>
		group.passageIds.includes(passageId)
			? {...group, passageIds: group.passageIds.filter(id => id !== passageId)}
			: group
	);

	if ('origin' in target) {
		const id = nextGroupId(normalized.groups);

		return {
			passageIds,
			activeGroupId: id,
			groups: [
				...without.filter(group => group.passageIds.length > 0),
				{id, origin: target.origin, passageIds: [passageId]}
			]
		};
	}

	if (!without.some(group => group.id === target.groupId)) {
		// We've been asked to move the tab to a group that doesn't exist. Leave
		// things alone.

		return normalized;
	}

	return {
		passageIds,
		activeGroupId: target.groupId,
		groups: without
			.map(group => {
				if (group.id !== target.groupId) {
					return group;
				}

				const index = Math.max(
					0,
					Math.min(
						target.index ?? group.passageIds.length,
						group.passageIds.length
					)
				);

				return {
					...group,
					passageIds: [
						...group.passageIds.slice(0, index),
						passageId,
						...group.passageIds.slice(index)
					]
				};
			})
			.filter(group => group.passageIds.length > 0)
	};
}
