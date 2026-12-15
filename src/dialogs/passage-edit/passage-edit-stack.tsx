import {IconGripVertical} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {
	cascadedWindowRect,
	clampWindowRect,
	WindowBounds,
	WindowCard,
	WindowLayer,
	WindowRect
} from '../../components/container/window-card';
import {VisibleWhitespace} from '../../components/visible-whitespace';
import {usePrefsContext} from '../../store/prefs';
import {
	Passage,
	passageWithId,
	storyWithId,
	useStoriesContext
} from '../../store/stories';
import {
	addPassageEditors,
	FloatingDialogComponent,
	isFloatingDialog,
	movePassageEditor,
	removePassageEditors,
	setActivePassageEditorGroup,
	useDialogsContext
} from '../context';
import {DialogComponentProps} from '../dialogs.types';
import {PassageEditContents} from './passage-edit-contents';
import {
	normalizePassageEditLayout,
	PassageEditGroup,
	passageEditWindowStateId,
	selectedPassageId
} from './passage-edit-groups';
import {passageTabId, passageTabPanelId, PassageTabs} from './passage-tabs';
import {TabDrag, useTabDrag} from './use-tab-drag';
import './passage-edit-stack.css';

export interface PassageEditStackProps extends DialogComponentProps {
	/**
	 * ID of the group of passages whose window the user last used. Passages
	 * that are opened become tabs there.
	 */
	activeGroupId?: number;
	/**
	 * How the passages are grouped into windows. Each group is a window, and
	 * each passage in it is a tab. Passages that aren't in a group are put in
	 * the active one.
	 */
	groups?: PassageEditGroup[];
	/**
	 * IDs of passages being edited. The first is the one most recently opened or
	 * used, and so on.
	 */
	passageIds: string[];
	storyId: string;
}

// Space between a new window and dialogs docked at the side of the page. This
// corresponds to --grid-size in CSS.

const dockedDialogGap = 10;

// When a tab is dragged out into a window of its own, where the pointer ends
// up in the new window's title bar.

const detachGrip = {left: 60, top: 20};

