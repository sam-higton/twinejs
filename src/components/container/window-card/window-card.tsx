import {
	IconLayoutSidebar,
	IconLayoutSidebarRight,
	IconMaximize,
	IconMinimize,
	IconX
} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {useTranslation} from 'react-i18next';
import useErrorBoundary from 'use-error-boundary';
import {IconButton} from '../../control/icon-button';
import {ErrorMessage} from '../../error';
import {Card} from '../card';
import {useWindowStacking} from './use-window-stacking';
import {
	clampWindowRect,
	fitWindowRect,
	moveWindowRect,
	resizeWindowRect,
	WindowBounds,
	WindowMode,
	WindowRect,
	WindowResizeEdge
} from './window-geometry';
import {WindowStateContext} from './window-state';
import '../dialog-card/dialog-card.css';
import './window-card.css';

export interface WindowCardProps {
	/**
	 * When this becomes true, the window is brought in front of others. Use
	 * this when something outside the window (like re-opening it) should raise
	 * it.
	 */
	active?: boolean;
	className?: string;
	/**
	 * How the window is laid out when it first appears.
	 */
	defaultMode?: WindowMode;
	/**
	 * Position and size the window has when it's floating, until the user moves
	 * or resizes it. This is only called once, when the window first appears.
	 */
	defaultRect: (bounds: WindowBounds) => WindowRect;
	/**
	 * Extra controls to show in the title bar, before the standard ones.
	 */
	headerControls?: React.ReactNode;
	headerDisplayLabel?: React.ReactNode;
	headerLabel: string;
	onClose: (event?: React.KeyboardEvent | React.MouseEvent) => void;
	/**
	 * Called when the user interacts with the window in a way that brings it in
	 * front of others.
	 */
	onRaise?: () => void;
	/**
	 * Identifies the window to a `WindowStateContext`, if there is one, so that
	 * it appears where it was the last time a window with this ID was used.
	 */
	stateId?: string;
}

const resizeEdges: WindowResizeEdge[] = ['e', 's', 'se', 'sw', 'w'];

// How far the pointer has to move before a press on the title bar counts as a
// drag. This keeps clicks and double-clicks from moving or unsnapping windows.

const dragThreshold = 3;

// Controls that can appear in a title bar. Using one of these should never be
// treated as an attempt to move or maximize the window. Anything else in a
// title bar that handles the pointer itself, like a tab that can be dragged
// out of the window, can opt out with a `data-window-drag="none"` attribute.

const titleBarControls = 'a, button, input, select, [data-window-drag="none"]';

// How long the animation between window modes lasts. This must match the
// transition in CSS.

const modeAnimationDuration = 150;

/**
 * A window that floats above the page. It can be dragged by its title bar,
 * resized by its edges, snapped to the left or right half of the available
 * space, or maximized to fill it.
 *
 * The space available is the window's offset parent, e.g. a `<WindowLayer>`.
 */
