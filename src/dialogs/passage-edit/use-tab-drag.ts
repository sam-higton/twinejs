import * as React from 'react';
import {findTabDropTarget, TabDropTarget} from './tab-drop-target';

/**
 * A tab being dragged.
 */
export interface TabDrag {
	/**
	 * ID of the group the tab is being dragged from.
	 */
	groupId: number;
	passageId: string;
	/**
	 * Is the tab the only one in its window? If so, the window moves with it.
	 */
	single: boolean;
	/**
	 * Where the tab would go if it were dropped now, if it's over the tabs of
	 * an editor window.
	 */
	target?: TabDropTarget;
	/**
	 * Where the pointer is, in the viewport.
	 */
	x: number;
	y: number;
}

// How far the pointer has to move before a press on a tab counts as a drag.

const dragThreshold = 4;

/**
 * Manages dragging tabs between editor windows. This only tracks the drag;
 * what's done when a tab is dropped is up to the caller.
 */
export function useTabDrag(onDrop: (drag: TabDrag) => void) {
	const [drag, setDrag] = React.useState<TabDrag>();
	const endDrag = React.useRef<() => void>();
	const latestOnDrop = React.useRef(onDrop);

	latestOnDrop.current = onDrop;

	// If we're removed mid-drag, stop listening for it.

	React.useEffect(() => () => endDrag.current?.(), []);

	const startTabDrag = React.useCallback(
		(
			event: React.PointerEvent,
			passageId: string,
			groupId: number,
			single: boolean
		) => {
			// Only the primary button drags, and a button inside the tab, like the
			// one that closes it, should behave as usual.

			if (
				(event.pointerType === 'mouse' && event.button !== 0) ||
				(event.target as HTMLElement).closest?.('button')
			) {
				return;
			}

			endDrag.current?.();

			const start = {x: event.clientX, y: event.clientY};
			let current: TabDrag | undefined;

			// See the explanation in <WindowCard> of why embedded frames need to
			// ignore the pointer while it's down. When the tab is the only one in
			// its window, the window is being dragged too and does this for us.

			if (!single) {
				document.body.classList.add('dragging-tab');
			}

			function finish() {
				window.removeEventListener('pointermove', handleMove);
				window.removeEventListener('pointerup', handleUp);
				window.removeEventListener('pointercancel', finish);
				window.removeEventListener('keydown', handleKeyDown);
				document.body.classList.remove('dragging-tab');
				endDrag.current = undefined;
				current = undefined;
				setDrag(undefined);
			}

			function handleMove(moveEvent: PointerEvent) {
				// If no button is down, we somehow missed the release.

				if (moveEvent.pointerType === 'mouse' && moveEvent.buttons === 0) {
					finish();
					return;
				}

				if (
					!current &&
					Math.abs(moveEvent.clientX - start.x) < dragThreshold &&
					Math.abs(moveEvent.clientY - start.y) < dragThreshold
				) {
					return;
				}

				current = {
					groupId,
					passageId,
					single,
					target: findTabDropTarget(
						moveEvent.clientX,
						moveEvent.clientY,
						passageId,
						single ? groupId : undefined
					),
					x: moveEvent.clientX,
					y: moveEvent.clientY
				};
				setDrag(current);
			}

			function handleUp() {
				const dropped = current;

				finish();

				if (dropped) {
					latestOnDrop.current(dropped);
				}
			}

			function handleKeyDown(keyEvent: KeyboardEvent) {
				if (keyEvent.key === 'Escape') {
					finish();
				}
			}

			window.addEventListener('pointermove', handleMove);
			window.addEventListener('pointerup', handleUp);
			window.addEventListener('pointercancel', finish);
			window.addEventListener('keydown', handleKeyDown);
			endDrag.current = finish;
		},
		[]
	);

	return {drag, startTabDrag};
}
