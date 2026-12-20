import {renderHook} from '@testing-library/react-hooks';
import {useStoryLaunch} from '../use-story-launch';
import {isElectronRenderer} from '../../util/is-electron';
import {usePublishing} from '../use-publishing';
import {isRemoteStorage} from '../../util/storage-mode';
import {flushSaves} from '../persistence/remote/save-status';
import {remotePassageId} from '../persistence/remote/stories/ids';
import {flushLocalWrites} from '../persistence/remote/stories/story-files';
import {useStoriesContext} from '../stories';
import {fakeStory} from '../../test-util';

jest.mock('../use-publishing');
jest.mock('../../util/is-electron');
jest.mock('../../util/storage-mode');
jest.mock('../persistence/remote/save-status');
jest.mock('../persistence/remote/stories/story-files');
jest.mock('../stories', () => ({
	...jest.requireActual('../stories'),
	useStoriesContext: jest.fn()
}));

describe('useStoryLaunch', () => {
	const isElectronRendererMock = isElectronRenderer as jest.Mock;
	const usePublishingMock = usePublishing as jest.Mock;
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const flushLocalWritesMock = flushLocalWrites as jest.Mock;
	const flushSavesMock = flushSaves as jest.Mock;
	const useStoriesContextMock = useStoriesContext as jest.Mock;
	let openSpy: jest.SpyInstance;

	beforeEach(() => {
		isRemoteStorageMock.mockReturnValue(false);
		flushLocalWritesMock.mockResolvedValue(undefined);
		flushSavesMock.mockResolvedValue(undefined);
		useStoriesContextMock.mockReturnValue({dispatch: jest.fn(), stories: []});
		usePublishingMock.mockReturnValue({
			proofStory: (storyId: string) =>
				Promise.resolve(`mock-proofed-story-${storyId}`),
			publishStory: (storyId: string, options: any) =>
				Promise.resolve(
					`mock-published-story-${storyId}-${JSON.stringify(options)}`
				)
		});
	});

	describe('in a browser context', () => {
		beforeEach(() => {
			openSpy = jest.fn();
			isElectronRendererMock.mockReturnValue(false);
			(window as any).open = openSpy;
		});

		it('opens a new browser window when playing a story', () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openSpy).not.toHaveBeenCalled();
			result.current.playStory('mock-story-id');
			expect(openSpy.mock.calls).toEqual([
				['#/stories/mock-story-id/play', '_blank']
			]);
		});

		it('opens a new browser window when proofing a story', () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openSpy).not.toHaveBeenCalled();
			result.current.proofStory('mock-story-id');
			expect(openSpy.mock.calls).toEqual([
				['#/stories/mock-story-id/proof', '_blank']
			]);
		});

		it('opens a new browser window when testing a story', () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openSpy).not.toHaveBeenCalled();
			result.current.testStory('mock-story-id');
			expect(openSpy.mock.calls).toEqual([
				['#/stories/mock-story-id/test', '_blank']
			]);
		});
	});

	describe('in a browser context where stories are kept in online storage', () => {
		const story = fakeStory(2);
		let finishSaving: () => void;
		let tab: {location: {href: string}};

		beforeEach(() => {
			story.ifid = 'D674C58C-DEFA-4F70-B7A2-27742230C0FC';
			story.id = 'mock-local-id';
			tab = {location: {href: 'about:blank'}};
			openSpy = jest.fn(() => tab);
			(window as any).open = openSpy;
			isElectronRendererMock.mockReturnValue(false);
			isRemoteStorageMock.mockReturnValue(true);
			useStoriesContextMock.mockReturnValue({
				dispatch: jest.fn(),
				stories: [story]
			});
			flushSavesMock.mockReturnValue(
				new Promise<void>(resolve => (finishSaving = resolve))
			);
		});

		it('opens a blank tab right away, then sends it to the story once everything is saved', async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.playStory(story.id);

			expect(openSpy.mock.calls).toEqual([['about:blank', '_blank']]);
			expect(flushSavesMock).toHaveBeenCalledTimes(1);
			expect(tab.location.href).toBe('about:blank');
			finishSaving();
			await launched;
			expect(tab.location.href).toBe(
				'http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/play'
			);
			expect(openSpy).toHaveBeenCalledTimes(1);
		});

		it('puts the latest changes in the offline copy first, for when they could not be saved online', async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.playStory(story.id);
			let finishCopying!: () => void;

			flushLocalWritesMock.mockReturnValue(
				new Promise<void>(resolve => (finishCopying = resolve))
			);
			expect(flushLocalWritesMock).not.toHaveBeenCalled();
			finishSaving();
			await Promise.resolve();
			await Promise.resolve();
			expect(flushLocalWritesMock).toHaveBeenCalledTimes(1);
			expect(tab.location.href).toBe('about:blank');
			finishCopying();
			await launched;
			expect(tab.location.href).toBe(
				'http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/play'
			);
		});

		it('does the same when proofing a story', async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.proofStory(story.id);

			expect(tab.location.href).toBe('about:blank');
			finishSaving();
			await launched;
			expect(tab.location.href).toBe(
				'http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/proof'
			);
		});

		it('does the same when testing a story', async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.testStory(story.id);

			finishSaving();
			await launched;
			expect(tab.location.href).toBe(
				'http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/test'
			);
		});

		it('uses the ID a passage will have in the new tab when testing from it', async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.testStory(story.id, story.passages[1].id);

			finishSaving();
			await launched;
			expect(tab.location.href).toBe(
				`http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/test/${remotePassageId(
					'd674c58c-defa-4f70-b7a2-27742230c0fc',
					story.passages[1].name
				)}`
			);
		});

		it("uses IDs as given for a story it doesn't know", async () => {
			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.testStory(
				'mock-story-id',
				'mock-passage-id'
			);

			finishSaving();
			await launched;
			expect(tab.location.href).toBe(
				'http://localhost/#/stories/mock-story-id/test/mock-passage-id'
			);
		});

		it('opens the story directly after saving if the blank tab was blocked', async () => {
			openSpy = jest.fn(() => null);
			(window as any).open = openSpy;

			const {result} = renderHook(() => useStoryLaunch());
			const launched = result.current.playStory(story.id);

			expect(openSpy).toHaveBeenCalledTimes(1);
			finishSaving();
			await launched;
			expect(openSpy.mock.calls).toEqual([
				['about:blank', '_blank'],
				[
					'http://localhost/#/stories/d674c58c-defa-4f70-b7a2-27742230c0fc/play',
					'_blank'
				]
			]);
		});
	});

	describe('in an Electron context', () => {
		let openHtmlWithScratchFile: jest.SpyInstance;

		beforeEach(() => {
			openHtmlWithScratchFile = jest.fn();
			isElectronRendererMock.mockReturnValue(true);
			(window as any).twineElectron = {openHtmlWithScratchFile};
		});

		it('calls openHtmlWithScratchFile() on the twineElectron global when playing a story', async () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openHtmlWithScratchFile).not.toHaveBeenCalled();
			await result.current.playStory('mock-story-id');
			expect(openHtmlWithScratchFile.mock.calls).toEqual([
				[
					'mock-published-story-mock-story-id-undefined',
					'play-mock-story-id.html'
				]
			]);
		});

		it('throws an error when playing a story if the twineElectron global is not present', () => {
			delete (window as any).twineElectron;

			const {result} = renderHook(() => useStoryLaunch());

			expect(() => result.current.playStory('mock-story-id')).toThrow();
		});

		it('calls openHtmlWithScratchFile() on the twineElectron global when proofing a story', async () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openHtmlWithScratchFile).not.toHaveBeenCalled();
			await result.current.proofStory('mock-story-id');
			expect(openHtmlWithScratchFile.mock.calls).toEqual([
				['mock-proofed-story-mock-story-id', 'proof-mock-story-id.html']
			]);
		});

		it('throws an error when proofing a story if the twineElectron global is not present', () => {
			delete (window as any).twineElectron;

			const {result} = renderHook(() => useStoryLaunch());

			expect(() => result.current.proofStory('mock-story-id')).toThrow();
		});

		it('calls openHtmlWithScratchFile() on the twineElectron global when testing a story', async () => {
			const {result} = renderHook(() => useStoryLaunch());

			expect(openHtmlWithScratchFile).not.toHaveBeenCalled();
			await result.current.testStory('mock-story-id');
			expect(openHtmlWithScratchFile.mock.calls).toEqual([
				[
					'mock-published-story-mock-story-id-{"formatOptions":"debug"}',
					'test-mock-story-id.html'
				]
			]);
		});

		it('throws an error when testing a story if the twineElectron global is not present', () => {
			delete (window as any).twineElectron;

			const {result} = renderHook(() => useStoryLaunch());

			expect(() => result.current.testStory('mock-story-id')).toThrow();
		});
	});
});
