import {act, renderHook} from '@testing-library/react-hooks';
import * as React from 'react';
import {
	fakeLoadedStoryFormat,
	fakeStory,
	fakeUnloadedStoryFormat,
	FakeStateProvider
} from '../../test-util';
import {previewStorageShim} from '../../util/preview';
import {fetchStoryFormatProperties} from '../../util/story-format/fetch-properties';
import {Story} from '../stories';
import {StoryFormat} from '../story-formats';
import {useLivePreview, UseLivePreviewOptions} from '../use-live-preview';

jest.mock('../../util/story-format/fetch-properties');

interface HookProps {
	options?: UseLivePreviewOptions;
	story: Story;
}

describe('useLivePreview', () => {
	const fetchStoryFormatPropertiesMock =
		fetchStoryFormatProperties as jest.Mock;
	let format: StoryFormat;
	let story: Story;

	function renderPreviewHook(
		initialProps: HookProps,
		formats: StoryFormat[] = [format]
	) {
		const wrapper: React.FC = ({children}) => (
			<FakeStateProvider storyFormats={formats}>{children}</FakeStateProvider>
		);

		return renderHook<HookProps, ReturnType<typeof useLivePreview>>(
			({options, story}) => useLivePreview(story, options),
			{initialProps, wrapper}
		);
	}

	// Runs pending timers, then lets the async publish that follows finish.

	async function advance(time: number) {
		await act(async () => {
			jest.advanceTimersByTime(time);
			await Promise.resolve();
			await Promise.resolve();
			await Promise.resolve();
		});
	}

	beforeEach(() => {
		jest.useFakeTimers();
		format = fakeLoadedStoryFormat({}, {source: '<head>{{STORY_DATA}}</head>'});
		story = fakeStory(3);
		story.storyFormat = format.name;
		story.storyFormatVersion = format.version;
		story.startPassage = story.passages[0].id;
	});

	afterEach(() => jest.useRealTimers());

	it('initially returns neither HTML nor an error', () => {
		const {result} = renderPreviewHook({story});

		expect(result.current).toEqual({});
	});

	it("publishes the story with its story format's source without waiting", async () => {
		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.error).toBeUndefined();
		expect(result.current.html).toContain('<tw-storydata');
		expect(result.current.html).toContain(`name="${story.name}"`);

		for (const passage of story.passages) {
			expect(result.current.html).toContain(`name="${passage.name}"`);
		}
	});

	it('adds preview support code to the published story', async () => {
		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(
			result.current.html!.startsWith(
				`<head><script data-twine-preview>${previewStorageShim}</script>`
			)
		).toBe(true);
	});

	it("starts at the story's start passage by default", async () => {
		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.html).toContain('startnode="1"');
	});

	it('starts at the passage specified by the startId option', async () => {
		const {result} = renderPreviewHook({
			story,
			options: {startId: story.passages[2].id}
		});

		await advance(0);
		expect(result.current.html).toContain('startnode="3"');
	});

	it("doesn't ask the story format for its test tools by default", async () => {
		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.html).toContain('options=""');
	});

	it('asks the story format for its test tools if the testTools option is true', async () => {
		const {result} = renderPreviewHook({story, options: {testTools: true}});

		await advance(0);
		expect(result.current.html).toContain('options="debug"');
	});

	it('republishes when the testTools option changes', async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);
		rerender({story, options: {testTools: true}});
		await advance(200);
		expect(result.current.html).toContain('options="debug"');
		rerender({story, options: {testTools: false}});
		await advance(200);
		expect(result.current.html).toContain('options=""');
	});

	it("falls back to the story's start passage if the startId option isn't a passage in the story", async () => {
		const {result} = renderPreviewHook({
			story,
			options: {startId: 'nonexistent'}
		});

		await advance(0);
		expect(result.current.error).toBeUndefined();
		expect(result.current.html).toContain('startnode="1"');
	});

	it('loads the story format if needed', async () => {
		const unloadedFormat = fakeUnloadedStoryFormat({
			name: format.name,
			version: format.version
		});

		fetchStoryFormatPropertiesMock.mockResolvedValue({
			source: 'mock-fetched-source {{STORY_DATA}}'
		});

		const {result} = renderPreviewHook({story}, [unloadedFormat]);

		await advance(0);
		await advance(0);
		expect(fetchStoryFormatPropertiesMock).toHaveBeenCalledWith(
			unloadedFormat.url
		);
		expect(result.current.html).toContain('mock-fetched-source <tw-storydata');
	});

	it("returns an error if the story has no start passage and one isn't set by option", async () => {
		story.startPassage = 'nonexistent';

		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.error).toBeInstanceOf(Error);
		expect(result.current.html).toBeUndefined();
	});

	it("doesn't return an error if the story has no start passage, but one is set by option", async () => {
		story.startPassage = 'nonexistent';

		const {result} = renderPreviewHook({
			story,
			options: {startId: story.passages[1].id}
		});

		await advance(0);
		expect(result.current.error).toBeUndefined();
		expect(result.current.html).toContain('startnode="2"');
	});

	it("returns an error if the story's format doesn't exist", async () => {
		story.storyFormatVersion = 'nonexistent';

		const {result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.error).toBeInstanceOf(Error);
	});

	it('republishes after a delay when the story changes', async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);

		const oldHtml = result.current.html;
		const changed: Story = {
			...story,
			passages: [
				{...story.passages[0], text: 'mock-changed-text'},
				...story.passages.slice(1)
			]
		};

		rerender({story: changed});
		await advance(199);
		expect(result.current.html).toBe(oldHtml);
		await advance(1);
		expect(result.current.html).not.toBe(oldHtml);
		expect(result.current.html).toContain('mock-changed-text');
	});

	it('uses the delay option', async () => {
		const {rerender, result} = renderPreviewHook({
			story,
			options: {delay: 1000}
		});

		await advance(0);

		const oldHtml = result.current.html;
		const changed: Story = {...story, name: 'mock-changed-name'};

		rerender({story: changed, options: {delay: 1000}});
		await advance(999);
		expect(result.current.html).toBe(oldHtml);
		await advance(1);
		expect(result.current.html).toContain('mock-changed-name');
	});

	it('only publishes once after a burst of changes', async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);

		const oldHtml = result.current.html;

		rerender({story: {...story, name: 'mock-change-1'}});
		await advance(150);
		rerender({story: {...story, name: 'mock-change-2'}});
		await advance(150);
		expect(result.current.html).toBe(oldHtml);
		await advance(50);
		expect(result.current.html).toContain('mock-change-2');
		expect(result.current.html).not.toContain('mock-change-1');
	});

	it('republishes when the startId option changes', async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);
		expect(result.current.html).toContain('startnode="1"');
		rerender({story, options: {startId: story.passages[1].id}});
		await advance(200);
		expect(result.current.html).toContain('startnode="2"');
	});

	it("doesn't change its result when a story change wouldn't affect how it plays", async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);

		const oldResult = result.current;

		expect(oldResult.html).not.toBeUndefined();
		rerender({
			story: {
				...story,
				passages: story.passages.map(passage => ({
					...passage,
					height: passage.height + 100,
					highlighted: !passage.highlighted,
					left: passage.left + 100,
					selected: !passage.selected,
					top: passage.top + 100,
					width: passage.width + 100
				})),
				zoom: story.zoom + 1
			}
		});
		await advance(200);
		expect(result.current).toBe(oldResult);
	});

	it('keeps the last HTML when a later publish fails, then recovers', async () => {
		const {rerender, result} = renderPreviewHook({story});

		await advance(0);

		const oldHtml = result.current.html;

		rerender({story: {...story, startPassage: 'nonexistent'}});
		await advance(200);
		expect(result.current.error).toBeInstanceOf(Error);
		expect(result.current.html).toBe(oldHtml);
		rerender({story});
		await advance(200);
		expect(result.current.error).toBeUndefined();
		expect(result.current.html).toBe(oldHtml);
	});

	it("doesn't publish after it's unmounted", async () => {
		const {result, unmount} = renderPreviewHook({story});

		unmount();
		await advance(0);
		expect(result.current).toEqual({});
	});
});
