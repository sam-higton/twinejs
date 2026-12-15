import {act, fireEvent, render, screen} from '@testing-library/react';
import {createMemoryHistory} from 'history';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Helmet} from 'react-helmet';
import {Route, Router} from 'react-router-dom';
import {Story, useStoriesContext} from '../../../store/stories';
import {
	fakeLoadedStoryFormat,
	FakeStateProvider,
	FakeStateProviderProps,
	fakeStory,
	StoryInspector
} from '../../../test-util';
import {
	editorLayoutKey,
	loadEditorLayout,
	saveEditorLayout
} from '../editor-layout';
import {InnerStoryEditRoute, StoryEditRoute} from '../story-edit-route';
import {useZoomShortcuts} from '../use-zoom-shortcuts';

jest.mock('../toolbar/story-edit-toolbar');
jest.mock('../../../dialogs/passage-edit/passage-edit-stack');
jest.mock('../use-zoom-shortcuts');
jest.mock('../../../components/passage/passage-map/passage-map');

const TestStoryEditRoute: React.FC<{outer?: boolean}> = ({outer}) => {
	const {stories} = useStoriesContext();

	return (
		<Router
			history={createMemoryHistory({
				initialEntries: [`/stories/${stories[0].id}`]
			})}
		>
			<Route path="/stories/:storyId">
				{outer ? <StoryEditRoute /> : <InnerStoryEditRoute />}
				<StoryInspector />
			</Route>
		</Router>
	);
};

describe('<StoryEditRoute>', () => {
	const useZoomShortcutsMock = useZoomShortcuts as jest.Mock;

	beforeEach(() => window.localStorage.clear());
	afterAll(() => window.localStorage.clear());

	async function renderComponent(
		story: Story,
		contexts?: FakeStateProviderProps,
		outer?: boolean
	) {
		const format = fakeLoadedStoryFormat();

		format.name = story.storyFormat;
		format.version = story.storyFormatVersion;

		jest.useFakeTimers();

		const result = render(
			<FakeStateProvider
				{...contexts}
				stories={[story]}
				storyFormats={[format]}
			>
				<TestStoryEditRoute outer={outer} />
			</FakeStateProvider>
		);

		act(() => {
			jest.runAllTimers();
		});

		jest.useRealTimers();

		// Need this because of <PromptButton>
		await act(async () => Promise.resolve());
		return result;
	}

	it('sets the document title to the story name', async () => {
		const story = fakeStory();

		await renderComponent(story);
		expect(Helmet.peek().title).toBe(story.name);
	});

	it('displays the toolbar', async () => {
		await renderComponent(fakeStory());
		expect(screen.getByTestId('mock-story-edit-toolbar')).toBeInTheDocument();
	});

	it('displays a passage map', async () => {
		await renderComponent(fakeStory());
		expect(screen.getByTestId('mock-passage-map')).toBeInTheDocument();
	});

	it('sets up zoom keyboard shortcuts', async () => {
		await renderComponent(fakeStory());
		expect(useZoomShortcutsMock).toHaveBeenCalled();
	});

	describe('remembering how the editor is set up', () => {
		it('saves it under a key for the story', async () => {
			const story = fakeStory();

			await renderComponent(story);
			expect(Object.keys(window.localStorage)).toEqual([
				editorLayoutKey(story)
			]);
			expect(loadEditorLayout(story)).toEqual({
				dialogs: [],
				scroll: undefined,
				toolbarTab: undefined,
				windows: {}
			});
		});

		it('saves the toolbar tab when one is selected', async () => {
			const story = fakeStory();

			await renderComponent(story);
			fireEvent.click(screen.getByText('onSelectTab'));
			expect(loadEditorLayout(story)?.toolbarTab).toBe(3);
		});

		it("doesn't open any dialogs if nothing was saved", async () => {
			await renderComponent(fakeStory(), undefined, true);
			expect(
				screen.queryByTestId('mock-passage-edit-stack')
			).not.toBeInTheDocument();
		});

		it('opens the passage editors that were saved', async () => {
			const story = fakeStory(3);

			saveEditorLayout(story, {
				dialogs: [
					{
						type: 'passageEditors',
						groups: [
							{
								id: 0,
								passages: [story.passages[2].name, story.passages[0].name]
							}
						],
						passages: [story.passages[2].name, story.passages[0].name]
					}
				],
				windows: {}
			});
			await renderComponent(story, undefined, true);
			expect(
				screen.getByTestId('mock-passage-edit-stack').dataset.passageIds
			).toBe(JSON.stringify([story.passages[2].id, story.passages[0].id]));
		});

		it('selects the toolbar tab that was saved', async () => {
			const story = fakeStory();

			saveEditorLayout(story, {dialogs: [], toolbarTab: 2, windows: {}});
			await renderComponent(story, undefined, true);
			expect(
				screen.getByTestId('mock-story-edit-toolbar').dataset.defaultTabIndex
			).toBe('2');
		});

		it("doesn't restore what was saved for another story", async () => {
			const other = fakeStory(1);

			saveEditorLayout(other, {
				dialogs: [
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: [other.passages[0].name]}],
						passages: [other.passages[0].name]
					}
				],
				toolbarTab: 2,
				windows: {}
			});
			await renderComponent(fakeStory(), undefined, true);
			expect(
				screen.queryByTestId('mock-passage-edit-stack')
			).not.toBeInTheDocument();
			expect(
				screen.getByTestId('mock-story-edit-toolbar').dataset.defaultTabIndex
			).toBeUndefined();
		});
	});

	it('is accessible', async () => {
		const {container} = await renderComponent(fakeStory());

		expect(await axe(container)).toHaveNoViolations();
	});
});
