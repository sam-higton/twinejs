import {
	createEvent,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Passage} from '../../../store/stories';
import {fakePassage} from '../../../test-util';
import {
	passageTabId,
	passageTabPanelId,
	PassageTabs,
	PassageTabsProps
} from '../passage-tabs';

jest.mock('../../../components/tag/tag-grid');
jest.mock('../../../components/visible-whitespace/visible-whitespace');

describe('passageTabId and passageTabPanelId', () => {
	it('return different IDs for the same passage', () => {
		expect(passageTabId('a')).not.toBe(passageTabPanelId('a'));
	});

	it('return different IDs for different passages', () => {
		expect(passageTabId('a')).not.toBe(passageTabId('b'));
		expect(passageTabPanelId('a')).not.toBe(passageTabPanelId('b'));
	});
});

describe('<PassageTabs>', () => {
	// jsdom doesn't implement CSS.escape().

	const hadCss = 'CSS' in window;

	beforeAll(() => {
		if (!hadCss) {
			(window as any).CSS = {escape: (value: string) => value};
		}
	});

	afterAll(() => {
		if (!hadCss) {
			delete (window as any).CSS;
		}
	});

	function fakePassages(...ids: string[]): Passage[] {
		return ids.map(id =>
			fakePassage({id, name: `mock-passage-name-${id}`, tags: [`tag-${id}`]})
		);
	}

	function renderComponent(props?: Partial<PassageTabsProps>) {
		const passages = props?.passages ?? fakePassages('a', 'b', 'c');
		const onClose = props?.onClose ?? jest.fn();
		const onSelect = props?.onSelect ?? jest.fn();
		const onTabPointerDown = props?.onTabPointerDown ?? jest.fn();

		return {
			onClose: onClose as jest.Mock,
			onSelect: onSelect as jest.Mock,
			onTabPointerDown: onTabPointerDown as jest.Mock,
			passages,
			...render(
				<PassageTabs
					groupId={1}
					onClose={onClose}
					onSelect={onSelect}
					onTabPointerDown={onTabPointerDown}
					passages={passages}
					selectedId={passages[0].id}
					tagColors={{}}
					{...props}
				/>
			)
		};
	}

	function getTab(passageId: string) {
		return screen.getByRole('tab', {
			name: `tag-${passageId} mock-passage-name-${passageId}`
		});
	}

	// The element around a tab and its close button.

	function getTabContainer(passageId: string) {
		// eslint-disable-next-line testing-library/no-node-access
		return getTab(passageId).parentElement!;
	}

	// Close buttons are hidden from assistive technology. See below.

	function getCloseButton(passageId: string) {
		return within(getTabContainer(passageId)).getByRole('button', {
			hidden: true
		});
	}

	function middleClick(el: HTMLElement, button = 1) {
		fireEvent(
			el,
			new MouseEvent('auxclick', {button, bubbles: true, cancelable: true})
		);
	}

	it('displays a list of tabs with a label', () => {
		renderComponent();
		expect(
			screen.getByRole('tablist', {name: 'dialogs.passageEdit.tabs'})
		).toBeInTheDocument();
	});

	it('displays a tab for every passage, in order', () => {
		renderComponent({passages: fakePassages('c', 'a', 'b')});
		expect(screen.getAllByRole('tab').map(tab => tab.id)).toEqual([
			passageTabId('c'),
			passageTabId('a'),
			passageTabId('b')
		]);
	});

	it("displays each passage's name with whitespace visible, and its tags", () => {
		renderComponent();

		for (const id of ['a', 'b', 'c']) {
			expect(
				within(getTab(id)).getByTestId('mock-visible-whitespace')
			).toHaveTextContent(`mock-passage-name-${id}`);
			expect(within(getTab(id)).getByTestId('mock-tag-grid')).toHaveTextContent(
				`tag-${id}`
			);
		}
	});

	it('connects each tab with the panel it controls', () => {
		renderComponent();

		for (const id of ['a', 'b', 'c']) {
			expect(getTab(id)).toHaveAttribute('id', passageTabId(id));
			expect(getTab(id)).toHaveAttribute(
				'aria-controls',
				passageTabPanelId(id)
			);
		}
	});

	it('marks only the tab of the selected passage as selected', () => {
		renderComponent({selectedId: 'b'});
		expect(getTab('a')).toHaveAttribute('aria-selected', 'false');
		expect(getTab('b')).toHaveAttribute('aria-selected', 'true');
		expect(getTab('c')).toHaveAttribute('aria-selected', 'false');
		expect(getTabContainer('a')).not.toHaveClass('selected');
		expect(getTabContainer('b')).toHaveClass('selected');
		expect(getTabContainer('c')).not.toHaveClass('selected');
	});

	it('only puts the selected tab in the tab order', () => {
		renderComponent({selectedId: 'b'});
		expect(getTab('a')).toHaveAttribute('tabindex', '-1');
		expect(getTab('b')).toHaveAttribute('tabindex', '0');
		expect(getTab('c')).toHaveAttribute('tabindex', '-1');
	});

	it('marks the tabs and each tab so that a dragged tab can be dropped on them', () => {
		renderComponent({groupId: 7});
		expect(screen.getByRole('tablist').dataset.passageTabs).toBe('7');

		for (const id of ['a', 'b', 'c']) {
			expect(getTabContainer(id).dataset.passageTab).toBe(id);
		}
	});

	describe('when a tab is clicked', () => {
		it('calls the onSelect prop with its passage', () => {
			const {onSelect, passages} = renderComponent();

			expect(onSelect).not.toHaveBeenCalled();
			fireEvent.click(getTab('b'));
			expect(onSelect.mock.calls).toEqual([[passages[1]]]);
		});

		it('calls the onSelect prop even if the tab is already selected', () => {
			const {onSelect, passages} = renderComponent();

			fireEvent.click(getTab('a'));
			expect(onSelect.mock.calls).toEqual([[passages[0]]]);
		});

		it("doesn't call the onClose prop", () => {
			const {onClose} = renderComponent();

			fireEvent.click(getTab('b'));
			expect(onClose).not.toHaveBeenCalled();
		});
	});

	describe('when the pointer is pressed on a tab', () => {
		it('calls the onTabPointerDown prop with the event and its passage', () => {
			// React reuses event objects, so we need to look at the event while
			// it's being handled.

			const seen: Record<string, unknown>[] = [];
			const {onTabPointerDown, passages} = renderComponent({
				onTabPointerDown: jest.fn((event: React.PointerEvent) =>
					seen.push({
						clientX: event.clientX,
						clientY: event.clientY,
						type: event.type
					})
				)
			});

			fireEvent.pointerDown(getTab('b'), {clientX: 12, clientY: 34});
			expect(seen).toEqual([{clientX: 12, clientY: 34, type: 'pointerdown'}]);
			expect(onTabPointerDown.mock.calls[0][1]).toBe(passages[1]);
		});

		it('calls the onTabPointerDown prop when it is pressed on the close button too', () => {
			// It's up to the caller to decide whether that starts a drag.

			const {onTabPointerDown, passages} = renderComponent();

			fireEvent.pointerDown(getCloseButton('b'));
			expect(onTabPointerDown).toHaveBeenCalledTimes(1);
			expect(onTabPointerDown.mock.calls[0][1]).toBe(passages[1]);
		});
	});

	describe('close buttons', () => {
		it('are displayed on every tab when there is more than one', () => {
			renderComponent();

			for (const id of ['a', 'b', 'c']) {
				expect(getCloseButton(id)).toBeInTheDocument();
				expect(getCloseButton(id)).toHaveAttribute('title', 'common.close');
				expect(getCloseButton(id)).toHaveAttribute(
					'aria-label',
					'dialogs.passageEdit.closeTab'
				);
			}
		});

		it("aren't part of the tab itself", () => {
			renderComponent();
			expect(getTab('a')).not.toContainElement(getCloseButton('a'));
		});

		it("are hidden from assistive technology, because a list of tabs can't contain buttons", () => {
			renderComponent();
			expect(screen.queryByRole('button')).not.toBeInTheDocument();
			expect(screen.getAllByRole('button', {hidden: true})).toHaveLength(3);
		});

		it("aren't in the tab order", () => {
			renderComponent();

			for (const id of ['a', 'b', 'c']) {
				expect(getCloseButton(id)).toHaveAttribute('tabindex', '-1');
			}
		});

		it('call the onClose prop with their passage when clicked', () => {
			const {onClose, onSelect, passages} = renderComponent();

			fireEvent.click(getCloseButton('b'));
			expect(onClose.mock.calls).toEqual([[passages[1]]]);
			expect(onSelect).not.toHaveBeenCalled();
		});

		it("aren't displayed when there is only one tab", () => {
			// The window's close button does the same thing.

			renderComponent({passages: fakePassages('a')});
			expect(
				screen.queryByRole('button', {hidden: true})
			).not.toBeInTheDocument();
		});
	});

	describe('when a tab is clicked with the middle mouse button', () => {
		it('calls the onClose prop with its passage', () => {
			const {onClose, onSelect, passages} = renderComponent();

			middleClick(getTabContainer('c'));
			expect(onClose.mock.calls).toEqual([[passages[2]]]);
			expect(onSelect).not.toHaveBeenCalled();
		});

		it('calls the onClose prop when the click is on the label', () => {
			const {onClose, passages} = renderComponent();

			middleClick(getTab('c'));
			expect(onClose.mock.calls).toEqual([[passages[2]]]);
		});

		it("doesn't call the onClose prop for other buttons", () => {
			const {onClose} = renderComponent();

			middleClick(getTabContainer('c'), 2);
			expect(onClose).not.toHaveBeenCalled();
		});
	});

	it("doesn't let pressing the mouse on a tab move the keyboard focus to it", () => {
		renderComponent();

		const event = createEvent.mouseDown(getTab('b'));

		fireEvent(getTab('b'), event);
		expect(event.defaultPrevented).toBe(true);
	});

	it("doesn't close a tab when the Delete key is pressed on it", () => {
		// That key deletes the passages selected in the story map, and the two
		// shouldn't be confused. The Escape key closes a tab instead.

		const {onClose} = renderComponent();

		fireEvent.keyDown(getTab('b'), {key: 'Delete'});
		fireEvent.keyDown(getTab('b'), {key: 'Backspace'});
		expect(onClose).not.toHaveBeenCalled();
	});

	describe('when an arrow key is pressed on a tab', () => {
		it.each([
			['ArrowRight', 'a', 'b'],
			['ArrowRight', 'b', 'c'],
			['ArrowLeft', 'c', 'b'],
			['ArrowLeft', 'b', 'a']
		])(
			'selects and focuses the tab beside it (%s on %s goes to %s)',
			(key, from, to) => {
				const {onSelect, passages} = renderComponent({selectedId: from});

				getTab(from).focus();
				fireEvent.keyDown(getTab(from), {key});
				expect(onSelect.mock.calls).toEqual([
					[passages.find(({id}) => id === to)]
				]);
				expect(getTab(to)).toHaveFocus();
			}
		);

		it.each([
			['ArrowRight', 'c', 'a'],
			['ArrowLeft', 'a', 'c']
		])('wraps around at the ends (%s on %s goes to %s)', (key, from, to) => {
			const {onSelect, passages} = renderComponent({selectedId: from});

			fireEvent.keyDown(getTab(from), {key});
			expect(onSelect.mock.calls).toEqual([
				[passages.find(({id}) => id === to)]
			]);
			expect(getTab(to)).toHaveFocus();
		});

		it('prevents the default action of the key', () => {
			renderComponent();

			const event = createEvent.keyDown(getTab('a'), {key: 'ArrowRight'});

			fireEvent(getTab('a'), event);
			expect(event.defaultPrevented).toBe(true);
		});

		it('only focuses a tab in its own list', () => {
			const passages = fakePassages('a', 'b');
			const props = {
				passages,
				onClose: jest.fn(),
				onSelect: jest.fn(),
				onTabPointerDown: jest.fn(),
				selectedId: 'a',
				tagColors: {}
			};

			render(
				<>
					<div data-testid="first">
						<PassageTabs groupId={1} {...props} />
					</div>
					<div data-testid="second">
						<PassageTabs groupId={2} {...props} />
					</div>
				</>
			);

			const secondTabs = within(screen.getByTestId('second')).getAllByRole(
				'tab'
			);

			fireEvent.keyDown(secondTabs[0], {key: 'ArrowRight'});
			expect(secondTabs[1]).toHaveFocus();
		});

		it('selects the same tab when there is only one', () => {
			const {onSelect, passages} = renderComponent({
				passages: fakePassages('a')
			});

			fireEvent.keyDown(getTab('a'), {key: 'ArrowRight'});
			expect(onSelect.mock.calls).toEqual([[passages[0]]]);
		});
	});

	it('does nothing when other keys are pressed on a tab', () => {
		const {onClose, onSelect} = renderComponent();

		for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'a', 'Escape']) {
			const event = createEvent.keyDown(getTab('a'), {key});

			fireEvent(getTab('a'), event);
			expect(event.defaultPrevented).toBe(false);
		}

		expect(onClose).not.toHaveBeenCalled();
		expect(onSelect).not.toHaveBeenCalled();
	});

	describe('dragging the window by a tab', () => {
		it('is prevented when there is more than one tab, because the tab itself can be dragged', () => {
			renderComponent();

			for (const id of ['a', 'b', 'c']) {
				expect(getTabContainer(id).dataset.windowDrag).toBe('none');
			}
		});

		it('is allowed when there is only one tab', () => {
			renderComponent({passages: fakePassages('a')});
			expect(getTabContainer('a').dataset.windowDrag).toBeUndefined();
		});
	});

	describe('when a tab is being dragged', () => {
		function tabsWithClass(className: string) {
			return ['a', 'b', 'c'].filter(id =>
				getTabContainer(id).classList.contains(className)
			);
		}

		it("doesn't mark any tab if nothing is being dragged", () => {
			renderComponent();
			expect(tabsWithClass('dragging')).toEqual([]);
			expect(tabsWithClass('drop-before')).toEqual([]);
			expect(tabsWithClass('drop-after')).toEqual([]);
		});

		it('marks the tab being dragged', () => {
			renderComponent({draggedId: 'b'});
			expect(tabsWithClass('dragging')).toEqual(['b']);
			expect(tabsWithClass('drop-before')).toEqual([]);
			expect(tabsWithClass('drop-after')).toEqual([]);
		});

		it("doesn't mark any tab if the one being dragged belongs to other tabs", () => {
			renderComponent({draggedId: 'nonexistent'});
			expect(tabsWithClass('dragging')).toEqual([]);
		});

		describe('from other tabs', () => {
			it.each([
				[0, 'a'],
				[1, 'b'],
				[2, 'c']
			])(
				'marks where it would be dropped at position %d as before tab %s',
				(dropIndex, id) => {
					renderComponent({dropIndex});
					expect(tabsWithClass('drop-before')).toEqual([id]);
					expect(tabsWithClass('drop-after')).toEqual([]);
				}
			);

			it.each([[3], [99]])(
				'marks where it would be dropped at position %d as after the last tab',
				dropIndex => {
					renderComponent({dropIndex});
					expect(tabsWithClass('drop-before')).toEqual([]);
					expect(tabsWithClass('drop-after')).toEqual(['c']);
				}
			);
		});

		describe('within these tabs', () => {
			// The position doesn't count the tab being dragged.

			it.each([
				['a', 0, 'b'],
				['a', 1, 'c'],
				['b', 0, 'a'],
				['b', 1, 'c'],
				['c', 0, 'a'],
				['c', 1, 'b']
			])(
				'marks where tab %s would be dropped at position %d as before tab %s',
				(draggedId, dropIndex, id) => {
					renderComponent({draggedId, dropIndex});
					expect(tabsWithClass('drop-before')).toEqual([id]);
					expect(tabsWithClass('drop-after')).toEqual([]);
				}
			);

			it.each([
				['a', 'c'],
				['b', 'c'],
				['c', 'b']
			])(
				'marks where tab %s would be dropped last as after tab %s',
				(draggedId, id) => {
					renderComponent({draggedId, dropIndex: 2});
					expect(tabsWithClass('drop-before')).toEqual([]);
					expect(tabsWithClass('drop-after')).toEqual([id]);
				}
			);
		});
	});

	it('is accessible', async () => {
		// The tabs' panels have to exist for aria-controls to be valid.

		const passages = fakePassages('a', 'b', 'c');
		const {container} = render(
			<>
				<PassageTabs
					groupId={1}
					onClose={jest.fn()}
					onSelect={jest.fn()}
					onTabPointerDown={jest.fn()}
					passages={passages}
					selectedId="a"
					tagColors={{}}
				/>
				{passages.map(({id}) => (
					<div
						aria-labelledby={passageTabId(id)}
						hidden={id !== 'a'}
						id={passageTabPanelId(id)}
						key={id}
						role="tabpanel"
					/>
				))}
			</>
		);

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible with one tab', async () => {
		const {container} = render(
			<>
				<PassageTabs
					groupId={1}
					onClose={jest.fn()}
					onSelect={jest.fn()}
					onTabPointerDown={jest.fn()}
					passages={fakePassages('a')}
					selectedId="a"
					tagColors={{}}
				/>
				<div
					aria-labelledby={passageTabId('a')}
					id={passageTabPanelId('a')}
					role="tabpanel"
				/>
			</>
		);

		expect(await axe(container)).toHaveNoViolations();
	});
});
