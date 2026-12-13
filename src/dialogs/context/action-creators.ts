import {Thunk} from 'react-hook-thunk-reducer';
import {DialogsAction, DialogsState} from '../dialogs.types';
import {PassageEditStack} from '../passage-edit';
import {
	groupWithPassage,
	movePassageInLayout,
	normalizePassageEditLayout,
	PassageEditLayout,
	PassageEditMoveTarget
} from '../passage-edit/passage-edit-groups';

/**
 * How many passages can be open for editing at once, unless a caller says
 * otherwise. Opening more closes the ones least recently used.
 */
export const defaultPassageEditorLimit = 12;

function findPassageEditStack(state: DialogsState) {
	const index = state.findIndex(
		({component}) => component === PassageEditStack
	);

	if (index === -1) {
		return;
	}

	const props = state[index].props ?? {};

	return {
		index,
		props,
		layout: normalizePassageEditLayout({
			activeGroupId: props.activeGroupId,
			groups: props.groups,
			passageIds: props.passageIds ?? []
		})
	};
}

/**
 * Adds a passage editor dialog, either creating a new stack for it or adding it
 * to the top of an existing one. A passage that isn't already open becomes a
 * tab in the editor window the user last used.
 */
export function addPassageEditors(
	storyId: string,
	passageIds: string[],
	editorLimit = defaultPassageEditorLimit
): Thunk<DialogsState, DialogsAction> {
	return (dispatch, state) => {
		const stack = findPassageEditStack(state());

		// Put the passage IDs at the start, ensuring there are no duplicates.

		const updatedPassageIds = [
			...passageIds,
			...(stack?.layout.passageIds ?? []).filter(id => !passageIds.includes(id))
		];

		// Clamp the array length to the editor limit.

		if (updatedPassageIds.length > editorLimit) {
			updatedPassageIds.length = editorLimit;
		}

		const layout = normalizePassageEditLayout({
			activeGroupId: stack?.layout.activeGroupId,
			groups: stack?.layout.groups,
			passageIds: updatedPassageIds
		});

		// Whichever window the first passage ended up in is the one the user is
		// working in now.

		const props: PassageEditLayout = {
			...layout,
			activeGroupId:
				groupWithPassage(layout.groups, updatedPassageIds[0])?.id ??
				layout.activeGroupId
		};

		if (stack) {
			dispatch({
				type: 'setDialogProps',
				index: stack.index,
				props: {...stack.props, ...props}
			});
		} else {
			dispatch({
				type: 'addDialog',
				component: PassageEditStack,
				props: {storyId, ...props}
			});
		}
	};
}

export function removePassageEditors(
	passageIds: string[]
): Thunk<DialogsState, DialogsAction> {
	return (dispatch, state) => {
		const stack = findPassageEditStack(state());

		if (!stack) {
			console.warn(
				'Asked to remove a passage editor, but there is no editor stack'
			);
			return;
		}

		const updatedPassageIds = stack.layout.passageIds.filter(
			id => !passageIds.includes(id)
		);

		if (updatedPassageIds.length === 0) {
			// There are no passages left, so close the stack.
			dispatch({type: 'removeDialog', index: stack.index});
		} else {
			dispatch({
				type: 'setDialogProps',
				index: stack.index,
				props: {
					...stack.props,
					...normalizePassageEditLayout({
						...stack.layout,
						passageIds: updatedPassageIds
					})
				}
			});
		}
	};
}

/**
 * Moves the tab of a passage that's being edited: to another editor window,
 * to a different place among the tabs of its own, or to a new window.
 */
export function movePassageEditor(
	passageId: string,
	target: PassageEditMoveTarget
): Thunk<DialogsState, DialogsAction> {
	return (dispatch, state) => {
		const stack = findPassageEditStack(state());

		if (!stack) {
			console.warn(
				'Asked to move a passage editor, but there is no editor stack'
			);
			return;
		}

		dispatch({
			type: 'setDialogProps',
			index: stack.index,
			props: {
				...stack.props,
				...movePassageInLayout(stack.layout, passageId, target)
			}
		});
	};
}

/**
 * Records which editor window the user last used. That's where the next
 * passage that's opened will go.
 */
export function setActivePassageEditorGroup(
	groupId: number
): Thunk<DialogsState, DialogsAction> {
	return (dispatch, state) => {
		const stack = findPassageEditStack(state());

		if (
			!stack ||
			stack.layout.activeGroupId === groupId ||
			!stack.layout.groups.some(({id}) => id === groupId)
		) {
			return;
		}

		dispatch({
			type: 'setDialogProps',
			index: stack.index,
			props: {...stack.props, ...stack.layout, activeGroupId: groupId}
		});
	};
}
