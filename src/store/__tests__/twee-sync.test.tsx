import {act, render} from '@testing-library/react';
import * as React from 'react';
import {FakeStateProvider, fakeStory} from '../../test-util';
import {isElectronRenderer} from '../../util/is-electron';
import {storyToTwee} from '../../util/twee';
import {PrefsDispatch, usePrefsContext} from '../prefs';
import {StoriesDispatch, Story, useStoriesContext} from '../stories';
import {TweeSync, tweeFileContents, useTweeSync} from '../twee-sync';

jest.mock('../../util/is-electron');

describe('tweeFileContents', () => {
	it("returns a story's Twee with a newline at the end", () => {
		const story = fakeStory(2);

		// Force a story script, which leaves the Twee without a trailing newline.

		story.script = 'mock-script';
		story.stylesheet = '';

		const twee = storyToTwee(story);

		expect(twee.endsWith('\n')).toBe(false);
		expect(tweeFileContents(story)).toBe(twee + '\n');
	});

	it("doesn't add a newline if the Twee already ends with one", () => {
		const story = fakeStory(2);

		story.script = '';
		story.stylesheet = '';

		const twee = storyToTwee(story);

		expect(twee.endsWith('\n')).toBe(true);
		expect(tweeFileContents(story)).toBe(twee);
	});
});

