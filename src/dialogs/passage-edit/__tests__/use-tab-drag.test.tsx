import {fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {findTabDropTarget} from '../tab-drop-target';
import {TabDrag, useTabDrag} from '../use-tab-drag';

jest.mock('../tab-drop-target');

const findTabDropTargetMock = findTabDropTarget as jest.Mock;

interface TestTabProps {
	groupId?: number;
	onDrop: (drag: TabDrag) => void;
	passageId?: string;
	single?: boolean;
}

const TestTab: React.FC<TestTabProps> = ({
	groupId = 3,
	onDrop,
	passageId = 'mock-passage-id',
	single = false
}) => {
	const {drag, startTabDrag} = useTabDrag(onDrop);

	return (
		<div
			data-testid="tab"
			onPointerDown={event => startTabDrag(event, passageId, groupId, single)}
		>
			<button>mock-button</button>
			<span data-testid="drag">{drag ? JSON.stringify(drag) : 'none'}</span>
		</div>
	);
};

describe('useTabDrag', () => {
	function renderHook(props?: Partial<TestTabProps>) {
		const onDrop = jest.fn();

		return {onDrop, ...render(<TestTab onDrop={onDrop} {...props} />)};
	}

	function getDrag(): TabDrag | undefined {
		const text = screen.getByTestId('drag').textContent!;

		return text === 'none' ? undefined : JSON.parse(text);
	}

	function press(
		start = {clientX: 100, clientY: 50},
		props?: Record<string, unknown>
	) {
		fireEvent.pointerDown(screen.getByTestId('tab'), {
			button: 0,
			pointerType: 'mouse',
			...start,
			...props
		});
	}

	beforeEach(() => findTabDropTargetMock.mockReturnValue(undefined));

	afterEach(() => {
		findTabDropTargetMock.mockReset();
		document.body.classList.remove('dragging-tab');
	});

	it('has no drag to begin with', () => {
		renderHook();
		expect(getDrag()).toBeUndefined();
	});

	it("doesn't start a drag just because the pointer was pressed", () => {
		renderHook();
		press();
		expect(getDrag()).toBeUndefined();
	});

	it.each([
		['right', {clientX: 103, clientY: 50}],
		['left', {clientX: 97, clientY: 50}],
		['down', {clientX: 100, clientY: 53}],
		['up', {clientX: 100, clientY: 47}],
		['diagonally', {clientX: 103, clientY: 53}]
	])(
		"doesn't start a drag if the pointer moves less than 4 pixels %s",
		(_, position) => {
			renderHook();
			press();
			fireEvent.pointerMove(window, position);
			expect(getDrag()).toBeUndefined();
			expect(findTabDropTargetMock).not.toHaveBeenCalled();
		}
	);

	it.each([
		['right', {clientX: 104, clientY: 50}],
		['left', {clientX: 96, clientY: 50}],
		['down', {clientX: 100, clientY: 54}],
		['up', {clientX: 100, clientY: 46}]
	])('starts a drag once the pointer moves 4 pixels %s', (_, position) => {
		renderHook();
		press();
		fireEvent.pointerMove(window, position);
		expect(getDrag()).toEqual({
			groupId: 3,
			passageId: 'mock-passage-id',
			single: false,
			x: position.clientX,
			y: position.clientY
		});
	});

	it('describes the tab being dragged', () => {
		renderHook({groupId: 9, passageId: 'other-passage-id', single: true});
		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(getDrag()).toEqual({
			groupId: 9,
			passageId: 'other-passage-id',
			single: true,
			x: 200,
			y: 300
		});
	});

	it('follows the pointer as it moves, even back to where it started', () => {
		renderHook();
		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		fireEvent.pointerMove(window, {clientX: 250, clientY: 10});
		expect(getDrag()).toEqual(expect.objectContaining({x: 250, y: 10}));
		fireEvent.pointerMove(window, {clientX: 101, clientY: 50});
		expect(getDrag()).toEqual(expect.objectContaining({x: 101, y: 50}));
	});

	it('includes where the tab would be dropped, if anywhere', () => {
		renderHook();
		press();
		findTabDropTargetMock.mockReturnValue({groupId: 5, index: 2});
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(getDrag()?.target).toEqual({groupId: 5, index: 2});
		findTabDropTargetMock.mockReturnValue(undefined);
		fireEvent.pointerMove(window, {clientX: 210, clientY: 300});
		expect(getDrag()?.target).toBeUndefined();
	});

	it('looks for where the tab would be dropped at the pointer', () => {
		renderHook({passageId: 'other-passage-id'});
		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(findTabDropTargetMock.mock.calls).toEqual([
			[200, 300, 'other-passage-id', undefined]
		]);
	});

	it("looks through the tab's own window if the tab is the only one in it", () => {
		renderHook({groupId: 9, single: true});
		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(findTabDropTargetMock.mock.calls).toEqual([
			[200, 300, 'mock-passage-id', 9]
		]);
	});

	describe('when the pointer is released', () => {
		it('calls the callback with the drag, then ends it', () => {
			const {onDrop} = renderHook();

			press();
			findTabDropTargetMock.mockReturnValue({groupId: 5, index: 2});
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			expect(onDrop).not.toHaveBeenCalled();
			fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
			expect(onDrop.mock.calls).toEqual([
				[
					{
						groupId: 3,
						passageId: 'mock-passage-id',
						single: false,
						target: {groupId: 5, index: 2},
						x: 200,
						y: 300
					}
				]
			]);
			expect(getDrag()).toBeUndefined();
		});

		it('calls the callback with no target if the tab was not over one', () => {
			const {onDrop} = renderHook();

			press();
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
			expect(onDrop).toHaveBeenCalledTimes(1);
			expect(onDrop.mock.calls[0][0].target).toBeUndefined();
		});

		it("doesn't call the callback if the pointer never moved far enough to start a drag", () => {
			const {onDrop} = renderHook();

			press();
			fireEvent.pointerMove(window, {clientX: 101, clientY: 51});
			fireEvent.pointerUp(window, {clientX: 101, clientY: 51});
			expect(onDrop).not.toHaveBeenCalled();
		});

		it("doesn't call the callback if the pointer never moved", () => {
			const {onDrop} = renderHook();

			press();
			fireEvent.pointerUp(window, {clientX: 100, clientY: 50});
			expect(onDrop).not.toHaveBeenCalled();
		});

		it('stops following the pointer', () => {
			const {onDrop} = renderHook();

			press();
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
			fireEvent.pointerMove(window, {clientX: 400, clientY: 400});
			fireEvent.pointerUp(window, {clientX: 400, clientY: 400});
			expect(getDrag()).toBeUndefined();
			expect(onDrop).toHaveBeenCalledTimes(1);
		});

		it('calls the most recent callback', () => {
			const first = jest.fn();
			const second = jest.fn();
			const {rerender} = render(<TestTab onDrop={first} />);

			press();
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			rerender(<TestTab onDrop={second} />);
			fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
			expect(first).not.toHaveBeenCalled();
			expect(second).toHaveBeenCalledTimes(1);
		});
	});

	describe.each([
		['the pointer is canceled', () => fireEvent.pointerCancel(window)],
		[
			'the Escape key is pressed',
			() => fireEvent.keyDown(window, {key: 'Escape'})
		]
	])('when %s', (_, cancel) => {
		it("ends the drag without calling the callback, even if the pointer's released later", () => {
			const {onDrop} = renderHook();

			press();
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			expect(getDrag()).not.toBeUndefined();
			cancel();
			expect(getDrag()).toBeUndefined();
			fireEvent.pointerMove(window, {clientX: 400, clientY: 400});
			expect(getDrag()).toBeUndefined();
			fireEvent.pointerUp(window, {clientX: 400, clientY: 400});
			expect(onDrop).not.toHaveBeenCalled();
		});

		it('removes the CSS class from the body', () => {
			renderHook();
			press();
			expect(document.body).toHaveClass('dragging-tab');
			cancel();
			expect(document.body).not.toHaveClass('dragging-tab');
		});
	});

	it("doesn't end the drag when other keys are pressed", () => {
		renderHook();
		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		fireEvent.keyDown(window, {key: 'a'});
		expect(getDrag()).not.toBeUndefined();
	});

	it('ends the drag if the mouse moves with no button down', () => {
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

		const {onDrop} = renderHook();

		press();
		mouseMove(1, 200, 300);
		expect(getDrag()).toEqual(expect.objectContaining({x: 200, y: 300}));
		mouseMove(0, 400, 400);
		expect(getDrag()).toBeUndefined();
		expect(document.body).not.toHaveClass('dragging-tab');
		fireEvent.pointerUp(window, {clientX: 400, clientY: 400});
		expect(onDrop).not.toHaveBeenCalled();
	});

	describe('the CSS class on the body', () => {
		it('is added for as long as the pointer is down', () => {
			// This is what keeps embedded frames from swallowing the pointer, so
			// it needs to be there before the pointer has moved at all.

			renderHook();
			expect(document.body).not.toHaveClass('dragging-tab');
			press();
			expect(document.body).toHaveClass('dragging-tab');
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			expect(document.body).toHaveClass('dragging-tab');
			fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
			expect(document.body).not.toHaveClass('dragging-tab');
		});

		it('is removed if the pointer is released without moving', () => {
			renderHook();
			press();
			fireEvent.pointerUp(window, {clientX: 100, clientY: 50});
			expect(document.body).not.toHaveClass('dragging-tab');
		});

		it("isn't added if the tab is the only one in its window", () => {
			// The window is being dragged too, and does the equivalent itself.

			renderHook({single: true});
			press();
			expect(document.body).not.toHaveClass('dragging-tab');
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			expect(document.body).not.toHaveClass('dragging-tab');
		});

		it('is removed if the component is unmounted mid-drag', () => {
			const errorSpy = jest.spyOn(console, 'error');
			const {onDrop, unmount} = renderHook();

			press();
			fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
			unmount();
			expect(document.body).not.toHaveClass('dragging-tab');

			// It should have stopped listening too, and not tried to update
			// itself.

			fireEvent.pointerMove(window, {clientX: 400, clientY: 400});
			fireEvent.pointerUp(window, {clientX: 400, clientY: 400});
			expect(onDrop).not.toHaveBeenCalled();
			expect(errorSpy).not.toHaveBeenCalled();
			errorSpy.mockRestore();
		});
	});

	it("doesn't start a drag if a non-primary mouse button is used", () => {
		const {onDrop} = renderHook();

		press(undefined, {button: 2});
		expect(document.body).not.toHaveClass('dragging-tab');
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(getDrag()).toBeUndefined();
		fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
		expect(onDrop).not.toHaveBeenCalled();
	});

	it('starts a drag when touch is used', () => {
		renderHook();
		press(undefined, {button: undefined, pointerType: 'touch'});
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(getDrag()).toEqual(expect.objectContaining({x: 200, y: 300}));
	});

	it("doesn't start a drag if the pointer is pressed on a button in the tab", () => {
		const {onDrop} = renderHook();

		fireEvent.pointerDown(screen.getByText('mock-button'), {
			button: 0,
			clientX: 100,
			clientY: 50,
			pointerType: 'mouse'
		});
		expect(document.body).not.toHaveClass('dragging-tab');
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		expect(getDrag()).toBeUndefined();
		fireEvent.pointerUp(window, {clientX: 200, clientY: 300});
		expect(onDrop).not.toHaveBeenCalled();
	});

	it('starts over if the pointer is pressed again mid-drag', () => {
		const {onDrop} = renderHook();

		press();
		fireEvent.pointerMove(window, {clientX: 200, clientY: 300});
		press({clientX: 500, clientY: 500});
		expect(getDrag()).toBeUndefined();

		// Movement is now measured from the second press.

		fireEvent.pointerMove(window, {clientX: 502, clientY: 502});
		expect(getDrag()).toBeUndefined();
		fireEvent.pointerMove(window, {clientX: 510, clientY: 510});
		fireEvent.pointerUp(window, {clientX: 510, clientY: 510});
		expect(onDrop).toHaveBeenCalledTimes(1);
		expect(onDrop.mock.calls[0][0]).toEqual(
			expect.objectContaining({x: 510, y: 510})
		);
	});
});