export const WindowCard: React.FC<WindowCardProps> = props => {
	const {
		active,
		children,
		className,
		defaultMode = 'floating',
		defaultRect,
		headerControls,
		headerDisplayLabel,
		headerLabel,
		onClose,
		onRaise,
		stateId
	} = props;
	const container = React.useRef<HTMLDivElement>(null);
	const stateStore = React.useContext(WindowStateContext);

	// Where the window was last time, if that's been remembered. This only
	// matters when the window first appears.

	const [savedState] = React.useState(() =>
		stateId === undefined ? undefined : stateStore?.get(stateId)
	);
	const [mode, setMode] = React.useState<WindowMode>(
		savedState?.mode ?? defaultMode
	);
	const [rect, setRect] = React.useState<WindowRect>();
	const [dragging, setDragging] = React.useState(false);

	// While the window is being moved, this is where it was when the move
	// started. See where this is used when rendering for why.

	const [moveOrigin, setMoveOrigin] =
		React.useState<Pick<WindowRect, 'left' | 'top'>>();

	// Changes of mode are animated, but only those. In particular, a window must
	// never animate towards where it's being dragged or resized to.

	const [animating, setAnimating] = React.useState(false);
	const {raise, zIndex} = useWindowStacking(savedState?.zIndex);
	const {didCatch, ErrorBoundary, error} = useErrorBoundary();
	const {t} = useTranslation();

	// Cleanup function for a drag in progress, if there is one.

	const endDrag = React.useRef<() => void>();

	const getLayer = React.useCallback(
		() =>
			(container.current?.offsetParent ??
				container.current?.parentElement ??
				null) as HTMLElement | null,
		[]
	);

	const getBounds = React.useCallback((): WindowBounds => {
		const layer = getLayer();

		// The fallbacks are for when layout isn't available, e.g. the layer is
		// hidden.

		return {
			height: layer?.clientHeight || window.innerHeight,
			width: layer?.clientWidth || window.innerWidth
		};
	}, [getLayer]);

	// Place the window once we're in the DOM and can measure the space we have.
	// This is a layout effect so the window never paints unplaced.

	React.useLayoutEffect(() => {
		const bounds = getBounds();

		if (savedState) {
			// If there's less space than there was--the page is now on a smaller
			// screen, say--then where the window was might leave only a sliver of
			// it showing, or put it under something else. Bring all of it into
			// view. Otherwise, it goes exactly where it was.

			const smaller =
				savedState.bounds !== undefined &&
				(bounds.height < savedState.bounds.height ||
					bounds.width < savedState.bounds.width);

			setRect(
				smaller
					? fitWindowRect(savedState.rect, bounds)
					: clampWindowRect(savedState.rect, bounds)
			);
		} else {
			setRect(clampWindowRect(defaultRect(bounds), bounds));
		}

		// The dependencies are intentionally empty. We only want the default the
		// first time the window appears.
	}, []);

	// Remember where the window is, once it's settled there. While it's being
	// dragged it changes constantly, and only where it ends up matters.

	React.useEffect(() => {
		if (stateId !== undefined && stateStore && rect && !dragging) {
			stateStore.set(stateId, {mode, rect, zIndex, bounds: getBounds()});
		}
	}, [dragging, getBounds, mode, rect, stateId, stateStore, zIndex]);

	// When windows are reset, go back to where we first appeared--entirely in
	// view, even if that isn't quite the same place.

	const latestDefaults = React.useRef({defaultMode, defaultRect});

	latestDefaults.current = {defaultMode, defaultRect};

	React.useEffect(
		() =>
			stateStore?.onReset(() => {
				const bounds = getBounds();

				endDrag.current?.();
				setAnimating(true);
				setMode(latestDefaults.current.defaultMode);
				setRect(
					fitWindowRect(latestDefaults.current.defaultRect(bounds), bounds)
				);
			}),
		[getBounds, stateStore]
	);

	// A window that's closed should be in front when it's opened again, not
	// wherever it was among the others. (This doesn't run when the page is
	// closed or reloaded, where the layering should be kept.)

	React.useEffect(
		() => () => {
			if (stateId !== undefined) {
				stateStore?.forgetStacking(stateId);
			}
		},
		[stateId, stateStore]
	);

	// Keep the window reachable if the space available shrinks.

	React.useEffect(() => {
		function listener() {
			setRect(rect => rect && clampWindowRect(rect, getBounds()));
		}

		window.addEventListener('resize', listener);
		return () => window.removeEventListener('resize', listener);
	}, [getBounds]);

	// Come to the front when we become the active window. The exception is
	// when we first appear and have been put back where we were among the other
	// windows, which is already right.

	const keepStacking = React.useRef(savedState?.zIndex !== undefined);

	React.useEffect(() => {
		if (active && !keepStacking.current) {
			raise();
		}

		keepStacking.current = false;
	}, [active, raise]);

	React.useEffect(() => {
		if (error) {
			console.error(error);
		}
	}, [error]);

	// If we're removed mid-drag, stop listening for it.

	React.useEffect(() => () => endDrag.current?.(), []);

	React.useEffect(() => {
		if (animating) {
			const timeout = window.setTimeout(
				() => setAnimating(false),
				modeAnimationDuration
			);

			return () => window.clearTimeout(timeout);
		}
	}, [animating, mode]);

	function handleRaise() {
		raise();
		onRaise?.();
	}

	function handleKeyDown(event: React.KeyboardEvent) {
		if (event.key === 'Escape') {
			onClose(event);
		}
	}

	function toggleMode(value: WindowMode) {
		setAnimating(true);
		setMode(mode => (mode === value ? 'floating' : value));
	}

	function startDrag(
		event: React.PointerEvent,
		kind: 'move' | WindowResizeEdge
	) {
		if (!rect || !container.current) {
			return;
		}

		// Only the primary button drags, and controls in the title bar should
		// behave as usual.

		if (
			(event.pointerType === 'mouse' && event.button !== 0) ||
			(event.target as HTMLElement).closest?.(titleBarControls)
		) {
			return;
		}

		endDrag.current?.();

		// We need to keep hearing about the pointer wherever it goes. The risk is
		// embedded frames, like a story preview: while the pointer is over one,
		// its events go to the frame's document instead of ours. We'd miss the
		// movement, and worse, the release--leaving the window stuck to the
		// pointer. So for as long as the pointer is down, we capture it, and we
		// mark the body so that CSS can make frames ignore the pointer.

		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch (error) {
			// The pointer has already gone away. The drag will just end normally.
		}

		document.body.classList.add('dragging-window');

		const bounds = getBounds();
		const start = {left: event.clientX, top: event.clientY};
		let startRect = rect;
		let moved = false;

		if (kind === 'move' && mode !== 'floating') {
			// Dragging a snapped window unsnaps it. Put the floating window under
			// the pointer, at the same relative spot along its title bar.

			const layerRect = getLayer()?.getBoundingClientRect();
			const windowRect = container.current.getBoundingClientRect();
			const ratio =
				windowRect.width > 0
					? (event.clientX - windowRect.left) / windowRect.width
					: 0.5;

			startRect = clampWindowRect(
				{
					...rect,
					left: event.clientX - (layerRect?.left ?? 0) - rect.width * ratio,
					top: windowRect.top - (layerRect?.top ?? 0)
				},
				bounds
			);
		}

		function handleMove(moveEvent: PointerEvent) {
			// If no button is down, we somehow missed the release. Stop here
			// instead of dragging a window the user has let go of.

			if (moveEvent.pointerType === 'mouse' && moveEvent.buttons === 0) {
				handleEnd();
				return;
			}

			const deltaLeft = moveEvent.clientX - start.left;
			const deltaTop = moveEvent.clientY - start.top;

			if (
				!moved &&
				Math.abs(deltaLeft) < dragThreshold &&
				Math.abs(deltaTop) < dragThreshold
			) {
				return;
			}

			// This is a native event listener, where React would otherwise render
			// again after every one of these state changes.

			unstable_batchedUpdates(() => {
				if (!moved) {
					moved = true;
					setAnimating(false);
					setDragging(true);

					if (kind === 'move') {
						setMode('floating');
						setMoveOrigin({left: startRect.left, top: startRect.top});
					}
				}

				setRect(
					kind === 'move'
						? moveWindowRect(startRect, deltaLeft, deltaTop, bounds)
						: resizeWindowRect(startRect, kind, deltaLeft, deltaTop, bounds)
				);
			});
		}

		function handleEnd() {
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', handleEnd);
			window.removeEventListener('pointercancel', handleEnd);
			document.body.classList.remove('dragging-window');
			endDrag.current = undefined;
			unstable_batchedUpdates(() => {
				setDragging(false);
				setMoveOrigin(undefined);
			});
		}

		window.addEventListener('pointermove', handleMove);
		window.addEventListener('pointerup', handleEnd);
		window.addEventListener('pointercancel', handleEnd);
		endDrag.current = handleEnd;
	}

	const style: React.CSSProperties = {zIndex};

	if (!rect) {
		// We haven't been able to measure yet.

		style.visibility = 'hidden';
	} else if (mode === 'floating') {
		style.height = rect.height;
		style.width = rect.width;

		if (moveOrigin) {
			// While the window is being moved, leave it where it started as far as
			// layout is concerned, and shift it with a transform instead. The
			// browser can do that without laying out or repainting either the
			// window or what it passes over, which is what keeps a drag from
			// stuttering or flickering when either of those is expensive to draw.

			style.left = moveOrigin.left;
			style.top = moveOrigin.top;
			style.transform = `translate3d(${rect.left - moveOrigin.left}px, ${
				rect.top - moveOrigin.top
			}px, 0)`;
		} else {
			style.left = rect.left;
			style.top = rect.top;
		}
	}

	return (
		<div
			aria-label={headerLabel}
			className={classNames(
				'dialog-card',
				'window-card',
				`mode-${mode}`,
				className,
				{animating, dragging}
			)}
			onFocusCapture={handleRaise}
			onKeyDown={handleKeyDown}
			onPointerDownCapture={handleRaise}
			ref={container}
			role="dialog"
			style={style}
		>
			<Card floating>
				<h2
					onDoubleClick={event => {
						if (!(event.target as HTMLElement).closest?.(titleBarControls)) {
							toggleMode('maximized');
						}
					}}
					onPointerDown={event => startDrag(event, 'move')}
				>
					<div className="dialog-card-header">
						{headerDisplayLabel ?? headerLabel}
					</div>
					<div className="dialog-card-header-controls">
						{headerControls}
						<IconButton
							icon={<IconLayoutSidebar />}
							iconOnly
							label={t('components.windowCard.snapLeft')}
							onClick={() => toggleMode('left')}
							selectable
							selected={mode === 'left'}
							tooltipPosition="bottom"
						/>
						<IconButton
							icon={<IconLayoutSidebarRight />}
							iconOnly
							label={t('components.windowCard.snapRight')}
							onClick={() => toggleMode('right')}
							selectable
							selected={mode === 'right'}
							tooltipPosition="bottom"
						/>
						<IconButton
							icon={mode === 'maximized' ? <IconMinimize /> : <IconMaximize />}
							iconOnly
							label={
								mode === 'maximized'
									? t('common.unmaximize')
									: t('common.maximize')
							}
							onClick={() => toggleMode('maximized')}
							tooltipPosition="bottom"
						/>
						<IconButton
							icon={<IconX />}
							iconOnly
							label={t('common.close')}
							onClick={onClose}
							tooltipPosition="bottom"
						/>
					</div>
				</h2>
				{didCatch ? (
					<ErrorMessage>
						{t('components.dialogCard.contentsCrashed')}
					</ErrorMessage>
				) : (
					<ErrorBoundary>{children}</ErrorBoundary>
				)}
			</Card>
			{mode === 'floating' &&
				resizeEdges.map(edge => (
					<div
						aria-hidden
						className={`window-card-resize-handle edge-${edge}`}
						data-testid={`window-card-resize-${edge}`}
						key={edge}
						onPointerDown={event => startDrag(event, edge)}
					/>
				))}
		</div>
	);
};
