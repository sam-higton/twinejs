/**
 * A place among the tabs of an editor window where a tab could be dropped.
 */
export interface TabDropTarget {
	groupId: number;
	/**
	 * Position among the group's tabs, not counting the tab being dragged.
	 */
	index: number;
}

/**
 * Attribute that marks an element as a strip of tabs. Its value is the ID of
 * the group the tabs belong to.
 */
export const tabStripAttribute = 'data-passage-tabs';

/**
 * Attribute that marks an element as a tab. Its value is the ID of the passage
 * the tab is for.
 */
export const tabAttribute = 'data-passage-tab';

/**
 * Finds where a tab would go if it were dropped at a point in the viewport,
 * if that's over the tabs of an editor window.
 *
 * @param ignoreGroupId - ID of a group whose window should be looked through.
 * This is for when the window itself is being dragged along with the tab, and
 * so is always under the pointer.
 */
export function findTabDropTarget(
	clientX: number,
	clientY: number,
	passageId: string,
	ignoreGroupId?: number
): TabDropTarget | undefined {
	// The first element we find is the one in front. If it isn't a strip of
	// tabs, then whatever strip might be at this point is covered up, and
	// isn't what the user is aiming at.

	for (const element of document.elementsFromPoint?.(clientX, clientY) ?? []) {
		if (ignoreGroupId !== undefined) {
			const ownStrip = element
				.closest('.window-card')
				?.querySelector(`[${tabStripAttribute}]`);

			if (ownStrip?.getAttribute(tabStripAttribute) === `${ignoreGroupId}`) {
				continue;
			}
		}

		const strip = element.closest(`[${tabStripAttribute}]`);

		if (!strip) {
			return;
		}

		const groupId = parseInt(strip.getAttribute(tabStripAttribute) ?? '');

		if (isNaN(groupId)) {
			return;
		}

		// The tab goes after every other tab whose middle is to the left of the
		// point.

		let index = 0;

		for (const tab of Array.from(strip.querySelectorAll(`[${tabAttribute}]`))) {
			if (tab.getAttribute(tabAttribute) === passageId) {
				continue;
			}

			const rect = tab.getBoundingClientRect();

			if (rect.left + rect.width / 2 < clientX) {
				index++;
			}
		}

		return {groupId, index};
	}
}
