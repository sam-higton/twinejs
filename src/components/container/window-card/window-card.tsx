import {
	IconLayoutSidebar,
	IconLayoutSidebarRight,
	IconMaximize,
	IconMinimize,
	IconX
} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import useErrorBoundary from 'use-error-boundary';
import {IconButton} from '../../control/icon-button';
import {ErrorMessage} from '../../error';
import {Card} from '../card';
import {useWindowStacking} from './use-window-stacking';
import {
	clampWindowRect,
	moveWindowRect,
	resizeWindowRect,
	WindowBounds,
	WindowMode,
	WindowRect,
	WindowResizeEdge
} from './window-geometry';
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
}

const resizeEdges: WindowResizeEdge[] = ['e', 's', 'se', 'sw', 'w'];

// How far the pointer has to move before a press on the title bar counts as a
// drag. This keeps clicks and double-clicks from moving or unsnapping windows.

const dragThreshold = 3;

// Controls that can appear in a title bar. Using one of these should never be
// treated as an attempt to move or maximize the window.

const titleBarControls = 'a, button, input, select';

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
		onRaise
	} = props;
	const container = React.useRef<HTMLDivElement>(null);
	const [mode, setMode] = React.useState<WindowMode>(defaultMode);
	const [rect, setRect] = React.useState<WindowRect>();
	const [dragging, setDragging] = React.useState(false);
	const {raise, zIndex} = useWindowStacking();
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

		setRect(clampWindowRect(defaultRect(bounds), bounds));
		// The dependencies are intentionally empty. We only want the default the
		// first time the window appears.
	}, []);

	// Keep the window reachable if the space available shrinks.

	React.useEffect(() => {
		function listener() {
			setRect(rect => rect && clampWindowRect(rect, getBounds()));
		}

		window.addEventListener('resize', listener);
		return () => window.removeEventListener('resize', listener);
	}, [getBounds]);

	React.useEffect(() => {
		if (active) {
			raise();
		}
	}, [active, raise]);

	React.useEffect(() => {
		if (error) {
			console.error(error);
		}
	}, [error]);

	// If we're removed mid-drag, stop listening for it.

	React.useEffect(() => () => endDrag.current?.(), []);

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
		setMode(mode => (mode === value ? 'floating' : value));
	}

	function startDrag(event: React.PointerEvent, kind: 'move' | WindowResizeEdge) {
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

			if (!moved) {
				moved = true;
				setDragging(true);
			}

			if (kind === 'move') {
				setMode('floating');
				setRect(moveWindowRect(startRect, deltaLeft, deltaTop, bounds));
			} else {
				setRect(resizeWindowRect(startRect, kind, deltaLeft, deltaTop, bounds));
			}
		}

		function handleEnd() {
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', handleEnd);
			window.removeEventListener('pointercancel', handleEnd);
			document.body.classList.remove('dragging-window');
			endDrag.current = undefined;
			setDragging(false);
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
		style.left = rect.left;
		style.top = rect.top;
		style.width = rect.width;
	}

	return (
		<div
			aria-label={headerLabel}
			className={classNames(
				'dialog-card',
				'window-card',
				`mode-${mode}`,
				className,
				{dragging}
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
