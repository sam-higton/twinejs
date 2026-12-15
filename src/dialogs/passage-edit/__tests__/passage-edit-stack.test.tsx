import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import useThunkReducer, {Thunk} from 'react-hook-thunk-reducer';
import {Story, useStoriesContext} from '../../../store/stories';
import {
	FakeStateProvider,
	FakeStateProviderProps,
	fakeStory
} from '../../../test-util';
import {
	addPassageEditors,
	DialogsContext,
	DialogsContextProps,
	isFloatingDialog
} from '../../context';
import {reducer} from '../../context/reducer';
import {DialogsAction, DialogsState} from '../../dialogs.types';
import {PassageEditGroup, PassageEditLayout} from '../passage-edit-groups';
import {PassageEditStack, PassageEditStackProps} from '../passage-edit-stack';
import {passageTabId, passageTabPanelId} from '../passage-tabs';
import {findTabDropTarget} from '../tab-drop-target';

jest.mock('../passage-edit-contents');
jest.mock('../tab-drop-target', () => ({
	...jest.requireActual('../tab-drop-target'),
	findTabDropTarget: jest.fn()
}));
jest.mock('../../../components/tag/tag-grid');
jest.mock('../../../components/visible-whitespace/visible-whitespace');

const findTabDropTargetMock = findTabDropTarget as jest.Mock;

type LayoutProps = Pick<
	PassageEditStackProps,
	'activeGroupId' | 'groups' | 'passageIds'
>;

const TestPassageEditStack: React.FC<
	Partial<PassageEditStackProps>
> = props => {
	const {stories} = useStoriesContext();

	return (
		<div data-testid="passage-edit-stack">
			<PassageEditStack
				collapsed={false}
				onChangeCollapsed={jest.fn()}
				onChangeHighlighted={jest.fn()}
				onChangeMaximized={jest.fn()}
				onChangeProps={jest.fn()}
				onClose={jest.fn()}
				passageIds={stories[0].passages.map(({id}) => id)}
				storyId={stories[0].id}
				{...props}
			/>
		</div>
	);
};

// What the tests can see of the dialogs the stack below is part of.

interface DialogsHandle {
	dialogs: DialogsState;
	dispatch: (
		action: DialogsAction | Thunk<DialogsState, DialogsAction>
	) => void;
}

interface TestDialogsProps {
	handle: DialogsHandle;
	initialDialogs: DialogsState;
	onClose: () => void;
}

/**
 * Renders a stack the way it's used in the app: as a dialog whose props are
 * kept in the dialogs context, and are changed by actions the stack
 * dispatches.
 */
const TestDialogs: React.FC<TestDialogsProps> = props => {
	const {handle, initialDialogs, onClose} = props;
	const [dialogs, dispatch] = useThunkReducer(reducer, initialDialogs);
	const index = dialogs.findIndex(
		({component}) => component === PassageEditStack
	);

	handle.dialogs = dialogs;
	handle.dispatch = dispatch;

	return (
		<DialogsContext.Provider value={{dialogs, dispatch}}>
			{index === -1 ? (
				<div data-testid="stack-closed" />
			) : (
				<PassageEditStack
					collapsed={false}
					onChangeCollapsed={jest.fn()}
					onChangeHighlighted={jest.fn()}
					onChangeMaximized={jest.fn()}
					{...(dialogs[index].props as LayoutProps & {storyId: string})}
					onChangeProps={props =>
						dispatch({index, props, type: 'setDialogProps'})
					}
					onClose={() => {
						onClose();
						dispatch({index, type: 'removeDialog'});
					}}
				/>
			)}
		</DialogsContext.Provider>
	);
};

