import {IconX} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {TagGrid} from '../../components/tag';
import {VisibleWhitespace} from '../../components/visible-whitespace';
import {Passage, TagColors} from '../../store/stories';
import {tabAttribute, tabStripAttribute} from './tab-drop-target';
import './passage-tabs.css';

export interface PassageTabsProps {
	/**
	 * ID of the passage whose tab is being dragged, if one is and it's in this
	 * group.
	 */
	draggedId?: string;
	/**
	 * If a tab is being dragged over these tabs, the position it would be
	 * dropped at. This doesn't count the tab being dragged if it's one of these.
	 */
	dropIndex?: number;
	groupId: number;
	onClose: (passage: Passage) => void;
	onSelect: (passage: Passage) => void;
	/**
	 * Called when the pointer is pressed on a tab, which might be the start of
	 * dragging it.
	 */
	onTabPointerDown: (event: React.PointerEvent, passage: Passage) => void;
	/**
	 * Passages to show tabs for, in order.
	 */
	passages: Passage[];
	selectedId: string;
	tagColors: TagColors;
}

/**
 * ID of the element that shows the editor for a passage's tab.
 */
export function passageTabPanelId(passageId: string) {
	return `passage-edit-panel-${passageId}`;
}

/**
 * ID of the tab for a passage.
 */
export function passageTabId(passageId: string) {
	return `passage-edit-tab-${passageId}`;
}

/**
 * Tabs for the passages being edited in a window, shown in its title bar.
 */
export const PassageTabs: React.FC<PassageTabsProps> = props => {
	const {
		draggedId,
		dropIndex,
		groupId,
		onClose,
		onSelect,
		onTabPointerDown,
		passages,
		selectedId,
		tagColors
	} = props;
	const container = React.useRef<HTMLDivElement>(null);
	const {t} = useTranslation();
	const single = passages.length === 1;

	// The drop position doesn't count the tab being dragged, so work out which
	// of the tabs that are staying put it falls before.

	const others = passages.filter(({id}) => id !== draggedId);
	const dropBeforeId =
		dropIndex === undefined ? undefined : others[dropIndex]?.id;
	const dropAfterId =
		dropIndex !== undefined && dropIndex >= others.length
			? others[others.length - 1]?.id
			: undefined;

	function handleKeyDown(event: React.KeyboardEvent, index: number) {
		const offset =
			event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;

		if (offset === 0) {
			return;
		}

		const next = passages[(index + offset + passages.length) % passages.length];

		event.preventDefault();
		onSelect(next);
		container.current
			?.querySelector<HTMLElement>(`#${CSS.escape(passageTabId(next.id))}`)
			?.focus();
	}

	return (
		<div
			aria-label={t('dialogs.passageEdit.tabs')}
			className="passage-tabs"
			ref={container}
			role="tablist"
			{...{[tabStripAttribute]: groupId}}
		>
			{passages.map((passage, index) => {
				const selected = passage.id === selectedId;

				return (
					<div
						className={classNames('passage-tab', {
							selected,
							dragging: passage.id === draggedId,
							'drop-after': passage.id === dropAfterId,
							'drop-before': passage.id === dropBeforeId
						})}
						// When there's only one tab, dragging it moves the whole window,
						// which the window takes care of.
						data-window-drag={single ? undefined : 'none'}
						key={passage.id}
						onAuxClick={event => {
							// Middle-clicking a tab closes it.

							if (event.button === 1) {
								onClose(passage);
							}
						}}
						onPointerDown={event => onTabPointerDown(event, passage)}
						role="presentation"
						{...{[tabAttribute]: passage.id}}
					>
						<div
							aria-controls={passageTabPanelId(passage.id)}
							aria-selected={selected}
							className="passage-tab-label"
							id={passageTabId(passage.id)}
							onClick={() => onSelect(passage)}
							onKeyDown={event => handleKeyDown(event, index)}
							// Clicking a tab shouldn't move the keyboard focus to it: the
							// user wants to type in the passage, and the focus goes to
							// its text once it's shown.
							onMouseDown={event => event.preventDefault()}
							role="tab"
							tabIndex={selected ? 0 : -1}
						>
							<TagGrid tags={passage.tags} tagColors={tagColors} />
							<VisibleWhitespace value={passage.name} />
						</div>
						{!single && (
							// A list of tabs can only contain tabs as far as assistive
							// technology goes, so this is hidden from it. The Escape key
							// closes the tab that's selected.
							<button
								aria-hidden
								aria-label={t('dialogs.passageEdit.closeTab', {
									passageName: passage.name
								})}
								className="passage-tab-close"
								onClick={() => onClose(passage)}
								tabIndex={-1}
								title={t('common.close')}
							>
								<IconX />
							</button>
						)}
					</div>
				);
			})}
		</div>
	);
};
