import {act, fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {WindowCard, WindowCardProps} from '../window-card';
import {
	createWindowStateStore,
	WindowStateContext,
	WindowStateStore
} from '../window-state';

// jsdom doesn't do layout, so the space a window thinks it has falls back to
// the size of the jsdom window.

const bounds = {height: window.innerHeight, width: window.innerWidth};
const defaultRect = {height: 300, left: 100, top: 50, width: 400};

describe('<WindowCard>', () => {
	function renderComponent(props?: Partial<WindowCardProps>) {
		return render(
			<WindowCard
				defaultRect={() => defaultRect}
				headerLabel="mock-header-label"
				onClose={jest.fn()}
				{...props}
			>
				<div data-testid="window-card-children" />
			</WindowCard>
		);
	}

	function getWindow(name = 'mock-header-label') {
		return screen.getByRole('dialog', {name});
	}

	function getTitleBar(name = 'mock-header-label') {
		// eslint-disable-next-line testing-library/no-node-access
		return getWindow(name).querySelector('h2')!;
	}

	function startDrag(
		element: Element,
		start: {clientX: number; clientY: number},
		props?: Record<string, unknown>
	) {
		fireEvent.pointerDown(element, {
			button: 0,
			pointerType: 'mouse',
			...start,
			...props
		});
	}

	function drag(
		element: Element,
		start: {clientX: number; clientY: number},
		end: {clientX: number; clientY: number}
	) {
		startDrag(element, start);
		fireEvent.pointerMove(window, end);
		fireEvent.pointerUp(window, end);
	}

	/**
	 * Where a window appears to be, taking into account that it's shifted with
	 * a transform while it's being moved.
	 */
	function visiblePosition(name?: string) {
		const {left, top, transform} = getWindow(name).style;
		const shift = /^translate3d\((-?[\d.]+)px, (-?[\d.]+)px, 0(px)?\)$/.exec(
			transform
		);

		return {
			left: parseFloat(left) + (shift ? parseFloat(shift[1]) : 0),
			top: parseFloat(top) + (shift ? parseFloat(shift[2]) : 0)
		};
	}

	afterEach(() => document.body.classList.remove('dragging-window'));

	it('renders its children', () => {
		renderComponent();
		expect(screen.getByTestId('window-card-children')).toBeInTheDocument();
	});

	it('displays the header label', () => {
		renderComponent();
		expect(screen.getByText('mock-header-label')).toBeInTheDocument();
	});

	it('uses the header display label instead of label when provided', () => {
		renderComponent({
			headerDisplayLabel: <div data-testid="mock-header-display-label" />
		});
		expect(screen.getByTestId('mock-header-display-label')).toBeInTheDocument();
		expect(screen.queryByText('mock-header-label')).not.toBeInTheDocument();
	});

	it('is a dialog labeled with the header label', () => {
		renderComponent({
			headerDisplayLabel: <div data-testid="mock-header-display-label" />
		});
		expect(getWindow()).toBeInTheDocument();
	});

	it('displays header controls before the standard ones', () => {
		renderComponent({headerControls: <button>mock-header-control</button>});

		const control = screen.getByRole('button', {name: 'mock-header-control'});

		expect(control).toBeInTheDocument();
		expect(
			control.compareDocumentPosition(
				screen.getByLabelText('components.windowCard.snapLeft')
			) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
	});

	it('adds the className prop to its CSS classes', () => {
		renderComponent({className: 'mock-class'});
		expect(getWindow()).toHaveClass('window-card');
		expect(getWindow()).toHaveClass('mock-class');
	});

	describe('layout', () => {
		it('places itself using the defaultRect prop', () => {
			const defaultRectSpy = jest.fn(() => defaultRect);

			renderComponent({defaultRect: defaultRectSpy});
			expect(defaultRectSpy.mock.calls).toEqual([[bounds]]);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow().style).toMatchObject({
				height: '300px',
				left: '100px',
				top: '50px',
				width: '400px'
			});
			expect(getWindow().style.visibility).toBe('');
		});

		it('constrains the default rect to the space it has', () => {
			renderComponent({
				defaultRect: () => ({height: 5000, left: 0, top: -100, width: 5000})
			});
			expect(getWindow().style).toMatchObject({
				height: `${bounds.height}px`,
				left: '0px',
				top: '0px',
				width: `${bounds.width}px`
			});
		});

		it('only asks for the default rect once', () => {
			const defaultRectSpy = jest.fn(() => defaultRect);
			const {rerender} = renderComponent({defaultRect: defaultRectSpy});

			rerender(
				<WindowCard
					defaultRect={defaultRectSpy}
					headerLabel="mock-header-label"
					onClose={jest.fn()}
				/>
			);
			expect(defaultRectSpy).toHaveBeenCalledTimes(1);
		});

		it('uses the defaultMode prop as its initial mode', () => {
			renderComponent({defaultMode: 'right'});
			expect(getWindow()).toHaveClass('mode-right');
			expect(getWindow()).not.toHaveClass('mode-floating');
		});

		it("doesn't set a position or size in its style when not floating", () => {
			renderComponent({defaultMode: 'left'});
			expect(getWindow().style.left).toBe('');
			expect(getWindow().style.top).toBe('');
			expect(getWindow().style.width).toBe('');
			expect(getWindow().style.height).toBe('');
		});

		it('keeps itself inside the space it has when the browser window resizes', () => {
			const oldWidth = window.innerWidth;

			renderComponent({
				defaultRect: () => ({height: 300, left: 900, top: 50, width: 400})
			});
			expect(getWindow().style.left).toBe('900px');

			try {
				(window as any).innerWidth = 500;
				fireEvent(window, new Event('resize'));
				expect(getWindow().style.left).toBe('420px');
			} finally {
				(window as any).innerWidth = oldWidth;
			}
		});
	});

	describe('the snap left button', () => {
		it('snaps the window to the left when clicked', () => {
			renderComponent();

			const button = screen.getByLabelText('components.windowCard.snapLeft');

			expect(button).toHaveAttribute('aria-pressed', 'false');
			fireEvent.click(button);
			expect(getWindow()).toHaveClass('mode-left');
			expect(getWindow()).not.toHaveClass('mode-floating');
			expect(button).toHaveAttribute('aria-pressed', 'true');
		});

		it('returns the window to floating where it was when clicked again', () => {
			renderComponent();

			const button = screen.getByLabelText('components.windowCard.snapLeft');

			fireEvent.click(button);
			fireEvent.click(button);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow()).not.toHaveClass('mode-left');
			expect(button).toHaveAttribute('aria-pressed', 'false');
			expect(getWindow().style).toMatchObject({
				height: '300px',
				left: '100px',
				top: '50px',
				width: '400px'
			});
		});
	});

	describe('animating between modes', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		it("isn't animating to begin with", () => {
			renderComponent();
			expect(getWindow()).not.toHaveClass('animating');
		});

		it.each([
			['snapped', 'components.windowCard.snapLeft'],
			['maximized', 'common.maximize']
		])('animates briefly when %s', (_, label) => {
			renderComponent();
			fireEvent.click(screen.getByLabelText(label));
			expect(getWindow()).toHaveClass('animating');
			act(() => {
				jest.advanceTimersByTime(150);
			});
			expect(getWindow()).not.toHaveClass('animating');
		});

		it('animates when the title bar is double-clicked', () => {
			renderComponent();
			fireEvent.doubleClick(getTitleBar());
			expect(getWindow()).toHaveClass('animating');
		});
	});

	describe('the snap right button', () => {
		it('snaps the window to the right when clicked', () => {
			renderComponent();

			const button = screen.getByLabelText('components.windowCard.snapRight');

			expect(button).toHaveAttribute('aria-pressed', 'false');
			fireEvent.click(button);
			expect(getWindow()).toHaveClass('mode-right');
			expect(getWindow()).not.toHaveClass('mode-floating');
			expect(button).toHaveAttribute('aria-pressed', 'true');
		});

		it('returns the window to floating when clicked again', () => {
			renderComponent();

			const button = screen.getByLabelText('components.windowCard.snapRight');

			fireEvent.click(button);
			fireEvent.click(button);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow()).not.toHaveClass('mode-right');
			expect(button).toHaveAttribute('aria-pressed', 'false');
		});

		it('switches sides if the window is snapped to the left', () => {
			renderComponent({defaultMode: 'left'});
			fireEvent.click(screen.getByLabelText('components.windowCard.snapRight'));
			expect(getWindow()).toHaveClass('mode-right');
			expect(getWindow()).not.toHaveClass('mode-left');
			expect(
				screen.getByLabelText('components.windowCard.snapLeft')
			).toHaveAttribute('aria-pressed', 'false');
			expect(
				screen.getByLabelText('components.windowCard.snapRight')
			).toHaveAttribute('aria-pressed', 'true');
		});
	});

	describe('the maximize button', () => {
		it('maximizes the window when clicked', () => {
			renderComponent();
			expect(
				screen.queryByLabelText('common.unmaximize')
			).not.toBeInTheDocument();
			fireEvent.click(screen.getByLabelText('common.maximize'));
			expect(getWindow()).toHaveClass('mode-maximized');
			expect(getWindow()).not.toHaveClass('mode-floating');
			expect(screen.getByLabelText('common.unmaximize')).toBeInTheDocument();
			expect(
				screen.queryByLabelText('common.maximize')
			).not.toBeInTheDocument();
		});

		it('returns the window to floating when clicked again', () => {
			renderComponent();
			fireEvent.click(screen.getByLabelText('common.maximize'));
			fireEvent.click(screen.getByLabelText('common.unmaximize'));
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow()).not.toHaveClass('mode-maximized');
			expect(screen.getByLabelText('common.maximize')).toBeInTheDocument();
		});

		it('unsnaps a snapped window', () => {
			renderComponent({defaultMode: 'left'});
			fireEvent.click(screen.getByLabelText('common.maximize'));
			expect(getWindow()).toHaveClass('mode-maximized');
			expect(getWindow()).not.toHaveClass('mode-left');
			expect(
				screen.getByLabelText('components.windowCard.snapLeft')
			).toHaveAttribute('aria-pressed', 'false');
		});
	});

	describe('when the title bar is double-clicked', () => {
		it('maximizes the window', () => {
			renderComponent();
			fireEvent.doubleClick(getTitleBar());
			expect(getWindow()).toHaveClass('mode-maximized');
		});

		it('returns the window to floating if it was maximized', () => {
			renderComponent({defaultMode: 'maximized'});
			fireEvent.doubleClick(getTitleBar());
			expect(getWindow()).toHaveClass('mode-floating');
		});

		it('does nothing if the double-click was on something that opts out of dragging', () => {
			renderComponent({
				headerDisplayLabel: (
					<span data-testid="opted-out" data-window-drag="none">
						mock-tab
					</span>
				)
			});
			fireEvent.doubleClick(screen.getByTestId('opted-out'));
			expect(getWindow()).toHaveClass('mode-floating');
		});

		it('does nothing if the double-click was on a button', () => {
			renderComponent();
			fireEvent.doubleClick(
				screen.getByLabelText('components.windowCard.snapLeft')
			);
			expect(getWindow()).not.toHaveClass('mode-maximized');
		});
	});

	it('calls the onClose prop when the close button is clicked', () => {
		const onClose = jest.fn();

		renderComponent({onClose});
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.close'));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('calls the onClose prop when the Escape key is pressed', () => {
		const onClose = jest.fn();

		renderComponent({onClose});
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(screen.getByTestId('window-card-children'), {
			key: 'Escape',
			code: 'Escape',
			keyCode: 27,
			charCode: 27
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("doesn't call the onClose prop when other keys are pressed", () => {
		const onClose = jest.fn();

		renderComponent({onClose});
		fireEvent.keyDown(screen.getByTestId('window-card-children'), {
			key: 'a',
			code: 'KeyA'
		});
		expect(onClose).not.toHaveBeenCalled();
	});

	describe('raising', () => {
		it('has a z-index', () => {
			renderComponent();
			expect(parseInt(getWindow().style.zIndex)).toEqual(expect.any(Number));
			expect(parseInt(getWindow().style.zIndex)).not.toBeNaN();
		});

		it('is created above existing windows', () => {
			renderComponent({headerLabel: 'first'});
			renderComponent({headerLabel: 'second'});
			expect(parseInt(getWindow('second').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('first').style.zIndex)
			);
		});

		it('raises itself and calls the onRaise prop when a pointer is pressed inside it', () => {
			const onRaise = jest.fn();

			renderComponent({onRaise, headerLabel: 'first'});
			renderComponent({headerLabel: 'second'});
			expect(onRaise).not.toHaveBeenCalled();
			fireEvent.pointerDown(
				// eslint-disable-next-line testing-library/no-node-access
				getWindow('first').querySelector(
					'[data-testid="window-card-children"]'
				)!
			);
			expect(onRaise).toHaveBeenCalledTimes(1);
			expect(parseInt(getWindow('first').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('second').style.zIndex)
			);
		});

		it('raises itself and calls the onRaise prop when something inside it is focused', () => {
			const onRaise = jest.fn();

			renderComponent({onRaise, headerLabel: 'first'});
			renderComponent({headerLabel: 'second'});
			fireEvent.focus(screen.getAllByLabelText('common.close')[0]);
			expect(onRaise).toHaveBeenCalledTimes(1);
			expect(parseInt(getWindow('first').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('second').style.zIndex)
			);
		});

		it("doesn't throw an error when raised without an onRaise prop", () => {
			renderComponent();
			expect(() => fireEvent.pointerDown(getTitleBar())).not.toThrow();
		});

		it('raises itself when the active prop becomes true', () => {
			const {rerender} = renderComponent({
				active: false,
				headerLabel: 'first'
			});

			renderComponent({headerLabel: 'second'});
			expect(parseInt(getWindow('first').style.zIndex)).toBeLessThan(
				parseInt(getWindow('second').style.zIndex)
			);
			rerender(
				<WindowCard
					active
					defaultRect={() => defaultRect}
					headerLabel="first"
					onClose={jest.fn()}
				/>
			);
			expect(parseInt(getWindow('first').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('second').style.zIndex)
			);
		});

		it("doesn't call the onRaise prop when the active prop becomes true", () => {
			const onRaise = jest.fn();
			const {rerender} = renderComponent({onRaise, active: false});

			rerender(
				<WindowCard
					active
					defaultRect={() => defaultRect}
					headerLabel="mock-header-label"
					onClose={jest.fn()}
					onRaise={onRaise}
				/>
			);
			expect(onRaise).not.toHaveBeenCalled();
		});
	});

	describe('dragging the title bar', () => {
		it('moves a floating window', () => {
			renderComponent();
			drag(
				getTitleBar(),
				{clientX: 200, clientY: 60},
				{clientX: 230, clientY: 80}
			);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow().style).toMatchObject({
				height: '300px',
				left: '130px',
				top: '70px',
				width: '400px'
			});
		});

		it('follows the pointer as it moves', () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 210, clientY: 65});
			expect(visiblePosition()).toEqual({left: 110, top: 55});
			fireEvent.pointerMove(window, {clientX: 150, clientY: 160});
			expect(visiblePosition()).toEqual({left: 50, top: 150});
			fireEvent.pointerUp(window, {clientX: 150, clientY: 160});
			expect(getWindow().style).toMatchObject({left: '50px', top: '150px'});
		});

		it('shifts the window with a transform while it moves, instead of laying it out again', () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			expect(getWindow().style.transform).toBe('');
			fireEvent.pointerMove(window, {clientX: 210, clientY: 65});
			expect(getWindow().style).toMatchObject({
				left: '100px',
				top: '50px',
				transform: 'translate3d(10px, 5px, 0)'
			});
			fireEvent.pointerMove(window, {clientX: 150, clientY: 160});
			expect(getWindow().style).toMatchObject({
				left: '100px',
				top: '50px',
				transform: 'translate3d(-50px, 100px, 0)'
			});
			fireEvent.pointerUp(window, {clientX: 150, clientY: 160});
			expect(getWindow().style).toMatchObject({
				left: '50px',
				top: '150px',
				transform: ''
			});
		});

		it("doesn't animate into place when the drag ends", () => {
			renderComponent();
			fireEvent.click(screen.getByLabelText('components.windowCard.snapLeft'));
			expect(getWindow()).toHaveClass('animating');
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 210, clientY: 65});
			expect(getWindow()).not.toHaveClass('animating');
			fireEvent.pointerUp(window, {clientX: 210, clientY: 65});
			expect(getWindow()).not.toHaveClass('animating');
		});

		it("doesn't move the window if the drag starts on something that opts out of it", () => {
			renderComponent({
				headerDisplayLabel: (
					<span data-testid="opted-out" data-window-drag="none">
						mock-tab
					</span>
				)
			});
			drag(
				screen.getByTestId('opted-out'),
				{clientX: 200, clientY: 60},
				{clientX: 230, clientY: 80}
			);
			expect(getWindow().style).toMatchObject({left: '100px', top: '50px'});
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it('stops moving the window once the pointer is released', () => {
			renderComponent();
			drag(
				getTitleBar(),
				{clientX: 200, clientY: 60},
				{clientX: 230, clientY: 80}
			);
			fireEvent.pointerMove(window, {clientX: 500, clientY: 500});
			expect(getWindow().style).toMatchObject({left: '130px', top: '70px'});
		});

		it('stops moving the window if the pointer is canceled', () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			fireEvent.pointerCancel(window);
			fireEvent.pointerMove(window, {clientX: 500, clientY: 500});
			expect(getWindow().style).toMatchObject({left: '130px', top: '70px'});
			expect(getWindow()).not.toHaveClass('dragging');
		});

		it('keeps the title bar inside the space the window has', () => {
			renderComponent();
			drag(
				getTitleBar(),
				{clientX: 200, clientY: 60},
				{clientX: 200, clientY: -500}
			);
			expect(getWindow().style.top).toBe('0px');
			drag(
				getTitleBar(),
				{clientX: 200, clientY: 10},
				{clientX: 5000, clientY: 5000}
			);
			expect(getWindow().style).toMatchObject({
				left: `${bounds.width - 80}px`,
				top: `${bounds.height - 40}px`
			});
		});

		it("doesn't move the window if the pointer moves less than 3 pixels", () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 202, clientY: 58});
			expect(getWindow()).not.toHaveClass('dragging');
			fireEvent.pointerUp(window, {clientX: 202, clientY: 58});
			expect(getWindow().style).toMatchObject({left: '100px', top: '50px'});
		});

		it('unsnaps a snapped window and puts it under the pointer', () => {
			renderComponent({defaultMode: 'left'});
			startDrag(getTitleBar(), {clientX: 300, clientY: 10});
			fireEvent.pointerMove(window, {clientX: 310, clientY: 25});

			// jsdom reports the window as having no size, so the pointer is treated
			// as being halfway along the title bar.

			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow()).not.toHaveClass('mode-left');
			expect(getWindow().style).toMatchObject({
				height: '300px',
				width: '400px'
			});
			expect(visiblePosition()).toEqual({left: 110, top: 15});
			fireEvent.pointerUp(window, {clientX: 310, clientY: 25});
			expect(getWindow().style).toMatchObject({left: '110px', top: '15px'});
			expect(
				screen.getByLabelText('components.windowCard.snapLeft')
			).toHaveAttribute('aria-pressed', 'false');
		});

		it('unsnaps a maximized window', () => {
			renderComponent({defaultMode: 'maximized'});
			drag(
				getTitleBar(),
				{clientX: 300, clientY: 10},
				{clientX: 310, clientY: 25}
			);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(screen.getByLabelText('common.maximize')).toBeInTheDocument();
		});

		it("doesn't unsnap a snapped window if the pointer moves less than 3 pixels", () => {
			renderComponent({defaultMode: 'right'});
			drag(
				getTitleBar(),
				{clientX: 300, clientY: 10},
				{clientX: 301, clientY: 11}
			);
			expect(getWindow()).toHaveClass('mode-right');
		});

		it('adds a CSS class to itself only while dragging', () => {
			renderComponent();
			expect(getWindow()).not.toHaveClass('dragging');
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			expect(getWindow()).not.toHaveClass('dragging');
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			expect(getWindow()).toHaveClass('dragging');
			fireEvent.pointerUp(window, {clientX: 230, clientY: 80});
			expect(getWindow()).not.toHaveClass('dragging');
		});

		it('adds a CSS class to the body for as long as the pointer is down', () => {
			// This is what keeps embedded frames from swallowing the pointer, so
			// it needs to be there before the pointer has moved at all.

			renderComponent();
			expect(document.body).not.toHaveClass('dragging-window');
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			expect(document.body).toHaveClass('dragging-window');
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			expect(document.body).toHaveClass('dragging-window');
			fireEvent.pointerUp(window, {clientX: 230, clientY: 80});
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it('removes the CSS class from the body if the pointer is released without moving', () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerUp(window, {clientX: 200, clientY: 60});
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it("doesn't add the CSS class to the body when a title bar button is pressed", () => {
			renderComponent();
			fireEvent.pointerDown(screen.getByLabelText('common.close'), {
				button: 0,
				clientX: 200,
				clientY: 60
			});
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it('stops dragging if the mouse moves with no button down', () => {
			// This happens if the release was missed, e.g. it happened outside the
			// app window.

			// jsdom doesn't implement pointer events, so we need to describe the
			// pointer ourselves.

			function mouseMove(buttons: number, clientX: number, clientY: number) {
				const event = new MouseEvent('pointermove', {
					buttons,
					clientX,
					clientY,
					bubbles: true
				});

				Object.defineProperty(event, 'pointerType', {value: 'mouse'});
				fireEvent(window, event);
			}

			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			mouseMove(1, 230, 80);
			expect(visiblePosition()).toEqual({left: 130, top: 70});
			mouseMove(0, 300, 200);
			expect(getWindow().style.left).toBe('130px');
			expect(getWindow().style.top).toBe('70px');
			expect(getWindow()).not.toHaveClass('dragging');
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it('removes the CSS class from the body if unmounted mid-drag', () => {
			const errorSpy = jest.spyOn(console, 'error');
			const {unmount} = renderComponent();

			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			expect(document.body).toHaveClass('dragging-window');
			unmount();
			expect(document.body).not.toHaveClass('dragging-window');

			// Later pointer events shouldn't cause problems.

			fireEvent.pointerMove(window, {clientX: 300, clientY: 300});
			fireEvent.pointerUp(window, {clientX: 300, clientY: 300});
			expect(errorSpy).not.toHaveBeenCalled();
			errorSpy.mockRestore();
		});

		it("doesn't move the window if a non-primary mouse button is used", () => {
			renderComponent();
			startDrag(getTitleBar(), {clientX: 200, clientY: 60}, {button: 2});
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			fireEvent.pointerUp(window, {clientX: 230, clientY: 80});
			expect(getWindow().style).toMatchObject({left: '100px', top: '50px'});
		});

		it('moves the window when dragged by touch', () => {
			renderComponent();
			startDrag(
				getTitleBar(),
				{clientX: 200, clientY: 60},
				{button: undefined, pointerType: 'touch'}
			);
			fireEvent.pointerMove(window, {clientX: 230, clientY: 80});
			fireEvent.pointerUp(window, {clientX: 230, clientY: 80});
			expect(getWindow().style).toMatchObject({left: '130px', top: '70px'});
		});

		it("doesn't move the window if the drag starts on a button in the title bar", () => {
			renderComponent();
			drag(
				screen.getByLabelText('common.maximize'),
				{clientX: 200, clientY: 60},
				{clientX: 230, clientY: 80}
			);
			expect(getWindow().style).toMatchObject({left: '100px', top: '50px'});
		});

		it("doesn't move the window if the drag starts in its contents", () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-children'),
				{clientX: 200, clientY: 60},
				{clientX: 230, clientY: 80}
			);
			expect(getWindow().style).toMatchObject({left: '100px', top: '50px'});
		});
	});

	describe('resize handles', () => {
		it.each(['e', 's', 'se', 'sw', 'w'])(
			'shows a %s handle when floating',
			edge => {
				renderComponent();
				expect(
					screen.getByTestId(`window-card-resize-${edge}`)
				).toBeInTheDocument();
			}
		);

		it.each(['left', 'right', 'maximized'] as const)(
			"doesn't show any handles when the mode is %s",
			defaultMode => {
				renderComponent({defaultMode});

				for (const edge of ['e', 's', 'se', 'sw', 'w']) {
					expect(
						screen.queryByTestId(`window-card-resize-${edge}`)
					).not.toBeInTheDocument();
				}
			}
		);

		it('changes width when the east handle is dragged', () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-e'),
				{clientX: 500, clientY: 200},
				{clientX: 550, clientY: 260}
			);
			expect(getWindow().style).toMatchObject({
				height: '300px',
				left: '100px',
				top: '50px',
				width: '450px'
			});
		});

		it('changes height when the south handle is dragged', () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-s'),
				{clientX: 300, clientY: 350},
				{clientX: 350, clientY: 410}
			);
			expect(getWindow().style).toMatchObject({
				height: '360px',
				left: '100px',
				top: '50px',
				width: '400px'
			});
		});

		it('changes width and height when the southeast handle is dragged', () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-se'),
				{clientX: 500, clientY: 350},
				{clientX: 550, clientY: 410}
			);
			expect(getWindow().style).toMatchObject({
				height: '360px',
				left: '100px',
				top: '50px',
				width: '450px'
			});
		});

		it('moves the left edge when the west handle is dragged', () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-w'),
				{clientX: 100, clientY: 200},
				{clientX: 80, clientY: 260}
			);
			expect(getWindow().style).toMatchObject({
				height: '300px',
				left: '80px',
				top: '50px',
				width: '420px'
			});
		});

		it('moves the left edge and changes height when the southwest handle is dragged', () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-sw'),
				{clientX: 100, clientY: 350},
				{clientX: 80, clientY: 380}
			);
			expect(getWindow().style).toMatchObject({
				height: '330px',
				left: '80px',
				top: '50px',
				width: '420px'
			});
		});

		it("doesn't allow resizing below a minimum size", () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-se'),
				{clientX: 500, clientY: 350},
				{clientX: 0, clientY: 0}
			);
			expect(getWindow().style).toMatchObject({
				height: '200px',
				left: '100px',
				top: '50px',
				width: '280px'
			});
		});

		it("doesn't allow resizing past the space the window has", () => {
			renderComponent();
			drag(
				screen.getByTestId('window-card-resize-se'),
				{clientX: 500, clientY: 350},
				{clientX: 5000, clientY: 5000}
			);
			expect(getWindow().style).toMatchObject({
				height: `${bounds.height - 50}px`,
				left: '100px',
				top: '50px',
				width: `${bounds.width - 100}px`
			});
		});

		it('adds CSS classes to itself and the body only while resizing', () => {
			renderComponent();
			startDrag(screen.getByTestId('window-card-resize-e'), {
				clientX: 500,
				clientY: 200
			});
			fireEvent.pointerMove(window, {clientX: 550, clientY: 200});
			expect(getWindow()).toHaveClass('dragging');
			expect(document.body).toHaveClass('dragging-window');
			fireEvent.pointerUp(window, {clientX: 550, clientY: 200});
			expect(getWindow()).not.toHaveClass('dragging');
			expect(document.body).not.toHaveClass('dragging-window');
		});

		it('hides handles from assistive technology', () => {
			renderComponent();
			expect(screen.getByTestId('window-card-resize-e')).toHaveAttribute(
				'aria-hidden',
				'true'
			);
		});
	});

	describe('when windows are being remembered', () => {
		const savedRect = {height: 250, left: 30, top: 40, width: 350};

		function renderRemembered(
			store: WindowStateStore,
			props?: Partial<WindowCardProps>
		) {
			return render(
				<WindowStateContext.Provider value={store}>
					<WindowCard
						defaultRect={() => defaultRect}
						headerLabel="mock-header-label"
						onClose={jest.fn()}
						stateId="mock-id"
						{...props}
					>
						<div data-testid="window-card-children" />
					</WindowCard>
				</WindowStateContext.Provider>
			);
		}

		it('appears where it was last time', () => {
			renderRemembered(
				createWindowStateStore({'mock-id': {mode: 'floating', rect: savedRect}})
			);
			expect(getWindow()).toHaveStyle({
				height: '250px',
				left: '30px',
				top: '40px',
				width: '350px'
			});
		});

		it('appears snapped the way it was last time, instead of its default', () => {
			renderRemembered(
				createWindowStateStore({'mock-id': {mode: 'right', rect: savedRect}}),
				{defaultMode: 'left'}
			);
			expect(getWindow()).toHaveClass('mode-right');
		});

		it('appears layered the way it was last time', () => {
			renderRemembered(
				createWindowStateStore({
					'mock-id': {mode: 'floating', rect: savedRect, zIndex: 3}
				})
			);
			expect(getWindow()).toHaveStyle({zIndex: '3'});
		});

		it('stays layered the way it was when it appears as the active window', () => {
			renderRemembered(
				createWindowStateStore({
					'mock-id': {mode: 'floating', rect: savedRect, zIndex: 3}
				}),
				{active: true}
			);
			expect(getWindow()).toHaveStyle({zIndex: '3'});
		});

		it('still comes to the front when it becomes active later', () => {
			const store = createWindowStateStore({
				'mock-id': {mode: 'floating', rect: savedRect, zIndex: 3}
			});
			const {rerender} = renderRemembered(store);

			rerender(
				<WindowStateContext.Provider value={store}>
					<WindowCard
						active
						defaultRect={() => defaultRect}
						headerLabel="mock-header-label"
						onClose={jest.fn()}
						stateId="mock-id"
					/>
				</WindowStateContext.Provider>
			);
			expect(parseInt(getWindow().style.zIndex)).toBeGreaterThan(3);
		});

		it('keeps a remembered position inside the space it has', () => {
			renderRemembered(
				createWindowStateStore({
					'mock-id': {
						mode: 'floating',
						rect: {...savedRect, left: bounds.width + 500, top: -100}
					}
				})
			);
			expect(parseFloat(getWindow().style.left)).toBeLessThan(bounds.width);
			expect(getWindow()).toHaveStyle({top: '0px'});
		});

		describe('when it had more space last time', () => {
			// As if it was last used on a screen twice the size, near the bottom
			// right corner.

			const bigger = {height: bounds.height * 2, width: bounds.width * 2};
			const farRect = {
				height: 250,
				left: bounds.width * 2 - 400,
				top: bounds.height * 2 - 300,
				width: 350
			};

			it('appears entirely inside the space it has now', () => {
				renderRemembered(
					createWindowStateStore({
						'mock-id': {bounds: bigger, mode: 'floating', rect: farRect}
					})
				);
				expect(getWindow()).toHaveStyle({
					height: '250px',
					left: `${bounds.width - 350}px`,
					top: `${bounds.height - 250}px`,
					width: '350px'
				});
			});

			it('appears no bigger than the space it has now', () => {
				renderRemembered(
					createWindowStateStore({
						'mock-id': {
							bounds: bigger,
							mode: 'floating',
							rect: {
								height: bounds.height + 300,
								left: 200,
								top: 100,
								width: bounds.width + 400
							}
						}
					})
				);
				expect(getWindow()).toHaveStyle({
					height: `${bounds.height}px`,
					left: '0px',
					top: '0px',
					width: `${bounds.width}px`
				});
			});

			it.each([
				['only less wide', {height: bounds.height, width: bounds.width + 1}],
				['only less tall', {height: bounds.height + 1, width: bounds.width}]
			])('does the same if the space is %s', (_, savedBounds) => {
				renderRemembered(
					createWindowStateStore({
						'mock-id': {
							bounds: savedBounds,
							mode: 'floating',
							rect: {...savedRect, left: bounds.width - 100}
						}
					})
				);
				expect(getWindow()).toHaveStyle({left: `${bounds.width - 350}px`});
			});

			it('stays where it was if that already fits', () => {
				renderRemembered(
					createWindowStateStore({
						'mock-id': {bounds: bigger, mode: 'floating', rect: savedRect}
					})
				);
				expect(getWindow()).toHaveStyle({
					height: '250px',
					left: '30px',
					top: '40px',
					width: '350px'
				});
			});

			it('records where it ended up, and the space it has now', () => {
				const store = createWindowStateStore({
					'mock-id': {bounds: bigger, mode: 'floating', rect: farRect}
				});

				renderRemembered(store);
				expect(store.get('mock-id')).toEqual(
					expect.objectContaining({
						bounds,
						rect: {
							height: 250,
							left: bounds.width - 350,
							top: bounds.height - 250,
							width: 350
						}
					})
				);
			});
		});

		it.each([
			['the same space', bounds],
			['less space', {height: bounds.height / 2, width: bounds.width / 2}]
		])(
			'appears exactly where it was, even partly out of view, if it had %s last time',
			(_, savedBounds) => {
				renderRemembered(
					createWindowStateStore({
						'mock-id': {
							bounds: savedBounds,
							mode: 'floating',
							rect: {...savedRect, left: bounds.width - 100}
						}
					})
				);
				expect(getWindow()).toHaveStyle({left: `${bounds.width - 100}px`});
			}
		);

		describe('when windows are reset', () => {
			it('goes back to where it first appears', () => {
				const store = createWindowStateStore({
					'mock-id': {mode: 'right', rect: savedRect}
				});

				renderRemembered(store);
				expect(getWindow()).toHaveClass('mode-right');
				act(() => store.reset());
				expect(getWindow()).toHaveClass('mode-floating');
				expect(getWindow()).toHaveStyle({
					height: '300px',
					left: '100px',
					top: '50px',
					width: '400px'
				});
			});

			it('goes back to being snapped if that is how it first appears', () => {
				const store = createWindowStateStore({
					'mock-id': {mode: 'floating', rect: savedRect}
				});

				renderRemembered(store, {defaultMode: 'left'});
				act(() => store.reset());
				expect(getWindow()).toHaveClass('mode-left');
			});

			it('goes back after being moved', () => {
				const store = createWindowStateStore();

				renderRemembered(store);
				drag(
					getTitleBar(),
					{clientX: 200, clientY: 60},
					{clientX: 450, clientY: 300}
				);
				expect(getWindow()).toHaveStyle({left: '350px', top: '290px'});
				act(() => store.reset());
				expect(getWindow()).toHaveStyle({left: '100px', top: '50px'});
			});

			it('ends up entirely in view, even if where it first appears is not', () => {
				const store = createWindowStateStore();

				renderRemembered(store, {
					defaultRect: () => ({...defaultRect, left: bounds.width - 100})
				});
				expect(getWindow()).toHaveStyle({left: `${bounds.width - 100}px`});
				act(() => store.reset());
				expect(getWindow()).toHaveStyle({left: `${bounds.width - 400}px`});
			});

			it('uses the latest defaultRect prop', () => {
				const store = createWindowStateStore();
				const {rerender} = renderRemembered(store);

				rerender(
					<WindowStateContext.Provider value={store}>
						<WindowCard
							defaultRect={() => savedRect}
							headerLabel="mock-header-label"
							onClose={jest.fn()}
							stateId="mock-id"
						/>
					</WindowStateContext.Provider>
				);
				act(() => store.reset());
				expect(getWindow()).toHaveStyle({left: '30px', top: '40px'});
			});

			it('records where it went back to', () => {
				const store = createWindowStateStore({
					'mock-id': {mode: 'right', rect: savedRect}
				});

				renderRemembered(store);
				act(() => store.reset());
				expect(store.get('mock-id')).toEqual(
					expect.objectContaining({mode: 'floating', rect: defaultRect})
				);
			});

			it('goes back even if it has no ID to be remembered by', () => {
				const store = createWindowStateStore();

				renderRemembered(store, {stateId: undefined});
				fireEvent.click(
					screen.getByRole('button', {name: 'components.windowCard.snapLeft'})
				);
				expect(getWindow()).toHaveClass('mode-left');
				act(() => store.reset());
				expect(getWindow()).toHaveClass('mode-floating');
				expect(store.all()).toEqual({});
			});
		});

		it('uses its default position if it is not remembered', () => {
			renderRemembered(
				createWindowStateStore({other: {mode: 'right', rect: savedRect}})
			);
			expect(getWindow()).toHaveClass('mode-floating');
			expect(getWindow()).toHaveStyle({left: '100px', top: '50px'});
		});

		it('records where it is when it appears', () => {
			const store = createWindowStateStore();

			renderRemembered(store);
			expect(store.get('mock-id')).toEqual({
				bounds,
				mode: 'floating',
				rect: defaultRect,
				zIndex: parseInt(getWindow().style.zIndex)
			});
		});

		it('records where it is moved to, once the move ends', () => {
			const store = createWindowStateStore();

			renderRemembered(store);
			startDrag(getTitleBar(), {clientX: 200, clientY: 60});
			fireEvent.pointerMove(window, {clientX: 250, clientY: 90});
			expect(store.get('mock-id')?.rect).toEqual(defaultRect);
			fireEvent.pointerUp(window, {clientX: 250, clientY: 90});
			expect(store.get('mock-id')?.rect).toEqual({
				...defaultRect,
				left: 150,
				top: 80
			});
		});

		it('records being resized', () => {
			const store = createWindowStateStore();

			renderRemembered(store);
			drag(
				screen.getByTestId('window-card-resize-e'),
				{clientX: 500, clientY: 200},
				{clientX: 550, clientY: 200}
			);
			expect(store.get('mock-id')?.rect).toEqual({...defaultRect, width: 450});
		});

		it('records being snapped', () => {
			const store = createWindowStateStore();

			renderRemembered(store);
			fireEvent.click(
				screen.getByRole('button', {name: 'components.windowCard.snapLeft'})
			);
			expect(store.get('mock-id')).toEqual(
				expect.objectContaining({mode: 'left', rect: defaultRect})
			);
		});

		it('records being brought to the front', () => {
			const store = createWindowStateStore();

			renderRemembered(store);
			renderComponent({headerLabel: 'other-window'});
			fireEvent.pointerDown(getWindow());
			expect(store.get('mock-id')?.zIndex).toBe(
				parseInt(getWindow().style.zIndex)
			);
			expect(parseInt(getWindow().style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('other-window').style.zIndex)
			);
		});

		it('forgets how it was layered, but not where it was, when it is removed', () => {
			const store = createWindowStateStore();
			const {unmount} = renderRemembered(store);

			unmount();
			expect(store.get('mock-id')).toEqual({
				bounds,
				mode: 'floating',
				rect: defaultRect
			});
		});

		it('records nothing if it has no ID to be remembered by', () => {
			const store = createWindowStateStore();

			renderRemembered(store, {stateId: undefined});
			drag(
				getTitleBar(),
				{clientX: 200, clientY: 60},
				{clientX: 250, clientY: 90}
			);
			expect(store.all()).toEqual({});
		});
	});

	it('shows an error message if its children throw an error', () => {
		jest.spyOn(console, 'error').mockReturnValue();

		const BadComponent = () => {
			throw new Error();
		};

		render(
			<WindowCard
				defaultRect={() => defaultRect}
				headerLabel="mock-header-label"
				onClose={jest.fn()}
			>
				<BadComponent />
			</WindowCard>
		);
		expect(screen.getByText('mock-header-label')).toBeInTheDocument();
		expect(screen.getByLabelText('common.close')).toBeInTheDocument();
		expect(
			screen.getByText('components.dialogCard.contentsCrashed')
		).toBeInTheDocument();
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible when snapped', async () => {
		const {container} = renderComponent({defaultMode: 'left'});

		expect(await axe(container)).toHaveNoViolations();
	});
});