describe('<PassageEditStack>', () => {
	// jsdom doesn't implement CSS.escape(), which is used to move focus between
	// tabs.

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

	beforeEach(() => findTabDropTargetMock.mockReturnValue(undefined));

	afterEach(() => {
		findTabDropTargetMock.mockReset();
		document.body.classList.remove('dragging-tab', 'dragging-window');
	});

	/**
	 * Renders a stack with props that don't change unless the test renders it
	 * again. Actions it dispatches go nowhere.
	 */
	function renderComponent(
		stateContext?: FakeStateProviderProps,
		dialogContext?: Partial<DialogsContextProps>,
		props?: Partial<PassageEditStackProps>
	) {
		const onChangeProps = jest.fn();
		const onClose = jest.fn();

		return {
			onChangeProps,
			onClose,
			...render(
				<FakeStateProvider {...stateContext}>
					<DialogsContext.Provider
						value={{
							dialogs: [],
							dispatch: jest.fn(),
							...dialogContext
						}}
					>
						<TestPassageEditStack
							{...props}
							onChangeProps={onChangeProps}
							onClose={onClose}
						/>
					</DialogsContext.Provider>
				</FakeStateProvider>
			)
		};
	}

	/**
	 * Renders a stack as a dialog in a working dialogs context, so that what it
	 * dispatches changes its props.
	 */
	function renderInDialogs(
		story: Story,
		props?: Partial<LayoutProps>,
		stateContext?: FakeStateProviderProps
	) {
		const handle: DialogsHandle = {dialogs: [], dispatch: () => {}};
		const onClose = jest.fn();
		const result = render(
			<FakeStateProvider stories={[story]} {...stateContext}>
				<TestDialogs
					handle={handle}
					initialDialogs={[
						{
							collapsed: false,
							component: PassageEditStack,
							highlighted: false,
							maximized: false,
							props: {
								passageIds: story.passages.map(({id}) => id),
								storyId: story.id,
								...props
							}
						}
					]}
					onClose={onClose}
				/>
			</FakeStateProvider>
		);

		return {
			handle,
			onClose,
			/**
			 * How passages are currently arranged, as the stack's props have it.
			 */
			layout(): PassageEditLayout {
				const {activeGroupId, groups, passageIds} =
					handle.dialogs.find(({component}) => component === PassageEditStack)
						?.props ?? {};

				return {activeGroupId, groups, passageIds};
			},
			...result
		};
	}

	// Creates a story whose passages have predictable names and IDs. Editors
	// are rendered in order of passage ID, so tests need to control them.

	function fakeStoryWithIds(...ids: string[]) {
		const story = fakeStory(ids.length);

		ids.forEach((id, index) => {
			story.passages[index].id = id;
			story.passages[index].name = `mock-passage-name-${id}`;
			story.passages[index].tags = [];
		});
		return story;
	}

	function group(id: number, ...passageIds: string[]): PassageEditGroup {
		return {id, passageIds};
	}

	/**
	 * Gets the window whose selected tab is for a passage.
	 */
	function getWindow(passageId: string) {
		return screen.getByRole('dialog', {name: `mock-passage-name-${passageId}`});
	}

	function getTab(passageId: string) {
		// The name of a tab begins with the passage's tags, if it has any.

		return screen.getByRole('tab', {
			name: new RegExp(`mock-passage-name-${passageId}$`)
		});
	}

	// The element around a tab and its close button.

	function getTabContainer(passageId: string) {
		// eslint-disable-next-line testing-library/no-node-access
		return getTab(passageId).parentElement!;
	}

	function getContents(passageId: string) {
		return screen.getByTestId(
			new RegExp(`^mock-passage-edit-contents-.*-${passageId}$`)
		);
	}

	function getPanel(passageId: string) {
		// eslint-disable-next-line testing-library/no-node-access
		return getContents(passageId).parentElement!;
	}

	function getLayer() {
		// eslint-disable-next-line testing-library/no-node-access
		return document.querySelector<HTMLElement>(
			'.window-layer.passage-edit-stack'
		)!;
	}

	function queryGhost() {
		// eslint-disable-next-line testing-library/no-node-access
		return document.querySelector<HTMLElement>('.passage-tab-ghost');
	}

	/**
	 * IDs of the passages that have tabs in a window, in order.
	 */
	function tabsIn(passageWindow: HTMLElement) {
		return within(passageWindow)
			.getAllByRole('tab')
			.map(tab => tab.id.replace(passageTabId(''), ''));
	}

	function selectedTabs() {
		return screen
			.getAllByRole('tab')
			.filter(tab => tab.getAttribute('aria-selected') === 'true')
			.map(tab => tab.id.replace(passageTabId(''), ''));
	}

	function zIndex(passageId: string) {
		return parseInt(getWindow(passageId).style.zIndex);
	}

	function press(element: HTMLElement, clientX: number, clientY: number) {
		fireEvent.pointerDown(element, {
			clientX,
			clientY,
			button: 0,
			pointerType: 'mouse'
		});
	}

	it('is a floating dialog', () => {
		expect(PassageEditStack.floating).toBe(true);
		expect(isFloatingDialog({component: PassageEditStack})).toBe(true);
	});

	describe('windows and tabs', () => {
		it('displays one window with a tab for every passage if passages are not grouped', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]});

			const passageWindow = screen.getByRole('dialog');

			expect(passageWindow).toHaveClass('window-card');
			expect(passageWindow).toHaveClass('passage-edit-window');
			expect(tabsIn(passageWindow)).toEqual(['a', 'b', 'c']);

			for (const passage of story.passages) {
				expect(
					within(passageWindow).getByTestId(
						`mock-passage-edit-contents-${story.id}-${passage.id}`
					)
				).toBeInTheDocument();
			}
		});

		it('displays a window for every group, with a tab for each of its passages in order', () => {
			const story = fakeStoryWithIds('a', 'b', 'c', 'd');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'c', 'a'), group(1, 'b'), group(2, 'd')],
				passageIds: ['a', 'b', 'c', 'd']
			});
			expect(screen.getAllByRole('dialog')).toHaveLength(3);
			expect(tabsIn(getWindow('a'))).toEqual(['c', 'a']);
			expect(tabsIn(getWindow('b'))).toEqual(['b']);
			expect(tabsIn(getWindow('d'))).toEqual(['d']);
			expect(getWindow('a')).toContainElement(getContents('a'));
			expect(getWindow('a')).toContainElement(getContents('c'));
			expect(getWindow('b')).toContainElement(getContents('b'));
			expect(getWindow('d')).toContainElement(getContents('d'));
		});

		it('adds passages that are not in a group as tabs in the active window', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				activeGroupId: 1,
				groups: [group(0, 'a'), group(1, 'b')],
				passageIds: ['c', 'a', 'b']
			});
			expect(screen.getAllByRole('dialog')).toHaveLength(2);
			expect(tabsIn(getWindow('a'))).toEqual(['a']);
			expect(tabsIn(getWindow('c'))).toEqual(['b', 'c']);
		});

		it('puts windows in a layer', () => {
			const story = fakeStoryWithIds('a', 'b');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a'), group(1, 'b')]
			});
			expect(getLayer()).toBeInTheDocument();
			expect(screen.getAllByRole('dialog')).toHaveLength(2);

			for (const passageWindow of screen.getAllByRole('dialog')) {
				expect(passageWindow.parentElement).toBe(getLayer());
			}
		});

		it('selects the tab of the most recently used passage in each window', () => {
			const story = fakeStoryWithIds('a', 'b', 'c', 'd', 'e');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b', 'c'), group(1, 'd', 'e')],
				passageIds: ['e', 'b', 'a', 'd', 'c']
			});
			expect(selectedTabs()).toEqual(['b', 'e']);
		});

		it('names each window after the passage whose tab is selected', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['b', 'c', 'a']
			});
			expect(
				screen
					.getAllByRole('dialog')
					.map(passageWindow => passageWindow.getAttribute('aria-label'))
			).toEqual(['mock-passage-name-b', 'mock-passage-name-c']);
		});

		it('shows only the editor for the selected tab, but keeps the others around', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['b', 'c', 'a']
			});
			expect(getPanel('a')).not.toBeVisible();
			expect(getPanel('b')).toBeVisible();
			expect(getPanel('c')).toBeVisible();
			expect(getContents('a').dataset.visible).toBe('false');
			expect(getContents('b').dataset.visible).toBe('true');
			expect(getContents('c').dataset.visible).toBe('true');
		});

		it('connects each tab with the panel that contains its editor', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')]
			});

			for (const id of ['a', 'b', 'c']) {
				expect(getPanel(id)).toHaveAttribute('role', 'tabpanel');
				expect(getPanel(id)).toHaveAttribute('id', passageTabPanelId(id));
				expect(getPanel(id)).toHaveAttribute(
					'aria-labelledby',
					passageTabId(id)
				);
				expect(getTab(id)).toHaveAttribute('id', passageTabId(id));
				expect(getTab(id)).toHaveAttribute(
					'aria-controls',
					passageTabPanelId(id)
				);
			}
		});

		it('marks the tabs of each window with its group so that tabs can be dropped there', () => {
			const story = fakeStoryWithIds('a', 'b');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(3, 'a'), group(8, 'b')]
			});
			expect(
				within(getWindow('a')).getByRole('tablist').dataset.passageTabs
			).toBe('3');
			expect(
				within(getWindow('b')).getByRole('tablist').dataset.passageTabs
			).toBe('8');
		});

		it('makes every passage editable, not just the first one', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')]
			});

			for (const id of ['a', 'b', 'c']) {
				expect(getContents(id).dataset.disabled).toBeUndefined();
			}
		});

		it('gives every window snap, maximize, and close buttons', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')]
			});

			for (const passageWindow of screen.getAllByRole('dialog')) {
				expect(
					within(passageWindow).getByLabelText('components.windowCard.snapLeft')
				).toBeInTheDocument();
				expect(
					within(passageWindow).getByLabelText(
						'components.windowCard.snapRight'
					)
				).toBeInTheDocument();
				expect(
					within(passageWindow).getByLabelText('common.maximize')
				).toBeInTheDocument();
				expect(
					within(passageWindow).getByLabelText('common.close')
				).toBeInTheDocument();
			}
		});

		it('displays a tag grid in each tab', () => {
			const story = fakeStoryWithIds('a', 'b');

			story.passages[0].tags = ['tag-1'];
			story.passages[1].tags = ['tag-2', 'tag-3'];
			renderComponent({stories: [story]});
			expect(screen.getAllByTestId('mock-tag-grid')).toHaveLength(2);
			expect(
				within(getTabContainer('a')).getByTestId('mock-tag-grid')
			).toHaveTextContent('tag-1');
			expect(
				within(getTabContainer('b')).getByTestId('mock-tag-grid')
			).toHaveTextContent('tag-2 tag-3');
		});

		it('makes whitespace visible in passage names in tabs', () => {
			const story = fakeStoryWithIds('a', 'b');

			renderComponent({stories: [story]});
			expect(screen.getAllByTestId('mock-visible-whitespace')).toHaveLength(2);
			expect(
				within(getTab('a')).getByTestId('mock-visible-whitespace')
			).toHaveTextContent('mock-passage-name-a');
			expect(
				within(getTab('b')).getByTestId('mock-visible-whitespace')
			).toHaveTextContent('mock-passage-name-b');
		});

		it("doesn't display a dragged tab unless one is being dragged", () => {
			renderComponent();
			expect(queryGhost()).not.toBeInTheDocument();
		});
	});

	describe('order', () => {
		it('renders windows in order of group ID, regardless of the order of groups or passages', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(2, 'a'), group(0, 'b'), group(1, 'c')],
				passageIds: ['c', 'a', 'b']
			});
			expect(
				screen
					.getAllByRole('dialog')
					.map(passageWindow => passageWindow.getAttribute('aria-label'))
			).toEqual([
				'mock-passage-name-b',
				'mock-passage-name-c',
				'mock-passage-name-a'
			]);
		});

		it('renders the editors in a window in order of passage ID, regardless of the order of tabs', () => {
			const story = fakeStoryWithIds('b', 'c', 'a');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'c', 'a', 'b')],
				passageIds: ['b', 'c', 'a']
			});
			expect(tabsIn(screen.getByRole('dialog'))).toEqual(['c', 'a', 'b']);
			expect(
				screen
					.getAllByTestId(/^mock-passage-edit-contents-/)
					.map(contents => contents.dataset.testid)
			).toEqual(
				['a', 'b', 'c'].map(
					id => `mock-passage-edit-contents-${story.id}-${id}`
				)
			);
		});

		it("doesn't move windows or editors in the DOM when tabs are used or rearranged", () => {
			const story = fakeStoryWithIds('a', 'b', 'c', 'd');
			const {rerender} = renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b', 'c'), group(1, 'd')],
				passageIds: ['a', 'b', 'c', 'd']
			});
			const windowsBefore = screen.getAllByRole('dialog');
			const contentsBefore = screen.getAllByTestId(
				/^mock-passage-edit-contents-/
			);

			rerender(
				<FakeStateProvider stories={[story]}>
					<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
						<TestPassageEditStack
							activeGroupId={1}
							groups={[group(1, 'd'), group(0, 'c', 'b', 'a')]}
							passageIds={['d', 'c', 'b', 'a']}
						/>
					</DialogsContext.Provider>
				</FakeStateProvider>
			);

			const windowsAfter = screen.getAllByRole('dialog');
			const contentsAfter = screen.getAllByTestId(
				/^mock-passage-edit-contents-/
			);

			expect(windowsAfter).toHaveLength(2);
			windowsAfter.forEach((passageWindow, index) =>
				expect(passageWindow).toBe(windowsBefore[index])
			);
			expect(contentsAfter).toHaveLength(4);
			contentsAfter.forEach((contents, index) =>
				expect(contents).toBe(contentsBefore[index])
			);
			expect(tabsIn(windowsAfter[0])).toEqual(['c', 'b', 'a']);
		});

		it('puts the window for the active group in front of the others', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				activeGroupId: 1,
				groups: [group(0, 'a'), group(1, 'b'), group(2, 'c')],
				passageIds: ['a', 'b', 'c']
			});
			expect(zIndex('b')).toBeGreaterThan(zIndex('a'));
			expect(zIndex('b')).toBeGreaterThan(zIndex('c'));
		});

		it('puts the window with the most recently used passage in front if no group is active', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a'), group(1, 'b'), group(2, 'c')],
				passageIds: ['b', 'c', 'a']
			});
			expect(zIndex('b')).toBeGreaterThan(zIndex('a'));
			expect(zIndex('b')).toBeGreaterThan(zIndex('c'));
		});

		it('brings a window to the front when its group becomes the active one', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const groups = [group(0, 'a'), group(1, 'b'), group(2, 'c')];
			const {rerender} = renderComponent({stories: [story]}, undefined, {
				groups,
				activeGroupId: 0
			});

			expect(zIndex('a')).toBeGreaterThan(zIndex('c'));
			rerender(
				<FakeStateProvider stories={[story]}>
					<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
						<TestPassageEditStack activeGroupId={2} groups={groups} />
					</DialogsContext.Provider>
				</FakeStateProvider>
			);
			expect(zIndex('c')).toBeGreaterThan(zIndex('a'));
			expect(zIndex('c')).toBeGreaterThan(zIndex('b'));
		});
	});

	describe('window placement', () => {
		// jsdom doesn't do layout, so windows think the space they have is the
		// size of the jsdom window.

		const bounds = {height: window.innerHeight, width: window.innerWidth};

		it('places a window at the right side of the page, sized using the dialogWidth pref', () => {
			const story = fakeStoryWithIds('a');

			renderComponent({prefs: {dialogWidth: 300}, stories: [story]});
			expect(getWindow('a')).toHaveClass('mode-floating');
			expect(getWindow('a').style).toMatchObject({
				height: `${bounds.height}px`,
				left: `${bounds.width - 300}px`,
				top: '0px',
				width: '300px'
			});
		});

		it("cascades windows so they don't completely cover each other", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				undefined,
				{
					groups: [group(0, 'a'), group(1, 'b'), group(2, 'c')],
					passageIds: ['b', 'a', 'c']
				}
			);
			expect(getWindow('a').style).toMatchObject({
				height: `${bounds.height}px`,
				left: `${bounds.width - 300}px`,
				top: '0px'
			});
			expect(getWindow('b').style).toMatchObject({
				height: `${bounds.height - 40}px`,
				left: `${bounds.width - 340}px`,
				top: '40px'
			});
			expect(getWindow('c').style).toMatchObject({
				height: `${bounds.height - 80}px`,
				left: `${bounds.width - 380}px`,
				top: '80px'
			});
		});

		it('leaves room for dialogs docked at the side of the page', () => {
			const story = fakeStoryWithIds('a');

			renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				{
					dialogs: [
						{
							collapsed: false,
							component: () => null,
							highlighted: false,
							maximized: false
						}
					]
				}
			);
			expect(getWindow('a').style).toMatchObject({
				left: `${bounds.width - 300 - 310}px`,
				width: '300px'
			});
		});

		it("doesn't leave room for other floating dialogs", () => {
			const story = fakeStoryWithIds('a');

			renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				{
					dialogs: [
						{
							collapsed: false,
							component: PassageEditStack,
							highlighted: false,
							maximized: false,
							props: {passageIds: ['a'], storyId: story.id}
						}
					]
				}
			);
			expect(getWindow('a').style.left).toBe(`${bounds.width - 300}px`);
		});

		it("doesn't move existing windows when a new one opens, and reuses the cascade position of a closed one", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const rerenderWith = (groups: PassageEditGroup[]) =>
				rerender(
					<FakeStateProvider prefs={{dialogWidth: 300}} stories={[story]}>
						<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
							<TestPassageEditStack
								groups={groups}
								passageIds={groups.flatMap(({passageIds}) => passageIds)}
							/>
						</DialogsContext.Provider>
					</FakeStateProvider>
				);
			const {rerender} = renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				undefined,
				{groups: [group(0, 'a')], passageIds: ['a']}
			);

			expect(getWindow('a').style.top).toBe('0px');
			rerenderWith([group(1, 'b'), group(0, 'a')]);
			expect(getWindow('a').style.top).toBe('0px');
			expect(getWindow('b').style.top).toBe('40px');

			// Close the first window. The next one opened should take its place.

			rerenderWith([group(1, 'b')]);
			expect(getWindow('b').style.top).toBe('40px');
			rerenderWith([group(2, 'c'), group(1, 'b')]);
			expect(getWindow('b').style.top).toBe('40px');
			expect(getWindow('c').style.top).toBe('0px');
		});

		it("doesn't move a window when a tab is added to it or its selected tab changes", () => {
			const story = fakeStoryWithIds('a', 'b');
			const {rerender} = renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				undefined,
				{groups: [group(0, 'a')], passageIds: ['a']}
			);
			const before = getWindow('a');

			rerender(
				<FakeStateProvider prefs={{dialogWidth: 300}} stories={[story]}>
					<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
						<TestPassageEditStack
							groups={[group(0, 'a', 'b')]}
							passageIds={['b', 'a']}
						/>
					</DialogsContext.Provider>
				</FakeStateProvider>
			);
			expect(getWindow('b')).toBe(before);
			expect(getWindow('b').style).toMatchObject({
				left: `${bounds.width - 300}px`,
				top: '0px'
			});
		});

		describe('when a group has an origin', () => {
			// These windows are a fixed share of the height of the page.

			const height = Math.min(
				Math.max(Math.round(bounds.height * 0.6), 400),
				bounds.height
			);

			function renderWithOrigin(origin: {left: number; top: number}) {
				const story = fakeStoryWithIds('a', 'b');

				renderComponent(
					{prefs: {dialogWidth: 300}, stories: [story]},
					undefined,
					{groups: [group(0, 'a'), {origin, id: 1, passageIds: ['b']}]}
				);
			}

			it('places its window there, sized using the dialogWidth pref', () => {
				renderWithOrigin({left: 100, top: 50});
				expect(getWindow('b')).toHaveClass('mode-floating');
				expect(getWindow('b').style).toMatchObject({
					height: `${height}px`,
					left: '100px',
					top: '50px',
					width: '300px'
				});
			});

			it('places other windows as usual', () => {
				renderWithOrigin({left: 100, top: 50});
				expect(getWindow('a').style).toMatchObject({
					height: `${bounds.height}px`,
					left: `${bounds.width - 300}px`,
					top: '0px'
				});
			});

			it("doesn't put its window past the top or left of the page", () => {
				renderWithOrigin({left: -50, top: -30});
				expect(getWindow('b').style).toMatchObject({
					height: `${height}px`,
					left: '0px',
					top: '0px'
				});
			});

			it('keeps all of its window on the page if the origin is near the bottom or right', () => {
				renderWithOrigin({left: bounds.width - 10, top: bounds.height - 10});
				expect(getWindow('b').style).toMatchObject({
					height: `${height}px`,
					left: `${bounds.width - 300}px`,
					top: `${bounds.height - height}px`,
					width: '300px'
				});
			});
		});
	});

	describe('when a window is raised', () => {
		it('makes its group the active one, without changing which passage was used most recently', () => {
			// What's being edited must not change just because a window was
			// grabbed, because things like the story preview follow it.

			const story = fakeStoryWithIds('a', 'b', 'c');
			const groups = [group(0, 'a', 'b'), group(1, 'c')];
			const {layout} = renderInDialogs(story, {
				groups,
				activeGroupId: 0,
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.pointerDown(getContents('c'));
			expect(layout()).toEqual({
				groups,
				activeGroupId: 1,
				passageIds: ['a', 'b', 'c']
			});
		});

		it('does the same when its title bar is pressed', () => {
			const story = fakeStoryWithIds('a', 'b');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a'), group(1, 'b')],
				passageIds: ['a', 'b']
			});

			fireEvent.pointerDown(
				within(getWindow('b')).getByLabelText('common.maximize')
			);
			expect(layout().activeGroupId).toBe(1);
			expect(layout().passageIds).toEqual(['a', 'b']);
		});

		it('moves it in front of the other windows', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a'), group(1, 'b'), group(2, 'c')],
				passageIds: ['a', 'b', 'c']
			});
			fireEvent.pointerDown(getContents('c'));
			expect(zIndex('c')).toBeGreaterThan(zIndex('a'));
			expect(zIndex('c')).toBeGreaterThan(zIndex('b'));
		});

		it("doesn't change anything if its group is already the active one", () => {
			const story = fakeStoryWithIds('a', 'b');
			const {handle} = renderInDialogs(story, {
				activeGroupId: 1,
				groups: [group(0, 'a'), group(1, 'b')],
				passageIds: ['a', 'b']
			});
			const before = handle.dialogs;

			fireEvent.pointerDown(getContents('b'));
			expect(handle.dialogs).toBe(before);
		});

		it('causes passages opened afterward to become tabs in it', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {handle} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a'), group(1, 'b')],
				passageIds: ['a', 'b']
			});

			fireEvent.pointerDown(getContents('b'));
			act(() => handle.dispatch(addPassageEditors(story.id, ['c'])));
			expect(screen.getAllByRole('dialog')).toHaveLength(2);
			expect(tabsIn(getWindow('a'))).toEqual(['a']);
			expect(tabsIn(getWindow('c'))).toEqual(['b', 'c']);
			expect(selectedTabs()).toEqual(['a', 'c']);
		});
	});

	describe('when something in an editor is focused', () => {
		it('makes its passage the most recently used one, and its group the active one', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const groups = [group(0, 'a', 'b'), group(1, 'c')];
			const {layout} = renderInDialogs(story, {
				groups,
				activeGroupId: 0,
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.focus(getContents('c'));
			expect(layout()).toEqual({
				groups,
				activeGroupId: 1,
				passageIds: ['c', 'a', 'b']
			});
		});

		it("doesn't change anything if its passage is already the most recently used one", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {handle} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['a', 'b', 'c']
			});
			const before = handle.dialogs;

			fireEvent.focus(getContents('a'));
			expect(handle.dialogs).toBe(before);
		});

		it("only makes the window's group active if what's focused is outside the editor", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const groups = [group(0, 'a', 'b'), group(1, 'c')];
			const {layout} = renderInDialogs(story, {
				groups,
				activeGroupId: 0,
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.focus(within(getWindow('c')).getByLabelText('common.close'));
			expect(layout()).toEqual({
				groups,
				activeGroupId: 1,
				passageIds: ['a', 'b', 'c']
			});
		});
	});

	describe('when a tab is selected', () => {
		it('shows its editor instead of the one that was selected', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderInDialogs(story, {
				groups: [group(0, 'a', 'b', 'c')],
				passageIds: ['a', 'b', 'c']
			});
			expect(selectedTabs()).toEqual(['a']);
			fireEvent.click(getTab('c'));
			expect(selectedTabs()).toEqual(['c']);
			expect(getPanel('a')).not.toBeVisible();
			expect(getPanel('b')).not.toBeVisible();
			expect(getPanel('c')).toBeVisible();
			expect(getContents('a').dataset.visible).toBe('false');
			expect(getContents('c').dataset.visible).toBe('true');
			expect(getWindow('c')).toBeInTheDocument();
		});

		it('makes its passage the most recently used one, leaving tabs where they are', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const groups = [group(0, 'a', 'b', 'c')];
			const {layout} = renderInDialogs(story, {
				groups,
				activeGroupId: 0,
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.click(getTab('c'));
			expect(layout()).toEqual({
				groups,
				activeGroupId: 0,
				passageIds: ['c', 'a', 'b']
			});
			expect(tabsIn(screen.getByRole('dialog'))).toEqual(['a', 'b', 'c']);
		});

		it("doesn't change the tab selected in other windows", () => {
			const story = fakeStoryWithIds('a', 'b', 'c', 'd');

			renderInDialogs(story, {
				groups: [group(0, 'a', 'b'), group(1, 'c', 'd')],
				passageIds: ['a', 'd', 'b', 'c']
			});
			expect(selectedTabs()).toEqual(['a', 'd']);
			fireEvent.click(getTab('b'));
			expect(selectedTabs()).toEqual(['b', 'd']);
		});

		it("makes its window's group the active one", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a'), group(1, 'b', 'c')],
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.click(getTab('c'));
			expect(layout().activeGroupId).toBe(1);
			expect(layout().passageIds).toEqual(['c', 'a', 'b']);
		});

		it("doesn't change anything if its passage is already the most recently used one", () => {
			const story = fakeStoryWithIds('a', 'b');
			const {handle} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b')],
				passageIds: ['a', 'b']
			});
			const before = handle.dialogs;

			fireEvent.click(getTab('a'));
			expect(handle.dialogs).toBe(before);
		});

		it('can be done with the arrow keys, which move focus to the tab', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderInDialogs(story, {
				groups: [group(0, 'a', 'b', 'c')],
				passageIds: ['a', 'b', 'c']
			});
			fireEvent.keyDown(getTab('a'), {key: 'ArrowRight'});
			expect(selectedTabs()).toEqual(['b']);
			expect(getTab('b')).toHaveFocus();
			fireEvent.keyDown(getTab('b'), {key: 'ArrowLeft'});
			fireEvent.keyDown(getTab('a'), {key: 'ArrowLeft'});
			expect(selectedTabs()).toEqual(['c']);
			expect(getTab('c')).toHaveFocus();
		});
	});

	describe("when a window's close button is used", () => {
		it('closes every tab in the window', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout, onClose} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.click(within(getWindow('a')).getByLabelText('common.close'));
			expect(layout()).toEqual({
				activeGroupId: 1,
				groups: [group(1, 'c')],
				passageIds: ['c']
			});
			expect(screen.getAllByRole('dialog')).toHaveLength(1);
			expect(getWindow('c')).toBeInTheDocument();
			expect(onClose).not.toHaveBeenCalled();
		});

		it('leaves other windows as they are', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['a', 'b', 'c']
			});
			const before = getWindow('a');

			fireEvent.click(within(getWindow('c')).getByLabelText('common.close'));
			expect(layout()).toEqual({
				activeGroupId: 0,
				groups: [group(0, 'a', 'b')],
				passageIds: ['a', 'b']
			});
			expect(getWindow('a')).toBe(before);
			expect(tabsIn(getWindow('a'))).toEqual(['a', 'b']);
		});

		it('closes the stack if that was the last window', () => {
			const story = fakeStoryWithIds('a', 'b');
			const {handle} = renderInDialogs(story, {
				groups: [group(0, 'a', 'b')],
				passageIds: ['a', 'b']
			});

			fireEvent.click(screen.getByLabelText('common.close'));
			expect(handle.dialogs).toEqual([]);
			expect(screen.getByTestId('stack-closed')).toBeInTheDocument();
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		});

		it('calls onClose instead, to close every window, if the shift key is held', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const dispatch = jest.fn();
			const {onClose} = renderComponent(
				{stories: [story]},
				{dispatch},
				{
					groups: [group(0, 'a', 'b'), group(1, 'c')]
				}
			);

			expect(onClose).not.toHaveBeenCalled();
			fireEvent.click(screen.getAllByLabelText('common.close')[0], {
				shiftKey: true
			});
			expect(onClose).toHaveBeenCalledTimes(1);
			expect(dispatch).not.toHaveBeenCalled();
		});
	});

	describe('when the Escape key is pressed in a window', () => {
		function pressEscape(element: HTMLElement, shiftKey = false) {
			fireEvent.keyDown(element, {
				shiftKey,
				charCode: 27,
				code: 'Escape',
				key: 'Escape',
				keyCode: 27
			});
		}

		it('closes only the selected tab, and selects the one used most recently before it', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b', 'c')],
				passageIds: ['b', 'c', 'a']
			});
			const before = screen.getByRole('dialog');

			pressEscape(getContents('b'));
			expect(layout()).toEqual({
				activeGroupId: 0,
				groups: [group(0, 'a', 'c')],
				passageIds: ['c', 'a']
			});
			expect(screen.getByRole('dialog')).toBe(before);
			expect(tabsIn(before)).toEqual(['a', 'c']);
			expect(selectedTabs()).toEqual(['c']);
			expect(getPanel('c')).toBeVisible();
		});

		it("closes the selected tab even if the key is pressed outside the tab's editor", () => {
			const story = fakeStoryWithIds('a', 'b');
			const {layout} = renderInDialogs(story, {
				groups: [group(0, 'a', 'b')],
				passageIds: ['a', 'b']
			});

			pressEscape(screen.getByLabelText('common.maximize'));
			expect(layout().passageIds).toEqual(['b']);
		});

		it("closes the window if that was its only tab, and doesn't affect other windows", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 1,
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['c', 'a', 'b']
			});

			pressEscape(getContents('c'));
			expect(layout()).toEqual({
				activeGroupId: 0,
				groups: [group(0, 'a', 'b')],
				passageIds: ['a', 'b']
			});
			expect(screen.getAllByRole('dialog')).toHaveLength(1);
		});

		it('closes the stack if that was the last tab', () => {
			const story = fakeStoryWithIds('a');
			const {handle} = renderInDialogs(story);

			pressEscape(getContents('a'));
			expect(handle.dialogs).toEqual([]);
			expect(screen.getByTestId('stack-closed')).toBeInTheDocument();
		});

		it('calls onClose instead, to close every window, if the shift key is held', () => {
			const story = fakeStoryWithIds('a', 'b');
			const dispatch = jest.fn();
			const {onClose} = renderComponent({stories: [story]}, {dispatch});

			pressEscape(getContents('a'), true);
			expect(onClose).toHaveBeenCalledTimes(1);
			expect(dispatch).not.toHaveBeenCalled();
		});
	});

	describe("when a tab's close button is used", () => {
		function getTabCloseButton(passageId: string) {
			// These are hidden from assistive technology.

			return within(getTabContainer(passageId)).getByRole('button', {
				hidden: true
			});
		}

		it('closes only that tab', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				activeGroupId: 0,
				groups: [group(0, 'a', 'b'), group(1, 'c')],
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.click(getTabCloseButton('b'));
			expect(layout()).toEqual({
				activeGroupId: 0,
				groups: [group(0, 'a'), group(1, 'c')],
				passageIds: ['a', 'c']
			});
			expect(tabsIn(getWindow('a'))).toEqual(['a']);
			expect(selectedTabs()).toEqual(['a', 'c']);
		});

		it('selects the tab used most recently before it, if it was the selected one', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderInDialogs(story, {
				groups: [group(0, 'a', 'b', 'c')],
				passageIds: ['a', 'c', 'b']
			});
			fireEvent.click(getTabCloseButton('a'));
			expect(tabsIn(screen.getByRole('dialog'))).toEqual(['b', 'c']);
			expect(selectedTabs()).toEqual(['c']);
		});

		it("doesn't select the tab first", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {layout} = renderInDialogs(story, {
				groups: [group(0, 'a', 'b', 'c')],
				passageIds: ['a', 'b', 'c']
			});

			fireEvent.click(getTabCloseButton('c'));
			expect(layout().passageIds).toEqual(['a', 'b']);
			expect(selectedTabs()).toEqual(['a']);
		});

		it("isn't offered on the only tab in a window", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				groups: [group(0, 'a', 'b'), group(1, 'c')]
			});
			expect(getTabCloseButton('a')).toBeInTheDocument();
			expect(getTabCloseButton('b')).toBeInTheDocument();
			expect(
				within(getTabContainer('c')).queryByRole('button', {hidden: true})
			).not.toBeInTheDocument();
		});
	});

	it('closes a tab when it is clicked with the middle mouse button', () => {
		const story = fakeStoryWithIds('a', 'b', 'c');
		const {layout} = renderInDialogs(story, {
			activeGroupId: 0,
			groups: [group(0, 'a', 'b', 'c')],
			passageIds: ['a', 'b', 'c']
		});

		fireEvent(
			getTab('b'),
			new MouseEvent('auxclick', {bubbles: true, button: 1, cancelable: true})
		);
		expect(layout()).toEqual({
			activeGroupId: 0,
			groups: [group(0, 'a', 'c')],
			passageIds: ['a', 'c']
		});
	});

	describe('when a tab is dragged', () => {
		describe('from a window with other tabs', () => {
			function renderTabs() {
				const story = fakeStoryWithIds('a', 'b', 'c', 'd');

				return {
					story,
					...renderInDialogs(
						story,
						{
							activeGroupId: 0,
							groups: [group(0, 'a', 'b', 'c'), group(1, 'd')],
							passageIds: ['a', 'b', 'c', 'd']
						},
						{prefs: {dialogWidth: 300}}
					)
				};
			}

			it('displays the tab being dragged at the pointer', () => {
				renderTabs();
				press(getTab('b'), 100, 10);
				expect(queryGhost()).not.toBeInTheDocument();
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});

				const ghost = queryGhost()!;

				expect(ghost).toBeInTheDocument();
				expect(ghost).toHaveTextContent('mock-passage-name-b');
				expect(ghost).toHaveAttribute('aria-hidden', 'true');
				expect(ghost.style).toMatchObject({left: '500px', top: '300px'});
				expect(ghost.parentElement).toBe(getLayer());
				fireEvent.pointerMove(window, {clientX: 510, clientY: 320});
				expect(queryGhost()!.style).toMatchObject({
					left: '510px',
					top: '320px'
				});
			});

			it('marks the tab as being dragged, but only that one', () => {
				renderTabs();
				press(getTab('b'), 100, 10);
				expect(getTabContainer('b')).not.toHaveClass('dragging');
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(getTabContainer('a')).not.toHaveClass('dragging');
				expect(getTabContainer('b')).toHaveClass('dragging');
				expect(getTabContainer('c')).not.toHaveClass('dragging');
				expect(getTabContainer('d')).not.toHaveClass('dragging');
			});

			it("doesn't move the window or change anything until the tab is dropped", () => {
				const {handle} = renderTabs();
				const before = handle.dialogs;
				const {left, top} = getWindow('a').style;

				press(getTab('b'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(handle.dialogs).toBe(before);
				expect(getWindow('a').style).toMatchObject({left, top, transform: ''});
				expect(document.body).not.toHaveClass('dragging-window');
				expect(document.body).toHaveClass('dragging-tab');
			});

			it("looks for tabs to drop it on at the pointer, without looking through the tab's own window", () => {
				renderTabs();
				press(getTab('b'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(findTabDropTargetMock.mock.calls).toEqual([
					[500, 300, 'b', undefined]
				]);
			});

			describe('and dropped away from any tabs', () => {
				it('moves it to a new window where it was dropped', () => {
					const {layout} = renderTabs();

					press(getTab('b'), 100, 10);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(layout()).toEqual({
						activeGroupId: 2,
						groups: [
							group(0, 'a', 'c'),
							group(1, 'd'),
							{id: 2, origin: {left: 440, top: 280}, passageIds: ['b']}
						],
						passageIds: ['b', 'a', 'c', 'd']
					});
					expect(screen.getAllByRole('dialog')).toHaveLength(3);
					expect(tabsIn(getWindow('a'))).toEqual(['a', 'c']);
					expect(tabsIn(getWindow('b'))).toEqual(['b']);
					expect(getWindow('b').style).toMatchObject({
						left: '440px',
						top: '280px',
						width: '300px'
					});
					expect(getPanel('b')).toBeVisible();
				});

				it('puts the new window in front', () => {
					renderTabs();
					press(getTab('b'), 100, 10);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(zIndex('b')).toBeGreaterThan(zIndex('a'));
					expect(zIndex('b')).toBeGreaterThan(zIndex('d'));
				});

				it('takes into account where the layer of windows is on the page', () => {
					const {layout} = renderTabs();

					jest
						.spyOn(getLayer(), 'getBoundingClientRect')
						.mockReturnValue({left: 30, top: 20} as DOMRect);
					press(getTab('b'), 100, 10);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(layout().groups[2].origin).toEqual({left: 410, top: 260});
				});

				it("keeps the same editor for the passage, and doesn't disturb the others", () => {
					renderTabs();

					const before = ['a', 'c', 'd'].map(getContents);

					press(getTab('b'), 100, 10);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(['a', 'c', 'd'].map(getContents)).toEqual(before);
					before.forEach((contents, index) =>
						expect(getContents(['a', 'c', 'd'][index])).toBe(contents)
					);
				});

				it('stops displaying the dragged tab', () => {
					renderTabs();
					press(getTab('b'), 100, 10);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(queryGhost()).not.toBeInTheDocument();
					expect(getTabContainer('b')).not.toHaveClass('dragging');
					expect(document.body).not.toHaveClass('dragging-tab');
				});
			});

			describe("and dropped on another window's tabs", () => {
				it('shows where it would go before another tab', () => {
					renderTabs();
					press(getTab('b'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 0});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					expect(getTabContainer('d')).toHaveClass('drop-before');
					expect(getTabContainer('d')).not.toHaveClass('drop-after');

					for (const id of ['a', 'b', 'c']) {
						expect(getTabContainer(id)).not.toHaveClass('drop-before');
						expect(getTabContainer(id)).not.toHaveClass('drop-after');
					}
				});

				it('shows where it would go after the last tab', () => {
					renderTabs();
					press(getTab('b'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 1});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					expect(getTabContainer('d')).toHaveClass('drop-after');
					expect(getTabContainer('d')).not.toHaveClass('drop-before');
				});

				it('stops showing where it would go when it is no longer over the tabs', () => {
					renderTabs();
					press(getTab('b'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 0});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					findTabDropTargetMock.mockReturnValue(undefined);
					fireEvent.pointerMove(window, {clientX: 500, clientY: 400});
					expect(getTabContainer('d')).not.toHaveClass('drop-before');
				});

				it('moves it there, selected, and makes that window active', () => {
					const {layout} = renderTabs();

					press(getTab('b'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 0});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(layout()).toEqual({
						activeGroupId: 1,
						groups: [group(0, 'a', 'c'), group(1, 'b', 'd')],
						passageIds: ['b', 'a', 'c', 'd']
					});
					expect(screen.getAllByRole('dialog')).toHaveLength(2);
					expect(tabsIn(getWindow('a'))).toEqual(['a', 'c']);
					expect(tabsIn(getWindow('b'))).toEqual(['b', 'd']);
					expect(selectedTabs()).toEqual(['a', 'b']);
					expect(zIndex('b')).toBeGreaterThan(zIndex('a'));
					expect(getTabContainer('d')).not.toHaveClass('drop-before');
					expect(queryGhost()).not.toBeInTheDocument();
				});

				it('moves it after the last tab if dropped there', () => {
					const {layout} = renderTabs();

					press(getTab('b'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 1});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(layout().groups).toEqual([
						group(0, 'a', 'c'),
						group(1, 'd', 'b')
					]);
				});

				it("selects another tab in the window it came from if it was that window's selected tab", () => {
					renderTabs();
					press(getTab('a'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 1, index: 1});
					fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
					fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
					expect(tabsIn(getWindow('b'))).toEqual(['b', 'c']);
					expect(tabsIn(getWindow('a'))).toEqual(['d', 'a']);
				});
			});

			describe('and dropped among the tabs it came from', () => {
				it('shows where it would go, not counting the tab itself', () => {
					renderTabs();
					press(getTab('a'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 0, index: 1});
					fireEvent.pointerMove(window, {clientX: 200, clientY: 10});
					expect(getTabContainer('c')).toHaveClass('drop-before');
					expect(getTabContainer('b')).not.toHaveClass('drop-before');
					findTabDropTargetMock.mockReturnValue({groupId: 0, index: 2});
					fireEvent.pointerMove(window, {clientX: 300, clientY: 10});
					expect(getTabContainer('c')).toHaveClass('drop-after');
					expect(getTabContainer('c')).not.toHaveClass('drop-before');
				});

				it('moves it to where it was dropped and selects it', () => {
					const {layout} = renderTabs();
					const before = ['a', 'b', 'c'].map(getContents);

					press(getTab('a'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 0, index: 2});
					fireEvent.pointerMove(window, {clientX: 300, clientY: 10});
					fireEvent.pointerUp(window, {clientX: 300, clientY: 10});
					expect(layout()).toEqual({
						activeGroupId: 0,
						groups: [group(0, 'b', 'c', 'a'), group(1, 'd')],
						passageIds: ['a', 'b', 'c', 'd']
					});
					expect(tabsIn(getWindow('a'))).toEqual(['b', 'c', 'a']);

					// Editors stay where they are, so the one in use keeps focus.

					['a', 'b', 'c'].forEach((id, index) =>
						expect(getContents(id)).toBe(before[index])
					);
				});

				it('selects a tab that was not selected when it is moved', () => {
					renderTabs();
					press(getTab('c'), 100, 10);
					findTabDropTargetMock.mockReturnValue({groupId: 0, index: 0});
					fireEvent.pointerMove(window, {clientX: 20, clientY: 10});
					fireEvent.pointerUp(window, {clientX: 20, clientY: 10});
					expect(tabsIn(getWindow('c'))).toEqual(['c', 'a', 'b']);
					expect(selectedTabs()).toEqual(['c', 'd']);
				});
			});

			it("doesn't move it if the Escape key is pressed first", () => {
				const {handle} = renderTabs();
				const before = handle.dialogs;

				press(getTab('b'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				fireEvent.keyDown(window, {key: 'Escape'});
				expect(queryGhost()).not.toBeInTheDocument();
				expect(getTabContainer('b')).not.toHaveClass('dragging');
				fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
				expect(handle.dialogs).toBe(before);
				expect(screen.getAllByRole('dialog')).toHaveLength(2);
			});

			it("doesn't move it if the pointer barely moves, so that it can be clicked", () => {
				const {handle} = renderTabs();
				const before = handle.dialogs;

				press(getTab('b'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 102, clientY: 11});
				expect(queryGhost()).not.toBeInTheDocument();
				fireEvent.pointerUp(window, {clientX: 102, clientY: 11});
				expect(handle.dialogs).toBe(before);
			});

			it("doesn't drag it by its close button", () => {
				renderTabs();
				press(
					within(getTabContainer('b')).getByRole('button', {hidden: true}),
					100,
					10
				);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(queryGhost()).not.toBeInTheDocument();
				expect(document.body).not.toHaveClass('dragging-tab');
			});

			it('makes a window active when one of its tabs starts being dragged, without selecting the tab', () => {
				const story = fakeStoryWithIds('a', 'b', 'c');
				const {layout} = renderInDialogs(story, {
					activeGroupId: 0,
					groups: [group(0, 'a'), group(1, 'b', 'c')],
					passageIds: ['a', 'b', 'c']
				});

				press(getTab('c'), 100, 10);
				expect(layout().activeGroupId).toBe(1);
				expect(layout().passageIds).toEqual(['a', 'b', 'c']);
			});
		});

		describe('the grip at the start of a window title bar', () => {
			const startLeft = window.innerWidth - 300;

			function renderWindow() {
				const story = fakeStoryWithIds('a', 'b', 'c');

				return renderInDialogs(
					story,
					{
						activeGroupId: 0,
						groups: [group(0, 'a', 'b', 'c')],
						passageIds: ['a', 'b', 'c']
					},
					{prefs: {dialogWidth: 300}}
				);
			}

			function getGrip(passageId: string) {
				return getWindow(passageId).querySelector<HTMLElement>(
					'.passage-edit-window-grip'
				)!;
			}

			it('is in every window, before its tabs', () => {
				const story = fakeStoryWithIds('a', 'b', 'c');

				renderInDialogs(story, {
					activeGroupId: 0,
					groups: [group(0, 'a', 'b'), group(1, 'c')],
					passageIds: ['a', 'b', 'c']
				});

				for (const id of ['a', 'c']) {
					const grip = getGrip(id);

					expect(grip).toBeInTheDocument();
					expect(grip).toHaveAttribute(
						'title',
						'dialogs.passageEdit.moveWindow'
					);
					expect(
						grip.compareDocumentPosition(getTabContainer(id)) &
							Node.DOCUMENT_POSITION_FOLLOWING
					).toBeTruthy();
				}
			});

			it('moves the whole window when dragged, even if the window has several tabs', () => {
				const {layout} = renderWindow();
				const before = layout();

				expect(getWindow('a').style.left).toBe(`${startLeft}px`);
				press(getGrip('a'), startLeft + 10, 20);
				fireEvent.pointerMove(window, {clientX: startLeft - 90, clientY: 120});
				expect(getWindow('a').style.transform).toBe(
					'translate3d(-100px, 100px, 0)'
				);
				fireEvent.pointerUp(window, {clientX: startLeft - 90, clientY: 120});
				expect(getWindow('a').style).toMatchObject({
					left: `${startLeft - 100}px`,
					top: '100px',
					transform: ''
				});
				expect(tabsIn(getWindow('a')).length).toBe(3);
				expect(layout().groups).toEqual(before.groups);
			});

			it("doesn't drag a tab", () => {
				renderWindow();
				press(getGrip('a'), startLeft + 10, 20);
				fireEvent.pointerMove(window, {clientX: 100, clientY: 300});
				expect(queryGhost()).not.toBeInTheDocument();
				expect(document.body).not.toHaveClass('dragging-tab');
				expect(findTabDropTargetMock).not.toHaveBeenCalled();
			});
		});

		describe('from a window where it is the only tab', () => {
			// The first window is at the right side of a 300 pixel wide space at
			// the top right of the page, and the second is offset from it by 40
			// pixels.

			const startLeft = window.innerWidth - 340;

			function renderWindows() {
				const story = fakeStoryWithIds('a', 'b', 'c');

				return renderInDialogs(
					story,
					{
						activeGroupId: 1,
						groups: [group(0, 'a', 'b'), group(1, 'c')],
						passageIds: ['c', 'a', 'b']
					},
					{prefs: {dialogWidth: 300}}
				);
			}

			it('moves the whole window with the pointer', () => {
				renderWindows();
				expect(getWindow('c').style).toMatchObject({
					left: `${startLeft}px`,
					top: '40px'
				});
				press(getTab('c'), startLeft + 50, 50);
				fireEvent.pointerMove(window, {clientX: startLeft - 50, clientY: 150});
				expect(getWindow('c').style.transform).toBe(
					'translate3d(-100px, 100px, 0)'
				);
				fireEvent.pointerUp(window, {clientX: startLeft - 50, clientY: 150});
				expect(getWindow('c').style).toMatchObject({
					left: `${startLeft - 100}px`,
					top: '140px',
					transform: ''
				});
			});

			it("doesn't display the tab at the pointer separately", () => {
				renderWindows();
				press(getTab('c'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(queryGhost()).not.toBeInTheDocument();
				expect(document.body).not.toHaveClass('dragging-tab');
			});

			it('looks for tabs to drop it on behind its own window', () => {
				renderWindows();
				press(getTab('c'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(findTabDropTargetMock.mock.calls).toEqual([[500, 300, 'c', 1]]);
			});

			it("doesn't change how passages are arranged if dropped away from other tabs", () => {
				const {handle} = renderWindows();
				const before = handle.dialogs;

				press(getTab('c'), 100, 10);
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
				expect(handle.dialogs).toBe(before);
				expect(screen.getAllByRole('dialog')).toHaveLength(2);
				expect(document.body).not.toHaveClass('dragging-window');
			});

			it("shows where it would go in another window's tabs", () => {
				renderWindows();
				press(getTab('c'), 100, 10);
				findTabDropTargetMock.mockReturnValue({groupId: 0, index: 1});
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				expect(getTabContainer('b')).toHaveClass('drop-before');
			});

			it("moves it into another window's tabs if dropped there, closing its own window", () => {
				const errorSpy = jest.spyOn(console, 'error');
				const {layout} = renderWindows();

				press(getTab('c'), 100, 10);
				findTabDropTargetMock.mockReturnValue({groupId: 0, index: 1});
				fireEvent.pointerMove(window, {clientX: 500, clientY: 300});
				fireEvent.pointerUp(window, {clientX: 500, clientY: 300});
				expect(layout()).toEqual({
					activeGroupId: 0,
					groups: [group(0, 'a', 'c', 'b')],
					passageIds: ['c', 'a', 'b']
				});
				expect(screen.getAllByRole('dialog')).toHaveLength(1);
				expect(tabsIn(screen.getByRole('dialog'))).toEqual(['a', 'c', 'b']);
				expect(selectedTabs()).toEqual(['c']);
				expect(getTabContainer('b')).not.toHaveClass('drop-before');

				// The window was closed while it was being dragged. It should have
				// cleaned up after itself.

				expect(document.body).not.toHaveClass('dragging-window');
				fireEvent.pointerMove(window, {clientX: 600, clientY: 400});
				fireEvent.pointerUp(window, {clientX: 600, clientY: 400});
				expect(errorSpy).not.toHaveBeenCalled();
				errorSpy.mockRestore();
			});
		});
	});

	it('calls onChangeProps if any passages do not exist', () => {
		const story = fakeStory(1);

		const {onChangeProps} = renderComponent({stories: [story]}, undefined, {
			passageIds: [story.passages[0].id, 'nonexistent']
		});

		expect(onChangeProps.mock.calls).toEqual([
			[expect.objectContaining({passageIds: [story.passages[0].id]})]
		]);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('removes passages that do not exist from windows', () => {
		const story = fakeStoryWithIds('a', 'b');
		const {layout} = renderInDialogs(story, {
			activeGroupId: 1,
			groups: [group(0, 'a', 'gone-1'), group(1, 'gone-2'), group(2, 'b')],
			passageIds: ['gone-2', 'a', 'gone-1', 'b']
		});

		expect(layout().passageIds).toEqual(['a', 'b']);
		expect(screen.getAllByRole('dialog')).toHaveLength(2);
		expect(tabsIn(getWindow('a'))).toEqual(['a']);
		expect(tabsIn(getWindow('b'))).toEqual(['b']);
	});

	it('renders nothing and calls onClose if all passages do not exist', () => {
		const story = fakeStory();

		const {onClose} = renderComponent({stories: [story]}, undefined, {
			passageIds: ['nonexistent1', 'nonexistent2']
		});

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible with multiple tabs', async () => {
		const {container} = renderComponent({stories: [fakeStory(3)]});

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible with multiple windows', async () => {
		const story = fakeStoryWithIds('a', 'b', 'c');
		const {container} = renderComponent({stories: [story]}, undefined, {
			groups: [group(0, 'a', 'b'), group(1, 'c')]
		});

		expect(await axe(container)).toHaveNoViolations();
	});
});
