import {fireEvent, render, screen, within} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {useStoriesContext} from '../../../store/stories';
import {
	FakeStateProvider,
	FakeStateProviderProps,
	fakeStory
} from '../../../test-util';
import {
	DialogsContext,
	DialogsContextProps,
	isFloatingDialog
} from '../../context';
import {PassageEditStack, PassageEditStackProps} from '../passage-edit-stack';

jest.mock('../passage-edit-contents');
jest.mock('../../../components/tag/tag-grid');
jest.mock('../../../components/visible-whitespace/visible-whitespace');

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

describe('<PassageEditStack>', () => {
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

	// Creates a story whose passages have predictable names and IDs. Windows are
	// rendered in order of passage ID, so tests need to control them.

	function fakeStoryWithIds(...ids: string[]) {
		const story = fakeStory(ids.length);

		ids.forEach((id, index) => {
			story.passages[index].id = id;
			story.passages[index].name = `mock-passage-name-${id}`;
		});
		return story;
	}

	function getWindow(passageId: string) {
		return screen.getByRole('dialog', {name: `mock-passage-name-${passageId}`});
	}

	it('is a floating dialog', () => {
		expect(PassageEditStack.floating).toBe(true);
		expect(isFloatingDialog({component: PassageEditStack})).toBe(true);
	});

	it('displays a window for every passage', () => {
		const story = fakeStory(2);

		renderComponent({stories: [story]});
		expect(screen.getAllByRole('dialog')).toHaveLength(2);

		for (const passage of story.passages) {
			const passageWindow = screen.getByRole('dialog', {name: passage.name});

			expect(passageWindow).toHaveClass('window-card');
			expect(
				within(passageWindow).getByTestId(
					`mock-passage-edit-contents-${story.id}-${passage.id}`
				)
			).toBeInTheDocument();
			expect(
				within(passageWindow).getByRole('heading', {name: passage.name})
			).toBeInTheDocument();
		}
	});

	it('puts windows in a layer', () => {
		const story = fakeStory(2);

		renderComponent({stories: [story]});

		// eslint-disable-next-line testing-library/no-node-access
		const layer = document.querySelector('.window-layer.passage-edit-stack');

		expect(layer).toBeInTheDocument();

		for (const passageWindow of screen.getAllByRole('dialog')) {
			expect(passageWindow.parentElement).toBe(layer);
		}
	});

	it('makes every passage editable, not just the first one', () => {
		const story = fakeStory(3);

		renderComponent({stories: [story]});

		for (const passage of story.passages) {
			expect(
				screen.getByTestId(
					`mock-passage-edit-contents-${story.id}-${passage.id}`
				).dataset.disabled
			).toBeUndefined();
		}
	});

	it('gives every window snap, maximize, and close buttons', () => {
		const story = fakeStory(2);

		renderComponent({stories: [story]});

		for (const passageWindow of screen.getAllByRole('dialog')) {
			expect(
				within(passageWindow).getByLabelText('components.windowCard.snapLeft')
			).toBeInTheDocument();
			expect(
				within(passageWindow).getByLabelText('components.windowCard.snapRight')
			).toBeInTheDocument();
			expect(
				within(passageWindow).getByLabelText('common.maximize')
			).toBeInTheDocument();
			expect(
				within(passageWindow).getByLabelText('common.close')
			).toBeInTheDocument();
		}
	});

	it('displays a tag grid for each passage', () => {
		const story = fakeStoryWithIds('a', 'b');

		story.passages[0].tags = ['tag-1'];
		story.passages[1].tags = ['tag-2', 'tag-3'];
		renderComponent({stories: [story]});
		expect(screen.getAllByTestId('mock-tag-grid')).toHaveLength(2);
		expect(within(getWindow('a')).getByTestId('mock-tag-grid')).toHaveTextContent(
			'tag-1'
		);
		expect(within(getWindow('b')).getByTestId('mock-tag-grid')).toHaveTextContent(
			'tag-2 tag-3'
		);
	});

	it('makes whitespace visible in passage names in the windows', () => {
		const story = fakeStoryWithIds('a', 'b');

		renderComponent({stories: [story]});
		expect(screen.getAllByTestId('mock-visible-whitespace')).toHaveLength(2);
		expect(
			within(getWindow('a')).getByTestId('mock-visible-whitespace')
		).toHaveTextContent('mock-passage-name-a');
		expect(
			within(getWindow('b')).getByTestId('mock-visible-whitespace')
		).toHaveTextContent('mock-passage-name-b');
	});

	describe('window order', () => {
		it('renders windows in order of passage ID, regardless of the order of the passageIds prop', () => {
			const story = fakeStoryWithIds('b', 'c', 'a');

			renderComponent({stories: [story]}, undefined, {
				passageIds: ['c', 'a', 'b']
			});
			expect(
				screen
					.getAllByRole('dialog')
					.map(passageWindow => passageWindow.getAttribute('aria-label'))
			).toEqual([
				'mock-passage-name-a',
				'mock-passage-name-b',
				'mock-passage-name-c'
			]);
		});

		it("doesn't move windows in the DOM when the order of the passageIds prop changes", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {rerender} = renderComponent({stories: [story]}, undefined, {
				passageIds: ['a', 'b', 'c']
			});
			const before = screen.getAllByRole('dialog');

			rerender(
				<FakeStateProvider stories={[story]}>
					<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
						<TestPassageEditStack passageIds={['c', 'b', 'a']} />
					</DialogsContext.Provider>
				</FakeStateProvider>
			);

			const after = screen.getAllByRole('dialog');

			expect(after).toHaveLength(3);
			after.forEach((passageWindow, index) =>
				expect(passageWindow).toBe(before[index])
			);
		});

		it('puts the window for the first passage ID in front of the others', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				passageIds: ['b', 'c', 'a']
			});
			expect(parseInt(getWindow('b').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('a').style.zIndex)
			);
			expect(parseInt(getWindow('b').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('c').style.zIndex)
			);
		});

		it('brings a window to the front when its passage ID becomes the first one', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const {rerender} = renderComponent({stories: [story]}, undefined, {
				passageIds: ['a', 'b', 'c']
			});

			expect(parseInt(getWindow('a').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('c').style.zIndex)
			);
			rerender(
				<FakeStateProvider stories={[story]}>
					<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
						<TestPassageEditStack passageIds={['c', 'a', 'b']} />
					</DialogsContext.Provider>
				</FakeStateProvider>
			);
			expect(parseInt(getWindow('c').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('a').style.zIndex)
			);
			expect(parseInt(getWindow('c').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('b').style.zIndex)
			);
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

		it("cascades windows so they don't completely cover each other, with the first passage at the front", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({prefs: {dialogWidth: 300}, stories: [story]}, undefined, {
				passageIds: ['b', 'a', 'c']
			});
			expect(getWindow('c').style).toMatchObject({
				height: `${bounds.height}px`,
				left: `${bounds.width - 300}px`,
				top: '0px'
			});
			expect(getWindow('a').style).toMatchObject({
				height: `${bounds.height - 40}px`,
				left: `${bounds.width - 340}px`,
				top: '40px'
			});
			expect(getWindow('b').style).toMatchObject({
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
			const rerenderWith = (passageIds: string[]) =>
				rerender(
					<FakeStateProvider prefs={{dialogWidth: 300}} stories={[story]}>
						<DialogsContext.Provider value={{dialogs: [], dispatch: jest.fn()}}>
							<TestPassageEditStack passageIds={passageIds} />
						</DialogsContext.Provider>
					</FakeStateProvider>
				);
			const {rerender} = renderComponent(
				{prefs: {dialogWidth: 300}, stories: [story]},
				undefined,
				{passageIds: ['a']}
			);

			expect(getWindow('a').style.top).toBe('0px');
			rerenderWith(['b', 'a']);
			expect(getWindow('a').style.top).toBe('0px');
			expect(getWindow('b').style.top).toBe('40px');

			// Close the first window. The next one opened should take its place.

			rerenderWith(['b']);
			expect(getWindow('b').style.top).toBe('40px');
			rerenderWith(['c', 'b']);
			expect(getWindow('b').style.top).toBe('40px');
			expect(getWindow('c').style.top).toBe('0px');
		});
	});

	describe('When a window is raised', () => {
		it('dispatches an action to move its passage to the start of the list if it is not already there', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const dialogs = [
				{
					collapsed: false,
					component: PassageEditStack,
					highlighted: false,
					maximized: false,
					props: {passageIds: ['a', 'b', 'c'], storyId: story.id}
				}
			];
			const dispatch = jest.fn();
			const innerDispatch = jest.fn();

			renderComponent({stories: [story]}, {dialogs, dispatch}, {
				passageIds: ['a', 'b', 'c']
			});
			expect(dispatch).not.toHaveBeenCalled();
			fireEvent.pointerDown(
				screen.getByTestId(`mock-passage-edit-contents-${story.id}-c`)
			);
			expect(dispatch).toHaveBeenCalledTimes(1);
			dispatch.mock.calls[0][0](innerDispatch, () => dialogs);
			expect(innerDispatch.mock.calls).toEqual([
				[
					{
						index: 0,
						props: {passageIds: ['c', 'a', 'b'], storyId: story.id},
						type: 'setDialogProps'
					}
				]
			]);
		});

		it('dispatches the same action when something in the window is focused', () => {
			const story = fakeStoryWithIds('a', 'b');
			const dialogs = [
				{
					collapsed: false,
					component: PassageEditStack,
					highlighted: false,
					maximized: false,
					props: {passageIds: ['a', 'b'], storyId: story.id}
				}
			];
			const dispatch = jest.fn();
			const innerDispatch = jest.fn();

			renderComponent({stories: [story]}, {dialogs, dispatch}, {
				passageIds: ['a', 'b']
			});
			fireEvent.focus(within(getWindow('b')).getByLabelText('common.close'));
			expect(dispatch).toHaveBeenCalledTimes(1);
			dispatch.mock.calls[0][0](innerDispatch, () => dialogs);
			expect(innerDispatch.mock.calls).toEqual([
				[
					{
						index: 0,
						props: {passageIds: ['b', 'a'], storyId: story.id},
						type: 'setDialogProps'
					}
				]
			]);
		});

		it("doesn't dispatch an action if its passage is already at the start of the list", () => {
			const story = fakeStoryWithIds('a', 'b', 'c');
			const dispatch = jest.fn();

			renderComponent({stories: [story]}, {dispatch}, {
				passageIds: ['b', 'a', 'c']
			});
			fireEvent.pointerDown(
				screen.getByTestId(`mock-passage-edit-contents-${story.id}-b`)
			);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it('moves it in front of the other windows', () => {
			const story = fakeStoryWithIds('a', 'b', 'c');

			renderComponent({stories: [story]}, undefined, {
				passageIds: ['a', 'b', 'c']
			});
			fireEvent.pointerDown(
				screen.getByTestId(`mock-passage-edit-contents-${story.id}-c`)
			);
			expect(parseInt(getWindow('c').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('a').style.zIndex)
			);
			expect(parseInt(getWindow('c').style.zIndex)).toBeGreaterThan(
				parseInt(getWindow('b').style.zIndex)
			);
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
	});

	it('renders nothing and calls onClose if all passages do not exist', () => {
		const story = fakeStory();

		const {onClose} = renderComponent({stories: [story]}, undefined, {
			passageIds: ['nonexistent1', 'nonexistent2']
		});

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	describe('When a passage editor is closed', () => {
		// Would be cleaner to use a real dialog context in these...

		it('dispatches an action to remove only that passage if there are still passages left', () => {
			const story = fakeStoryWithIds('a', 'b');
			const dialogs = [
				{
					collapsed: false,
					component: PassageEditStack,
					highlighted: false,
					maximized: false,
					props: {passageIds: ['a', 'b'], storyId: story.id}
				}
			];
			const dispatch = jest.fn();
			const innerDispatch = jest.fn();
			const {onClose} = renderComponent(
				{stories: [story]},
				{dialogs, dispatch}
			);

			expect(dispatch).not.toHaveBeenCalled();
			fireEvent.click(within(getWindow('b')).getByLabelText('common.close'));
			expect(dispatch).toHaveBeenCalledTimes(1);
			dispatch.mock.calls[0][0](innerDispatch, () => dialogs);
			expect(innerDispatch.mock.calls).toEqual([
				[
					{
						index: 0,
						props: {passageIds: ['a'], storyId: story.id},
						type: 'setDialogProps'
					}
				]
			]);
			expect(onClose).not.toHaveBeenCalled();
		});

		it('dispatches the same action if the Escape key is pressed in a window', () => {
			const story = fakeStoryWithIds('a', 'b');
			const dialogs = [
				{
					collapsed: false,
					component: PassageEditStack,
					highlighted: false,
					maximized: false,
					props: {passageIds: ['a', 'b'], storyId: story.id}
				}
			];
			const dispatch = jest.fn();
			const innerDispatch = jest.fn();

			renderComponent({stories: [story]}, {dialogs, dispatch});
			fireEvent.keyDown(
				screen.getByTestId(`mock-passage-edit-contents-${story.id}-a`),
				{key: 'Escape', code: 'Escape', keyCode: 27, charCode: 27}
			);
			expect(dispatch).toHaveBeenCalledTimes(1);
			dispatch.mock.calls[0][0](innerDispatch, () => dialogs);
			expect(innerDispatch.mock.calls).toEqual([
				[
					{
						index: 0,
						props: {passageIds: ['b'], storyId: story.id},
						type: 'setDialogProps'
					}
				]
			]);
		});

		it('calls onClose if the shift key is held when closing a passage editor', () => {
			const story = fakeStory(2);
			const dispatch = jest.fn();
			const {onClose} = renderComponent({stories: [story]}, {dispatch});

			expect(onClose).not.toHaveBeenCalled();
			fireEvent.click(screen.getAllByLabelText('common.close')[0], {
				shiftKey: true
			});
			expect(onClose).toHaveBeenCalledTimes(1);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it('dispatches an action to close the stack if that was the last passage editor', () => {
			const story = fakeStory(1);
			const dialogs = [
				{
					collapsed: false,
					component: PassageEditStack,
					highlighted: false,
					maximized: false,
					props: {passageIds: [story.passages[0].id], storyId: story.id}
				}
			];
			const dispatch = jest.fn();
			const innerDispatch = jest.fn();

			renderComponent({stories: [story]}, {dialogs, dispatch});
			expect(dispatch).not.toHaveBeenCalled();
			fireEvent.click(screen.getByLabelText('common.close'));
			dispatch.mock.calls[0][0](innerDispatch, () => dialogs);
			expect(innerDispatch.mock.calls).toEqual([
				[{index: 0, type: 'removeDialog'}]
			]);
		});
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});

	it('is accessible with multiple windows', async () => {
		const {container} = renderComponent({stories: [fakeStory(3)]});

		expect(await axe(container)).toHaveNoViolations();
	});
});
