import * as React from 'react';
import {
	cascadedWindowRect,
	WindowCard,
	WindowLayer
} from '../../components/container/window-card';
import {TagGrid} from '../../components/tag';
import {VisibleWhitespace} from '../../components/visible-whitespace';
import {usePrefsContext} from '../../store/prefs';
import {
	passageWithId,
	storyWithId,
	useStoriesContext
} from '../../store/stories';
import {
	addPassageEditors,
	FloatingDialogComponent,
	isFloatingDialog,
	removePassageEditors,
	useDialogsContext
} from '../context';
import {DialogComponentProps} from '../dialogs.types';
import {PassageEditContents} from './passage-edit-contents';
import './passage-edit-stack.css';

export interface PassageEditStackProps extends DialogComponentProps {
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

const InnerPassageEditStack: React.FC<PassageEditStackProps> = props => {
	const {onClose, passageIds, storyId} = props;
	const {dialogs, dispatch} = useDialogsContext();
	const {prefs} = usePrefsContext();
	const {stories} = useStoriesContext();
	const story = storyWithId(stories, storyId);

	// Each window is given a slot in a cascade when it first appears so that new
	// windows don't completely cover existing ones. A slot is freed when its
	// window closes. This is a ref because it only matters when a window is
	// created--it doesn't need to cause a render.

	const cascadeSlots = React.useRef<Record<string, number>>({});

	for (const passageId of Object.keys(cascadeSlots.current)) {
		if (!passageIds.includes(passageId)) {
			delete cascadeSlots.current[passageId];
		}
	}

	// Going backwards through the IDs means that if several windows open at
	// once, the first passage ends up at the front of the cascade.

	for (const passageId of [...passageIds].reverse()) {
		if (cascadeSlots.current[passageId] === undefined) {
			const used = Object.values(cascadeSlots.current);
			let slot = 0;

			while (used.includes(slot)) {
				slot++;
			}

			cascadeSlots.current[passageId] = slot;
		}
	}

	// If dialogs are docked at the side of the page, new windows should appear
	// beside them instead of covering them.

	const hasDockedDialogs = dialogs.some(dialog => !isFloatingDialog(dialog));
	const rightInset = hasDockedDialogs ? prefs.dialogWidth + dockedDialogGap : 0;

	// Windows are rendered in an order that doesn't change as they're raised,
	// because moving them around in the DOM would cause the text field the user
	// is working in to lose focus. They're layered using z-index instead.

	const sortedPassageIds = React.useMemo(
		() => [...passageIds].sort(),
		[passageIds]
	);

	function handleClose(
		passageId: string,
		event?: React.KeyboardEvent | React.MouseEvent
	) {
		if (event?.shiftKey) {
			onClose(event);
		} else {
			dispatch(removePassageEditors([passageId]));
		}
	}

	function handleRaise(passageId: string) {
		// Move the passage to the start of the list, so we know it's the one the
		// user is working with.

		if (passageIds[0] !== passageId) {
			dispatch(addPassageEditors(storyId, [passageId]));
		}
	}

	return (
		<WindowLayer className="passage-edit-stack">
			{sortedPassageIds.map(passageId => {
				const passage = passageWithId(stories, storyId, passageId);

				return (
					<WindowCard
						active={passageIds[0] === passageId}
						className="passage-edit-window"
						defaultRect={bounds =>
							cascadedWindowRect(
								bounds,
								cascadeSlots.current[passageId] ?? 0,
								prefs.dialogWidth,
								rightInset
							)
						}
						headerDisplayLabel={
							<>
								<TagGrid tags={passage.tags} tagColors={story.tagColors} />
								<VisibleWhitespace value={passage.name} />
							</>
						}
						headerLabel={passage.name}
						key={passageId}
						onClose={event => handleClose(passageId, event)}
						onRaise={() => handleRaise(passageId)}
					>
						<PassageEditContents passageId={passageId} storyId={storyId} />
					</WindowCard>
				);
			})}
		</WindowLayer>
	);
};

/**
 * Shows editors for passages in a story, each in its own window that can be
 * moved around so that several passages can be worked on side by side.
 *
 * Although this is managed as a single dialog, it renders a window per passage.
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
