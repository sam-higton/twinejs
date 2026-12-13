import {app, dialog, ipcMain} from 'electron';
import {initIpc} from '../ipc';
import {loadPrefs} from '../prefs';
import {saveJsonFile} from '../json-file';
import {openHtmlWithScratchFile} from '../scratch-file';
import {
	deleteStory,
	loadStories,
	renameStory,
	saveStoryHtml
} from '../story-file';
import {Story} from '../../../store/stories';
import {fakePendingStoryFormat, fakePrefs, fakeStory} from '../../../test-util';
import {loadStoryFormats} from '../story-formats';
import {deleteStoryTwee, renameStoryTwee, saveStoryTwee} from '../twee-file';

jest.mock('../json-file');
jest.mock('../prefs');
jest.mock('../scratch-file');
jest.mock('../story-file');
jest.mock('../story-formats');
jest.mock('../twee-file');

// Lets queued promise chains settle.

function resolveAllPromises() {
	return new Promise(resolve => setTimeout(resolve, 0));
}

describe('initIpc()', () => {
	const deleteStoryMock = deleteStory as jest.Mock;
	const loadPrefsMock = loadPrefs as jest.Mock;
	const handleMock = ipcMain.handle as jest.Mock;
	const loadStoriesMock = loadStories as jest.Mock;
	const loadStoryFormatsMock = loadStoryFormats as jest.Mock;
	const onMock = ipcMain.on as jest.Mock;
	const appOnMock = app.on as jest.Mock;
	const openWithScratchFileMock = openHtmlWithScratchFile as jest.Mock;
	const renameStoryMock = renameStory as jest.Mock;
	const saveJsonFileMock = saveJsonFile as jest.Mock;
	const saveStoryHtmlMock = saveStoryHtml as jest.Mock;
	const deleteStoryTweeMock = deleteStoryTwee as jest.Mock;
	const renameStoryTweeMock = renameStoryTwee as jest.Mock;
	const saveStoryTweeMock = saveStoryTwee as jest.Mock;
	const showErrorBoxMock = dialog.showErrorBox as jest.Mock;

	beforeEach(() => {
		saveStoryHtmlMock.mockResolvedValue(undefined);
		initIpc();
	});

	describe('the listener it adds for delete-story events', () => {
		let listener: any[];
		let story: Story;

		beforeEach(() => {
			listener = onMock.mock.calls.find(call => call[0] === 'delete-story');
			story = fakeStory();
		});

		it('calls deleteStory()', async () => {
			expect(listener).not.toBeUndefined();
			listener[1]({sender: {send: jest.fn()}}, story);
			expect(deleteStoryMock).toHaveBeenCalledWith(story);
		});

		it('sends back a story-deleted event', async () => {
			const send = jest.fn();

			expect(listener).not.toBeUndefined();
			await listener[1]({sender: {send}}, story, 'test-story-html');
			expect(send.mock.calls).toEqual([['story-deleted', story]]);
		});
	});

	describe('the handler it adds for load-prefs events', () => {
		it('returns the value of loadPrefs() if it does not throw', async () => {
			const prefs = fakePrefs();
			loadPrefsMock.mockReturnValue(prefs);

			const listener = handleMock.mock.calls.find(
				call => call[0] === 'load-prefs'
			);

			expect(listener).not.toBeUndefined();
			expect(await listener[1]()).toEqual(prefs);
			expect(loadPrefsMock).toHaveBeenCalledTimes(1);
		});

		it('returns an empty object if loadPrefs() throws an error', async () => {
			jest.spyOn(console, 'warn').mockReturnValue();
			loadPrefsMock.mockImplementation(() => {
				throw new Error();
			});

			const listener = handleMock.mock.calls.find(
				call => call[0] === 'load-prefs'
			);

			expect(listener).not.toBeUndefined();
			expect(await listener[1]()).toEqual({});
		});
	});

	it('adds a handler for load-stories that calls loadStories()', async () => {
		const stories = [fakeStory(), fakeStory()];

		loadStoriesMock.mockReturnValue(stories);

		const listener = handleMock.mock.calls.find(
			call => call[0] === 'load-stories'
		);

		expect(await listener[1]()).toEqual(stories);
		expect(loadStoriesMock).toHaveBeenCalledTimes(1);
	});

	describe('the handler it adds for load-story-formats events', () => {
		it('returns the value of loadStoryFormats() if it does not throw', async () => {
			const formats = [fakePendingStoryFormat(), fakePendingStoryFormat()];

			loadStoryFormatsMock.mockReturnValue(formats);

			const listener = handleMock.mock.calls.find(
				call => call[0] === 'load-story-formats'
			);

			expect(listener).not.toBeUndefined();
			expect(await listener[1]()).toEqual(formats);
			expect(loadStoryFormatsMock).toHaveBeenCalledTimes(1);
		});

		it('returns an empty array if loadStoryFormats() throws an error', async () => {
			jest.spyOn(console, 'warn').mockReturnValue();
			loadStoryFormatsMock.mockImplementation(() => {
				throw new Error();
			});

			const listener = handleMock.mock.calls.find(
				call => call[0] === 'load-story-formats'
			);

			expect(listener).not.toBeUndefined();
			expect(await listener[1]()).toEqual([]);
		});
	});

	it('adds a listener for open-html-with-scratch-file events that calls openWithScratchFile()', async () => {
		const listener = onMock.mock.calls.find(
			call => call[0] === 'open-html-with-scratch-file'
		);

		expect(listener).not.toBeUndefined();
		listener[1]({}, 'test-file-contents', 'test-filename');
		expect(openWithScratchFileMock).toHaveBeenCalledWith(
			'test-file-contents',
			'test-filename'
		);
	});

	describe('the listener it adds for rename-story events', () => {
		let listener: any[];
		let newStory: Story;
		let oldStory: Story;

		beforeEach(() => {
			listener = onMock.mock.calls.find(call => call[0] === 'rename-story');
			oldStory = fakeStory();
			newStory = {...oldStory, name: 'new-name'};
		});

		it('calls renameStory()', async () => {
			expect(listener).not.toBeUndefined();
			listener[1]({sender: {send: jest.fn()}}, oldStory, newStory);
			expect(renameStoryMock.mock.calls).toEqual([[oldStory, newStory]]);
		});

		it('sends back a story-renamed event', async () => {
			const send = jest.fn();

			expect(listener).not.toBeUndefined();
			await listener[1]({sender: {send}}, oldStory, newStory);
			expect(send.mock.calls).toEqual([['story-renamed', oldStory, newStory]]);
		});
	});

	it('adds a listener for save-json events that calls openWithTempFile()', async () => {
		const listener = onMock.mock.calls.find(call => call[0] === 'save-json');
		const testData = {};

		expect(listener).not.toBeUndefined();
		listener[1]({}, 'test-filename', testData);
		expect(saveJsonFileMock).toHaveBeenCalledWith('test-filename', testData);
	});

	describe('the listener it adds for save-story-html events', () => {
		let listener: any[];
		let story: Story;

		beforeEach(() => {
			jest.useFakeTimers();
			jest.spyOn(console, 'log').mockReturnValue();
			listener = onMock.mock.calls.find(call => call[0] === 'save-story-html');
			story = fakeStory();
		});

		afterEach(() => {
			jest.clearAllTimers();
			jest.useRealTimers();
		});

		it('calls saveStoryHtml()', async () => {
			expect(listener).not.toBeUndefined();
			await listener[1]({sender: {send: jest.fn()}}, story, 'test-story-html');
			jest.advanceTimersByTime(1000);
			expect(saveStoryHtmlMock).toHaveBeenCalledWith(story, 'test-story-html');
		});

		it('debounces calls to saveStoryHtml() for the same story ID with both leading and trailing calls', async () => {
			saveStoryHtmlMock.mockImplementation(() => new Promise(() => {}));
			listener[1]({sender: {send: jest.fn()}}, story, 'test-story-html-1');
			listener[1]({sender: {send: jest.fn()}}, story, 'test-story-html-2');
			listener[1]({sender: {send: jest.fn()}}, story, 'test-story-html-3');
			jest.advanceTimersByTime(1000);
			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story, 'test-story-html-1'],
				[story, 'test-story-html-3']
			]);
		});

		it("doesn't debounce calls to saveStoryHtml() for different story IDs", async () => {
			const story1 = fakeStory();
			const story2 = fakeStory();

			story1.id = 'mock-id-1';
			story2.id = 'mock-id-2';

			saveStoryHtmlMock.mockImplementation(() => new Promise(() => {}));
			listener[1]({sender: {send: jest.fn()}}, story1, 'test-story-html-1');
			listener[1]({sender: {send: jest.fn()}}, story2, 'test-story-html-2');
			jest.advanceTimersByTime(1000);
			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story1, 'test-story-html-1'],
				[story2, 'test-story-html-2']
			]);
		});

		it('correctly debounces calls to saveStoryHtml() when multiple stories are saved at once', async () => {
			const story1 = fakeStory();
			const story2 = fakeStory();

			story1.id = 'mock-id-1';
			story2.id = 'mock-id-2';

			saveStoryHtmlMock.mockImplementation(() => new Promise(() => {}));
			listener[1]({sender: {send: jest.fn()}}, story1, 'test-story-html-1');
			listener[1]({sender: {send: jest.fn()}}, story1, 'test-story-html-2');
			listener[1]({sender: {send: jest.fn()}}, story2, 'test-story-html-3');
			listener[1]({sender: {send: jest.fn()}}, story1, 'test-story-html-4');
			listener[1]({sender: {send: jest.fn()}}, story2, 'test-story-html-5');
			jest.advanceTimersByTime(1000);
			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story1, 'test-story-html-1'],
				[story2, 'test-story-html-3'],
				[story1, 'test-story-html-4'],
				[story2, 'test-story-html-5']
			]);
		});

		it('sends back a story-html-saved event', async () => {
			const send = jest.fn();

			saveStoryHtmlMock.mockReturnValue(undefined);
			expect(listener).not.toBeUndefined();
			listener[1]({sender: {send}}, story, 'test-story-html');
			jest.advanceTimersByTime(1000);
			await Promise.resolve();
			expect(send.mock.calls).toEqual([['story-html-saved', story]]);
		});

		it('rejects if asked to save an empty string', async () => {
			expect(listener).not.toBeUndefined();
			await expect(
				listener[1]({sender: {send: jest.fn()}}, story, '')
			).rejects.toBeInstanceOf(Error);
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
		});

		it('rejects if asked to save a non-string', async () => {
			expect(listener).not.toBeUndefined();
			await expect(
				listener[1]({sender: {send: jest.fn()}}, story, null)
			).rejects.toBeInstanceOf(Error);
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
			await expect(
				listener[1]({sender: {send: jest.fn()}}, story, undefined)
			).rejects.toBeInstanceOf(Error);
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
			await expect(
				listener[1]({sender: {send: jest.fn()}}, story, false)
			).rejects.toBeInstanceOf(Error);
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
			await expect(
				listener[1](
					{sender: {send: jest.fn()}},
					story,
					Promise.resolve('some html')
				)
			).rejects.toBeInstanceOf(Error);
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
		});
	});

	describe('the listeners it adds for Twee file events', () => {
		const story = {id: 'mock-story-id', name: 'mock-story-name'};
		const story2 = {id: 'mock-story-id', name: 'mock-story-name-2'};
		let deleteListener: any[];
		let renameListener: any[];
		let saveListener: any[];

		beforeEach(() => {
			jest.spyOn(console, 'warn').mockReturnValue();
			deleteListener = onMock.mock.calls.find(
				call => call[0] === 'delete-story-twee'
			);
			renameListener = onMock.mock.calls.find(
				call => call[0] === 'rename-story-twee'
			);
			saveListener = onMock.mock.calls.find(
				call => call[0] === 'save-story-twee'
			);
		});

		it('are added', () => {
			expect(deleteListener).not.toBeUndefined();
			expect(renameListener).not.toBeUndefined();
			expect(saveListener).not.toBeUndefined();
		});

		describe('the listener for save-story-twee events', () => {
			it('calls saveStoryTwee()', async () => {
				saveListener[1]({}, story, 'mock-twee');
				await resolveAllPromises();
				expect(saveStoryTweeMock.mock.calls).toEqual([[story, 'mock-twee']]);
				expect(showErrorBoxMock).not.toHaveBeenCalled();
			});

			it("doesn't throw, but shows an error dialog and doesn't save if the Twee isn't a string", async () => {
				expect(() => saveListener[1]({}, story, 1)).not.toThrow();
				await resolveAllPromises();
				expect(saveStoryTweeMock).not.toHaveBeenCalled();
				expect(showErrorBoxMock.mock.calls).toEqual([
					['electron.errors.tweeSave', expect.any(String)]
				]);
			});

			it.each([
				['an empty string', ''],
				['only whitespace', ' \n\t']
			])(
				"shows an error dialog and doesn't save if the Twee is %s",
				async (_, twee) => {
					saveListener[1]({}, story, twee);
					await resolveAllPromises();
					expect(saveStoryTweeMock).not.toHaveBeenCalled();
					expect(showErrorBoxMock.mock.calls).toEqual([
						['electron.errors.tweeSave', expect.any(String)]
					]);
				}
			);

			it('shows an error dialog if saveStoryTwee() rejects', async () => {
				saveStoryTweeMock.mockRejectedValue(new Error('mock-save-error'));
				saveListener[1]({}, story, 'mock-twee');
				await resolveAllPromises();
				expect(showErrorBoxMock.mock.calls).toEqual([
					['electron.errors.tweeSave', 'mock-save-error']
				]);
			});
		});

		describe('the listener for rename-story-twee events', () => {
			it('calls renameStoryTwee()', async () => {
				renameListener[1]({}, story, story2);
				await resolveAllPromises();
				expect(renameStoryTweeMock.mock.calls).toEqual([[story, story2]]);
				expect(showErrorBoxMock).not.toHaveBeenCalled();
			});

			it('shows an error dialog if renameStoryTwee() rejects', async () => {
				renameStoryTweeMock.mockRejectedValue(new Error('mock-rename-error'));
				renameListener[1]({}, story, story2);
				await resolveAllPromises();
				expect(showErrorBoxMock.mock.calls).toEqual([
					['electron.errors.tweeSave', 'mock-rename-error']
				]);
			});
		});

		describe('the listener for delete-story-twee events', () => {
			it('calls deleteStoryTwee()', async () => {
				deleteListener[1]({}, story);
				await resolveAllPromises();
				expect(deleteStoryTweeMock.mock.calls).toEqual([[story]]);
				expect(showErrorBoxMock).not.toHaveBeenCalled();
			});

			it('shows an error dialog if deleteStoryTwee() rejects', async () => {
				deleteStoryTweeMock.mockRejectedValue(new Error('mock-delete-error'));
				deleteListener[1]({}, story);
				await resolveAllPromises();
				expect(showErrorBoxMock.mock.calls).toEqual([
					['electron.errors.tweeSave', 'mock-delete-error']
				]);
			});
		});

		it('handles events one at a time, in the order they were received', async () => {
			const order: string[] = [];
			let finishRename: () => void = () => {};
			let finishSave: () => void = () => {};

			renameStoryTweeMock.mockImplementation(() => {
				order.push('rename started');
				return new Promise<void>(resolve => {
					finishRename = () => {
						order.push('rename finished');
						resolve();
					};
				});
			});
			saveStoryTweeMock.mockImplementation(() => {
				order.push('save started');
				return new Promise<void>(resolve => {
					finishSave = () => {
						order.push('save finished');
						resolve();
					};
				});
			});
			deleteStoryTweeMock.mockImplementation(async () => {
				order.push('delete');
			});

			renameListener[1]({}, story, story2);
			saveListener[1]({}, story2, 'mock-twee');
			deleteListener[1]({}, story2);
			await resolveAllPromises();
			expect(order).toEqual(['rename started']);
			finishRename();
			await resolveAllPromises();
			expect(order).toEqual(['rename started', 'rename finished', 'save started']);
			finishSave();
			await resolveAllPromises();
			expect(order).toEqual([
				'rename started',
				'rename finished',
				'save started',
				'save finished',
				'delete'
			]);
		});

		it('only shows an error dialog for the first failure, but keeps handling events', async () => {
			saveStoryTweeMock.mockRejectedValueOnce(new Error('mock-error-1'));
			saveStoryTweeMock.mockRejectedValueOnce(new Error('mock-error-2'));
			renameStoryTweeMock.mockRejectedValue(new Error('mock-error-3'));
			deleteStoryTweeMock.mockRejectedValue(new Error('mock-error-4'));
			saveListener[1]({}, story, 'mock-twee-1');
			saveListener[1]({}, story, 'mock-twee-2');
			saveListener[1]({}, story, 1);
			renameListener[1]({}, story, story2);
			deleteListener[1]({}, story2);
			saveListener[1]({}, story, 'mock-twee-3');
			await resolveAllPromises();
			expect(showErrorBoxMock.mock.calls).toEqual([
				['electron.errors.tweeSave', 'mock-error-1']
			]);
			expect(saveStoryTweeMock.mock.calls).toEqual([
				[story, 'mock-twee-1'],
				[story, 'mock-twee-2'],
				[story, 'mock-twee-3']
			]);
			expect(renameStoryTweeMock).toHaveBeenCalledTimes(1);
			expect(deleteStoryTweeMock).toHaveBeenCalledTimes(1);
		});
	});

	describe('the handler it adds to the app will-quit event', () => {
		let saveListeners: any[];
		let quitListeners: any[];
		let story: Story;
		let story2: Story;

		beforeEach(() => {
			jest.useFakeTimers();
			jest.spyOn(console, 'log').mockReturnValue();
			quitListeners = appOnMock.mock.calls.find(
				call => call[0] === 'will-quit'
			);
			saveListeners = onMock.mock.calls.find(
				call => call[0] === 'save-story-html'
			);
			story = fakeStory();
			story2 = fakeStory();
		});

		afterEach(() => {
			jest.clearAllTimers();
			jest.useRealTimers();
		});

		it('flushes all pending debounced story saves', async () => {
			saveListeners[1]({sender: {send: jest.fn()}}, story, 'test-story-html-1');
			saveListeners[1]({sender: {send: jest.fn()}}, story, 'test-story-html-2');
			saveListeners[1](
				{sender: {send: jest.fn()}},
				story2,
				'test-story-html-3'
			);

			// Leading calls.

			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story, 'test-story-html-1'],
				[story2, 'test-story-html-3']
			]);
			saveStoryHtmlMock.mockClear();
			await quitListeners[1]();

			// Trailing calls.

			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story, 'test-story-html-2']
			]);
		});

		it('waits for pending Twee file changes to finish', async () => {
			let finishSave: () => void = () => {};
			let quitFinished = false;

			saveStoryTweeMock.mockImplementation(
				() => new Promise<void>(resolve => (finishSave = resolve))
			);
			onMock.mock.calls.find(call => call[0] === 'save-story-twee')[1](
				{},
				{id: 'mock-story-id', name: 'mock-story-name'},
				'mock-twee'
			);

			const quitting = quitListeners[1]().then(() => (quitFinished = true));

			for (let i = 0; i < 10; i++) {
				await Promise.resolve();
			}

			expect(saveStoryTweeMock).toHaveBeenCalledTimes(1);
			expect(quitFinished).toBe(false);
			finishSave();
			await quitting;
			expect(quitFinished).toBe(true);
		});

		it('does nothing if there are no debounced story saves pending', async () => {
			saveListeners[1]({sender: {send: jest.fn()}}, story, 'test-story-html-1');
			saveListeners[1]({sender: {send: jest.fn()}}, story, 'test-story-html-2');
			saveListeners[1](
				{sender: {send: jest.fn()}},
				story2,
				'test-story-html-3'
			);
			jest.advanceTimersByTime(1000);
			expect(saveStoryHtmlMock.mock.calls).toEqual([
				[story, 'test-story-html-1'],
				[story2, 'test-story-html-3'],
				[story, 'test-story-html-2']
			]);
			saveStoryHtmlMock.mockClear();
			await quitListeners[1]();
			expect(saveStoryHtmlMock).not.toHaveBeenCalled();
		});
	});
});