const InnerPassageEditStack: React.FC<PassageEditStackProps> = props => {
	const {activeGroupId, groups, onClose, passageIds, storyId} = props;
	const {dialogs, dispatch} = useDialogsContext();
	const {prefs} = usePrefsContext();
	const {stories} = useStoriesContext();
	const {t} = useTranslation();
	const story = storyWithId(stories, storyId);
	const layer = React.useRef<HTMLDivElement>(null);
	const layout = React.useMemo(
		() => normalizePassageEditLayout({activeGroupId, groups, passageIds}),
		[activeGroupId, groups, passageIds]
	);

	function handleTabDrop({passageId, single, target, x, y}: TabDrag) {
		if (target) {
			dispatch(movePassageEditor(passageId, target));
		} else if (!single) {
			// The tab was dropped somewhere other than a window's tabs, so it gets
			// a window of its own, there. A tab that's alone in its window
			// already has one, and that window has been following the pointer.

			const layerRect = layer.current?.getBoundingClientRect();

			dispatch(
				movePassageEditor(passageId, {
					origin: {
						left: x - (layerRect?.left ?? 0) - detachGrip.left,
						top: y - (layerRect?.top ?? 0) - detachGrip.top
					}
				})
			);
		}
	}

	const {drag, startTabDrag} = useTabDrag(handleTabDrop);

	// Each window is given a slot in a cascade when it first appears so that new
	// windows don't completely cover existing ones. A slot is freed when its
	// window closes. This is a ref because it only matters when a window is
	// created--it doesn't need to cause a render.

	const cascadeSlots = React.useRef<Record<number, number>>({});

	for (const groupId of Object.keys(cascadeSlots.current)) {
		if (!layout.groups.some(({id}) => `${id}` === groupId)) {
			delete cascadeSlots.current[groupId as unknown as number];
		}
	}

	for (const {id} of layout.groups) {
		if (cascadeSlots.current[id] === undefined) {
			const used = Object.values(cascadeSlots.current);
			let slot = 0;

			while (used.includes(slot)) {
				slot++;
			}

			cascadeSlots.current[id] = slot;
		}
	}

	// If dialogs are docked at the side of the page, new windows should appear
	// beside them instead of covering them.

	const hasDockedDialogs = dialogs.some(dialog => !isFloatingDialog(dialog));
	const rightInset = hasDockedDialogs ? prefs.dialogWidth + dockedDialogGap : 0;

	// Windows, and the editors inside them, are rendered in an order that
	// doesn't change as they're used or as tabs are rearranged, because moving
	// them around in the DOM would cause the text field the user is working in
	// to lose focus. Windows are layered using z-index instead.

	const sortedGroups = React.useMemo(
		() => [...layout.groups].sort((a, b) => a.id - b.id),
		[layout.groups]
	);

	function defaultRect(
		group: PassageEditGroup,
		bounds: WindowBounds
	): WindowRect {
		if (group.origin) {
			// The window was created by dragging a tab out of another one. Put it
			// where the tab was dropped, but keep all of it on screen: a window
			// that's dropped near an edge would otherwise open mostly out of
			// view.

			const width = Math.min(prefs.dialogWidth, bounds.width);
			const height = Math.min(
				Math.max(Math.round(bounds.height * 0.6), 400),
				bounds.height
			);

			return clampWindowRect(
				{
					height,
					width,
					left: Math.min(
						Math.max(group.origin.left, 0),
						Math.max(bounds.width - width, 0)
					),
					top: Math.min(
						Math.max(group.origin.top, 0),
						Math.max(bounds.height - height, 0)
					)
				},
				bounds
			);
		}

		return cascadedWindowRect(
			bounds,
			cascadeSlots.current[group.id] ?? 0,
			prefs.dialogWidth,
			rightInset
		);
	}

	function handleClose(
		group: PassageEditGroup,
		selectedId: string,
		event?: React.KeyboardEvent | React.MouseEvent
	) {
		if (event?.shiftKey) {
			onClose(event);
		} else if (event?.type === 'keydown') {
			// The Escape key only closes the tab the user is looking at.

			dispatch(removePassageEditors([selectedId]));
		} else {
			dispatch(removePassageEditors(group.passageIds));
		}
	}

	function handleUse(passageId: string) {
		// Move the passage to the start of the list, so we know it's the one the
		// user is working with.

		if (layout.passageIds[0] !== passageId) {
			dispatch(addPassageEditors(storyId, [passageId]));
		}
	}

	const draggedPassage =
		drag && !drag.single
			? story.passages.find(({id}) => id === drag.passageId)
			: undefined;

	return (
		<WindowLayer className="passage-edit-stack" ref={layer}>
			{sortedGroups.map(group => {
				const selectedId = selectedPassageId(group, layout.passageIds)!;
				const selected = passageWithId(stories, storyId, selectedId);
				const tabs = group.passageIds.map(id =>
					passageWithId(stories, storyId, id)
				);

				return (
					<WindowCard
						active={group.id === layout.activeGroupId}
						className="passage-edit-window"
						defaultRect={bounds => defaultRect(group, bounds)}
						stateId={passageEditWindowStateId(group.id)}
						headerDisplayLabel={
							<>
								{/*
								Tabs can fill the title bar, and dragging one of several
								moves the tab instead of the window. This is somewhere that
								always moves the window.
								*/}
								<span
									aria-hidden
									className="passage-edit-window-grip"
									title={t('dialogs.passageEdit.moveWindow')}
								>
									<IconGripVertical />
								</span>
								<PassageTabs
									draggedId={
										drag?.groupId === group.id ? drag.passageId : undefined
									}
									dropIndex={
										drag?.target?.groupId === group.id
											? drag.target.index
											: undefined
									}
									groupId={group.id}
									onClose={(passage: Passage) =>
										dispatch(removePassageEditors([passage.id]))
									}
									onSelect={(passage: Passage) => handleUse(passage.id)}
									onTabPointerDown={(event, passage) =>
										startTabDrag(
											event,
											passage.id,
											group.id,
											group.passageIds.length === 1
										)
									}
									passages={tabs}
									selectedId={selectedId}
									tagColors={story.tagColors}
								/>
							</>
						}
						headerLabel={selected.name}
						key={group.id}
						onClose={event => handleClose(group, selectedId, event)}
						onRaise={() => dispatch(setActivePassageEditorGroup(group.id))}
					>
						{[...group.passageIds].sort().map(passageId => (
							<div
								aria-labelledby={passageTabId(passageId)}
								className="passage-edit-panel"
								hidden={passageId !== selectedId}
								id={passageTabPanelId(passageId)}
								key={passageId}
								// Only working in an editor makes its passage the one being
								// worked on. Just moving its window around doesn't, so that
								// anything that follows the passage being edited, like a
								// story preview, doesn't change as a result.
								onFocusCapture={() => handleUse(passageId)}
								role="tabpanel"
							>
								<PassageEditContents
									passageId={passageId}
									storyId={storyId}
									visible={passageId === selectedId}
								/>
							</div>
						))}
					</WindowCard>
				);
			})}
			{draggedPassage && drag && (
				<div
					aria-hidden
					className="passage-tab-ghost"
					style={{left: drag.x, top: drag.y}}
				>
					<VisibleWhitespace value={draggedPassage.name} />
				</div>
			)}
		</WindowLayer>
	);
};

/**
 * Shows editors for passages in a story. Passages are edited in windows that
 * can be moved around so that several can be worked on side by side, and
 * each window can hold several passages as tabs.
 *
 * Although this is managed as a single dialog, it renders a window per group
 * of passages.
 */
export const PassageEditStack: React.FC<PassageEditStackProps> &
	FloatingDialogComponent = props => {
	const {passageIds, storyId} = props;
	const {stories} = useStoriesContext();

	const existingPassageIds = passageIds.filter(passageId => {
		try {
			passageWithId(stories, storyId, passageId);
		} catch {
			return false;
		}

		return true;
	});

	// If there aren't any passages to display, render nothing and call onClose.

	if (existingPassageIds.length === 0) {
		props.onClose();
		return null;
	}

	// If passages differ from what we were asked to display, change our props.

	if (existingPassageIds.length !== passageIds.length) {
		props.onChangeProps({...props, passageIds: existingPassageIds});
		return null;
	}

	// We're good to display dialogs normally.

	return <InnerPassageEditStack {...props} />;
};

PassageEditStack.floating = true;