describe('<TweeSync>', () => {
	const isElectronRendererMock = isElectronRenderer as jest.Mock;
	let prefsDispatch: PrefsDispatch;
	let storiesDispatch: StoriesDispatch;
	let currentStories: Story[];
	let twineElectron: {
		deleteStoryTwee: jest.Mock;
		renameStoryTwee: jest.Mock;
		saveStoryTwee: jest.Mock;
	};
	let stories: Story[];

	// Gives tests access to state.

	const StateAccess: React.FC = () => {
		const prefsContext = usePrefsContext();
		const storiesContext = useStoriesContext();

		prefsDispatch = prefsContext.dispatch;
		storiesDispatch = storiesContext.dispatch;
		currentStories = storiesContext.stories;
		return null;
	};

	const CustomDelay: React.FC<{delay: number}> = ({delay}) => {
		useTweeSync(delay);
		return null;
	};

	function renderComponent(tweeSync = true, children = <TweeSync />) {
		return render(
			<FakeStateProvider prefs={{tweeSync}} stories={stories}>
				<StateAccess />
				{children}
			</FakeStateProvider>
		);
	}

	function advance(time = 500) {
		act(() => {
			jest.advanceTimersByTime(time);
		});
	}

	function expectNoCalls() {
		expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
		expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
		expect(twineElectron.saveStoryTwee).not.toHaveBeenCalled();
	}

	// Returns the current version of a story in state.

	function current(story: Story) {
		const result = currentStories.find(({id}) => id === story.id);

		if (!result) {
			throw new Error('Story is not in state');
		}

		return result;
	}

	beforeEach(() => {
		jest.useFakeTimers();
		isElectronRendererMock.mockReturnValue(true);
		twineElectron = {
			deleteStoryTwee: jest.fn(),
			renameStoryTwee: jest.fn(),
			saveStoryTwee: jest.fn()
		};
		(window as any).twineElectron = twineElectron;

		// The stories need names that will have different file names.

		stories = [fakeStory(2), fakeStory(2)];
		stories[0].name = 'Mock Story 1';
		stories[1].name = 'Mock Story 2';
	});

	afterEach(() => {
		delete (window as any).twineElectron;
		jest.useRealTimers();
	});

	it('renders nothing', () => {
		const {container} = render(<TweeSync />);

		expect(container.innerHTML).toBe('');
	});

	describe('when the tweeSync preference is off', () => {
		it('does nothing', () => {
			renderComponent(false);
			advance();
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[0].id})
			);
			advance();
			expectNoCalls();
		});
	});

	describe('when not in an Electron context', () => {
		it('does nothing', () => {
			isElectronRendererMock.mockReturnValue(false);
			renderComponent();
			advance();
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[0].id})
			);
			advance();
			expectNoCalls();
		});
	});

	describe("when the Electron bridge doesn't exist or doesn't support Twee files", () => {
		it("doesn't throw an error if the bridge doesn't exist", () => {
			delete (window as any).twineElectron;
			expect(() => {
				renderComponent();
				advance();
			}).not.toThrow();
		});

		it("doesn't throw an error if the bridge has no saveStoryTwee function", () => {
			(window as any).twineElectron = {};
			expect(() => {
				renderComponent();
				advance();
			}).not.toThrow();
		});
	});

	describe('when the tweeSync preference is on in an Electron context', () => {
		it('does nothing immediately', () => {
			renderComponent();
			advance(499);
			expectNoCalls();
		});

		it("saves every story's Twee after a delay", () => {
			renderComponent();
			advance();
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: stories[0].name},
					tweeFileContents(stories[0])
				],
				[
					{id: stories[1].id, name: stories[1].name},
					tweeFileContents(stories[1])
				]
			]);
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
		});

		it('saves Twee that ends with a newline', () => {
			stories[0].script = 'mock-script';
			stories[0].stylesheet = '';
			renderComponent();
			advance();
			expect(
				twineElectron.saveStoryTwee.mock.calls[0][1].endsWith('mock-script\n')
			).toBe(true);
		});

		it('uses the delay passed to useTweeSync()', () => {
			renderComponent(true, <CustomDelay delay={2000} />);
			advance(1999);
			expectNoCalls();
			advance(1);
			expect(twineElectron.saveStoryTwee).toHaveBeenCalledTimes(2);
		});

		it("doesn't save anything more if nothing changes", () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			advance(5000);
			expectNoCalls();
		});

		it("doesn't save anything if it's unmounted before the delay passes", () => {
			const {unmount} = renderComponent();

			unmount();
			advance();
			expectNoCalls();
		});

		it("saves only a story whose Twee has changed when it's edited", () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[1].passages[0].id,
					props: {text: 'mock-changed-text'},
					storyId: stories[1].id
				})
			);
			expectNoCalls();
			advance();
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[1].id, name: stories[1].name},
					tweeFileContents(current(stories[1]))
				]
			]);
			expect(twineElectron.saveStoryTwee.mock.calls[0][1]).toContain(
				'mock-changed-text'
			);
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
		});

		it('saves once after a burst of changes', () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();

			for (const text of ['mock-change-1', 'mock-change-2', 'mock-change-3']) {
				act(() =>
					storiesDispatch({
						type: 'updatePassage',
						passageId: stories[0].passages[0].id,
						props: {text},
						storyId: stories[0].id
					})
				);
				advance(400);
			}

			expectNoCalls();
			advance(100);
			expect(twineElectron.saveStoryTwee).toHaveBeenCalledTimes(1);
			expect(twineElectron.saveStoryTwee.mock.calls[0][1]).toContain(
				'mock-change-3'
			);
		});

		it("doesn't save a story when a change doesn't affect its Twee", () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[0].passages[0].id,
					props: {
						highlighted: !stories[0].passages[0].highlighted,
						selected: !stories[0].passages[0].selected
					},
					storyId: stories[0].id
				})
			);
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {selected: !stories[0].selected},
					storyId: stories[0].id
				})
			);
			advance();
			expectNoCalls();
		});

		it('saves a story that is created', () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'createStory',
					props: {name: 'Mock Story 3'}
				})
			);
			advance();

			const created = currentStories.find(({name}) => name === 'Mock Story 3')!;

			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[{id: created.id, name: 'Mock Story 3'}, tweeFileContents(created)]
			]);
		});

		it("renames a story's Twee file, then saves it, when the story is renamed", () => {
			const calls: string[] = [];

			twineElectron.renameStoryTwee.mockImplementation(() =>
				calls.push('rename')
			);
			twineElectron.saveStoryTwee.mockImplementation(() => calls.push('save'));
			renderComponent();
			advance();
			calls.length = 0;
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {name: 'Mock Renamed Story'},
					storyId: stories[0].id
				})
			);
			advance();
			expect(twineElectron.renameStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: 'Mock Story 1'},
					{id: stories[0].id, name: 'Mock Renamed Story'}
				]
			]);
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: 'Mock Renamed Story'},
					tweeFileContents(current(stories[0]))
				]
			]);
			expect(calls).toEqual(['rename', 'save']);
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
		});

		it("doesn't rename a story's Twee file, but saves it, when a rename doesn't change its file name", () => {
			stories[0].name = 'Mock Story?';
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {name: 'Mock Story!'},
					storyId: stories[0].id
				})
			);
			advance();
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: 'Mock Story!'},
					tweeFileContents(current(stories[0]))
				]
			]);
		});

		it('renames from the last synced name when a story is renamed more than once before syncing', () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();

			for (const name of ['Mock Renamed 1', 'Mock Renamed 2']) {
				act(() =>
					storiesDispatch({
						type: 'updateStory',
						props: {name},
						storyId: stories[0].id
					})
				);
			}

			advance();
			expect(twineElectron.renameStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: 'Mock Story 1'},
					{id: stories[0].id, name: 'Mock Renamed 2'}
				]
			]);
			expect(twineElectron.saveStoryTwee).toHaveBeenCalledTimes(1);
		});

		it("deletes a story's Twee file when the story is deleted", () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[0].id})
			);
			expectNoCalls();
			advance();
			expect(twineElectron.deleteStoryTwee.mock.calls).toEqual([
				[{id: stories[0].id, name: stories[0].name}]
			]);
			expect(twineElectron.saveStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();

			// It should only happen once.

			twineElectron.deleteStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[1].passages[0].id,
					props: {text: 'mock-changed-text'},
					storyId: stories[1].id
				})
			);
			advance();
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
		});

		it('deletes the Twee file under the name the story was last synced with', () => {
			renderComponent();
			advance();
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {name: 'Mock Renamed Story'},
					storyId: stories[0].id
				})
			);
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[0].id})
			);
			advance();
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.deleteStoryTwee.mock.calls).toEqual([
				[{id: stories[0].id, name: 'Mock Story 1'}]
			]);
		});

		it("doesn't touch files for a story deleted before it was ever synced", () => {
			renderComponent();
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[0].id})
			);
			advance();
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[1].id, name: stories[1].name},
					tweeFileContents(stories[1])
				]
			]);
		});

		it('saves pending changes immediately when the window is about to unload', () => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[0].passages[0].id,
					props: {text: 'mock-changed-text'},
					storyId: stories[0].id
				})
			);
			expectNoCalls();
			act(() => {
				window.dispatchEvent(new Event('beforeunload'));
			});
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: stories[0].name},
					tweeFileContents(current(stories[0]))
				]
			]);

			// The pending sync shouldn't repeat the save.

			twineElectron.saveStoryTwee.mockClear();
			advance();
			expectNoCalls();
		});

		it('stops listening for the window unloading when unmounted', () => {
			const {unmount} = renderComponent();

			unmount();
			window.dispatchEvent(new Event('beforeunload'));
			expectNoCalls();
		});
	});

	describe('when the tweeSync preference is turned off', () => {
		beforeEach(() => {
			renderComponent();
			advance();
			twineElectron.saveStoryTwee.mockClear();
			act(() => prefsDispatch({type: 'update', name: 'tweeSync', value: false}));
		});

		it('stops updating files', () => {
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[0].passages[0].id,
					props: {text: 'mock-changed-text'},
					storyId: stories[0].id
				})
			);
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {name: 'Mock Renamed Story'},
					storyId: stories[0].id
				})
			);
			act(() =>
				storiesDispatch({type: 'deleteStory', storyId: stories[1].id})
			);
			advance();
			act(() => {
				window.dispatchEvent(new Event('beforeunload'));
			});
			expectNoCalls();
		});

		it('cancels a pending update', () => {
			act(() => prefsDispatch({type: 'update', name: 'tweeSync', value: true}));
			act(() =>
				storiesDispatch({
					type: 'updatePassage',
					passageId: stories[0].passages[0].id,
					props: {text: 'mock-changed-text'},
					storyId: stories[0].id
				})
			);
			act(() => prefsDispatch({type: 'update', name: 'tweeSync', value: false}));
			advance();
			expectNoCalls();
		});

		it('saves every story again, without renaming or deleting files, when turned back on', () => {
			act(() =>
				storiesDispatch({
					type: 'updateStory',
					props: {name: 'Mock Renamed Story'},
					storyId: stories[0].id
				})
			);
			act(() => prefsDispatch({type: 'update', name: 'tweeSync', value: true}));
			expectNoCalls();
			advance();
			expect(twineElectron.saveStoryTwee.mock.calls).toEqual([
				[
					{id: stories[0].id, name: 'Mock Renamed Story'},
					tweeFileContents(current(stories[0]))
				],
				[
					{id: stories[1].id, name: stories[1].name},
					tweeFileContents(current(stories[1]))
				]
			]);
			expect(twineElectron.renameStoryTwee).not.toHaveBeenCalled();
			expect(twineElectron.deleteStoryTwee).not.toHaveBeenCalled();
		});
	});
});
