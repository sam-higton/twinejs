import {act, fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {
	WindowStateContext,
	WindowStateStore
} from '../../../components/container/window-card';
import {
	PassageEditStack,
	StoryDetailsDialog,
	useDialogsContext
} from '../../../dialogs';
import {Story} from '../../../store/stories';
import {fakeStory} from '../../../test-util';
import {
	editorLayoutKey,
	loadEditorLayout,
	saveEditorLayout,
	SavedEditorLayout
} from '../editor-layout';
import {
	EditorLayoutProvider,
	useEditorLayoutSaving
} from '../use-editor-layout';

// Dialogs aren't shown in these tests, only tracked.

jest.mock('../../../dialogs/context/dialogs', () => ({Dialogs: () => null}));

const windowState = {
	mode: 'floating' as const,
	rect: {height: 300, left: 10, top: 20, width: 400}
};

let windows: WindowStateStore | undefined;

const Harness: React.FC<{story: Story}> = ({story}) => {
	const scroller = React.useRef<HTMLDivElement>(null);
	const {dialogs, dispatch} = useDialogsContext();
	const {defaultToolbarTab, onSelectToolbarTab} = useEditorLayoutSaving(
		story,
		scroller
	);

	windows = React.useContext(WindowStateContext);

	return (
		<div>
			<div data-testid="scroller" ref={scroller} />
			<div data-testid="default-toolbar-tab">{`${defaultToolbarTab}`}</div>
			<div data-testid="dialogs">
				{JSON.stringify(
					dialogs.map(({component, props}) => ({
						props,
						passageEditors: component === PassageEditStack,
						details: component === StoryDetailsDialog
					}))
				)}
			</div>
			<button onClick={() => onSelectToolbarTab(2)}>select tab</button>
			<button
				onClick={() =>
					dispatch({
						type: 'addDialog',
						component: StoryDetailsDialog,
						props: {storyId: story.id}
					})
				}
			>
				open details
			</button>
			<button onClick={() => dispatch({type: 'removeDialog', index: 0})}>
				close first
			</button>
		</div>
	);
};

describe('editor layout saving', () => {
	let story: Story;

	function renderComponent(saved?: SavedEditorLayout) {
		if (saved) {
			saveEditorLayout(story, saved);
		}

		return render(
			<EditorLayoutProvider story={story}>
				<Harness story={story} />
			</EditorLayoutProvider>
		);
	}

	function shownDialogs() {
		return JSON.parse(screen.getByTestId('dialogs').textContent!);
	}

	beforeEach(() => {
		window.localStorage.clear();
		windows = undefined;
		story = fakeStory(3);
		story.passages.forEach((passage, index) => {
			passage.name = `passage-${index}`;
		});
	});

	afterEach(() => jest.useRealTimers());
	afterAll(() => window.localStorage.clear());

	describe('<EditorLayoutProvider>', () => {
		it('starts with no dialogs if nothing has been saved for the story', () => {
			renderComponent();
			expect(shownDialogs()).toEqual([]);
		});

		it('starts with the dialogs that were saved for the story', () => {
			renderComponent({
				dialogs: [
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: ['passage-1']}],
						passages: ['passage-1']
					},
					{type: 'details'}
				],
				windows: {}
			});
			expect(shownDialogs()).toEqual([
				{
					details: false,
					passageEditors: true,
					props: {
						activeGroupId: 0,
						groups: [{id: 0, passageIds: [story.passages[1].id]}],
						passageIds: [story.passages[1].id],
						storyId: story.id
					}
				},
				{details: true, passageEditors: false, props: {storyId: story.id}}
			]);
		});

		it("doesn't start with dialogs saved for another story", () => {
			saveEditorLayout(fakeStory(), {
				dialogs: [{type: 'details'}],
				windows: {}
			});
			renderComponent();
			expect(shownDialogs()).toEqual([]);
		});

		it('gives windows the positions that were saved', () => {
			renderComponent({
				dialogs: [],
				windows: {'live-preview': {...windowState, mode: 'right'}}
			});
			expect(windows?.get('live-preview')).toEqual({
				...windowState,
				mode: 'right'
			});
		});

		it('starts with nothing if the story does not exist', () => {
			render(
				<EditorLayoutProvider>
					<div data-testid="child" />
				</EditorLayoutProvider>
			);
			expect(screen.getByTestId('child')).toBeInTheDocument();
		});
	});

	describe('useEditorLayoutSaving()', () => {
		it('saves when a dialog is opened', () => {
			renderComponent();
			fireEvent.click(screen.getByText('open details'));
			expect(loadEditorLayout(story)?.dialogs).toEqual([{type: 'details'}]);
		});

		it('saves when a dialog is closed', () => {
			renderComponent({dialogs: [{type: 'details'}], windows: {}});
			fireEvent.click(screen.getByText('close first'));
			expect(loadEditorLayout(story)?.dialogs).toEqual([]);
		});

		it('saves when a window moves', () => {
			renderComponent();
			act(() => windows?.set('live-preview', windowState));
			expect(loadEditorLayout(story)?.windows).toEqual({
				'live-preview': windowState
			});
		});

		it('saves when windows are reset', () => {
			renderComponent({
				dialogs: [],
				windows: {'live-preview': windowState}
			});
			act(() => windows?.reset());
			expect(loadEditorLayout(story)?.windows).toEqual({});
		});

		it('stops saving window moves once it is removed', () => {
			const {unmount} = renderComponent();
			const store = windows;

			unmount();
			store?.set('live-preview', windowState);
			expect(loadEditorLayout(story)?.windows).toEqual({});
		});

		it('forgets the window of passage editors that close', () => {
			renderComponent({
				dialogs: [
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: ['passage-1']}],
						passages: ['passage-1']
					}
				],
				windows: {
					'live-preview': windowState,
					'passage-editors-0': windowState
				}
			});
			expect(windows?.get('passage-editors-0')).toEqual(windowState);
			fireEvent.click(screen.getByText('close first'));
			expect(windows?.get('passage-editors-0')).toBeUndefined();
			expect(windows?.get('live-preview')).toEqual(windowState);
			expect(loadEditorLayout(story)?.windows).toEqual({
				'live-preview': windowState
			});
		});

		it('forgets the window of passage editors whose passages are gone when the editor opens', () => {
			renderComponent({
				dialogs: [
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: ['gone']}],
						passages: ['gone']
					}
				],
				windows: {'passage-editors-0': windowState}
			});
			expect(windows?.get('passage-editors-0')).toBeUndefined();
		});

		it('saves again when a passage being edited is renamed', () => {
			const {rerender} = renderComponent({
				dialogs: [
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: ['passage-1']}],
						passages: ['passage-1']
					}
				],
				windows: {}
			});
			const renamed: Story = {
				...story,
				passages: story.passages.map(passage =>
					passage.name === 'passage-1' ? {...passage, name: 'renamed'} : passage
				)
			};

			rerender(
				<EditorLayoutProvider story={renamed}>
					<Harness story={renamed} />
				</EditorLayoutProvider>
			);
			expect(loadEditorLayout(story)?.dialogs).toEqual([
				{
					type: 'passageEditors',
					activeGroupId: 0,
					groups: [{id: 0, passages: ['renamed']}],
					passages: ['renamed']
				}
			]);
		});

		it('scrolls the story map to where it was saved', () => {
			renderComponent({
				dialogs: [],
				scroll: {left: 120, top: 340},
				windows: {}
			});
			expect(screen.getByTestId('scroller').scrollLeft).toBe(120);
			expect(screen.getByTestId('scroller').scrollTop).toBe(340);
		});

		it('leaves the story map alone if nothing was saved', () => {
			renderComponent();
			expect(screen.getByTestId('scroller').scrollLeft).toBe(0);
			expect(screen.getByTestId('scroller').scrollTop).toBe(0);
		});

		it('saves where the story map is scrolled to once it stops moving', () => {
			jest.useFakeTimers();
			renderComponent();

			const scroller = screen.getByTestId('scroller');

			scroller.scrollLeft = 50;
			scroller.scrollTop = 60;
			fireEvent.scroll(scroller);
			act(() => {
				jest.advanceTimersByTime(200);
			});
			expect(loadEditorLayout(story)?.scroll).toBeUndefined();
			scroller.scrollLeft = 70;
			fireEvent.scroll(scroller);
			act(() => {
				jest.advanceTimersByTime(200);
			});
			expect(loadEditorLayout(story)?.scroll).toBeUndefined();
			act(() => {
				jest.advanceTimersByTime(100);
			});
			expect(loadEditorLayout(story)?.scroll).toEqual({left: 70, top: 60});
		});

		it('saves where the story map is scrolled to right away when the page is left', () => {
			jest.useFakeTimers();
			renderComponent();

			const scroller = screen.getByTestId('scroller');

			scroller.scrollLeft = 50;
			fireEvent.scroll(scroller);
			fireEvent(window, new Event('pagehide'));
			expect(loadEditorLayout(story)?.scroll).toEqual({left: 50, top: 0});
		});

		it('saves where the story map is scrolled to right away when it is removed', () => {
			jest.useFakeTimers();

			const {unmount} = renderComponent();
			const scroller = screen.getByTestId('scroller');

			scroller.scrollTop = 80;
			fireEvent.scroll(scroller);
			unmount();
			expect(loadEditorLayout(story)?.scroll).toEqual({left: 0, top: 80});
		});

		it('keeps the scroll position that was saved when something else is saved', () => {
			renderComponent({
				dialogs: [],
				scroll: {left: 120, top: 340},
				windows: {}
			});
			fireEvent.click(screen.getByText('open details'));
			expect(loadEditorLayout(story)?.scroll).toEqual({left: 120, top: 340});
		});

		it('returns the toolbar tab that was saved', () => {
			renderComponent({dialogs: [], toolbarTab: 1, windows: {}});
			expect(screen.getByTestId('default-toolbar-tab')).toHaveTextContent('1');
		});

		it('returns no toolbar tab if none was saved', () => {
			renderComponent();
			expect(screen.getByTestId('default-toolbar-tab')).toHaveTextContent(
				'undefined'
			);
		});

		it('saves the toolbar tab when one is selected', () => {
			renderComponent();
			fireEvent.click(screen.getByText('select tab'));
			expect(loadEditorLayout(story)?.toolbarTab).toBe(2);
		});

		it('saves under a key for the story', () => {
			renderComponent();
			expect(Object.keys(window.localStorage)).toEqual([
				editorLayoutKey(story)
			]);
		});

		it('still saves when used without a provider', () => {
			const DialogsContextProvider =
				jest.requireActual('../../../dialogs').DialogsContextProvider;

			render(
				<DialogsContextProvider>
					<Harness story={story} />
				</DialogsContextProvider>
			);
			fireEvent.click(screen.getByText('open details'));
			expect(loadEditorLayout(story)?.dialogs).toEqual([{type: 'details'}]);
		});
	});
});
