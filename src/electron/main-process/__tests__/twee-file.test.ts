import {shell} from 'electron';
import {mkdirp, move, pathExists, readFile, rename, writeFile} from 'fs-extra';
import {AppPrefName, getAppPref} from '../app-prefs';
import {
	deleteStoryTwee,
	renameStoryTwee,
	revealTweeDirectory,
	saveStoryTwee,
	tweeDirectoryPath
} from '../twee-file';

jest.mock('electron');
jest.mock('fs-extra');
jest.mock('../app-prefs');

const defaultDirectory =
	'mock-electron-app-path-documents/common.appName/electron.tweeDirectoryName';

describe('tweeDirectoryPath', () => {
	const getAppPrefMock = getAppPref as jest.Mock;

	it('returns a localized path to a Twee directory under the Twine directory by default', () =>
		expect(tweeDirectoryPath()).toBe(defaultDirectory));

	it('returns the app pref tweeFolderPath if set', () => {
		getAppPrefMock.mockImplementation((name: AppPrefName) => {
			if (name === 'tweeFolderPath') {
				return 'mock-twee-folder-path';
			}

			throw new Error(`Asked for a non-mocked pref: ${name}`);
		});
		expect(tweeDirectoryPath()).toBe('mock-twee-folder-path');
	});
});

describe('saveStoryTwee', () => {
	const getAppPrefMock = getAppPref as jest.Mock;
	const mkdirpMock = mkdirp as jest.Mock;
	const moveMock = move as jest.Mock;
	const pathExistsMock = pathExists as unknown as jest.Mock;
	const readFileMock = readFile as unknown as jest.Mock;
	const writeFileMock = writeFile as jest.Mock;
	const story = {id: 'mock-story-id', name: 'Mock Story'};

	beforeEach(() => {
		jest.spyOn(console, 'log').mockReturnValue();
		pathExistsMock.mockResolvedValue(false);
	});

	it('creates the Twee directory', async () => {
		await saveStoryTwee(story, 'mock-twee');
		expect(mkdirpMock.mock.calls).toEqual([[defaultDirectory]]);
	});

	it("writes the Twee to a temp file, then moves it into the Twee directory under the story's name", async () => {
		const order: string[] = [];

		writeFileMock.mockImplementation(async () => order.push('write'));
		moveMock.mockImplementation(async () => order.push('move'));
		await saveStoryTwee(story, 'mock-twee');
		expect(writeFileMock.mock.calls).toEqual([
			['mock-electron-app-path-temp/mock-story-id.twee', 'mock-twee', 'utf8']
		]);
		expect(moveMock.mock.calls).toEqual([
			[
				'mock-electron-app-path-temp/mock-story-id.twee',
				`${defaultDirectory}/Mock Story.twee`,
				{overwrite: true}
			]
		]);
		expect(order).toEqual(['write', 'move']);
	});

	it('resolves to true', async () =>
		expect(await saveStoryTwee(story, 'mock-twee')).toBe(true));

	it('uses the app pref tweeFolderPath if set', async () => {
		getAppPrefMock.mockReturnValue('mock-twee-folder-path');
		await saveStoryTwee(story, 'mock-twee');
		expect(mkdirpMock.mock.calls).toEqual([['mock-twee-folder-path']]);
		expect(moveMock.mock.calls[0][1]).toBe(
			'mock-twee-folder-path/Mock Story.twee'
		);
	});

	it('replaces characters in the story name that are unsafe in a file name', async () => {
		await saveStoryTwee(
			{id: 'mock-story-id', name: '../a/b\\c:d?'},
			'mock-twee'
		);
		expect(moveMock.mock.calls[0][1]).toBe(`${defaultDirectory}/.._a_b_c_d_.twee`);
	});

	it('overwrites an existing file that has different contents', async () => {
		pathExistsMock.mockResolvedValue(true);
		readFileMock.mockResolvedValue('mock-old-twee');
		expect(await saveStoryTwee(story, 'mock-twee')).toBe(true);
		expect(pathExistsMock.mock.calls).toEqual([
			[`${defaultDirectory}/Mock Story.twee`]
		]);
		expect(readFileMock.mock.calls).toEqual([
			[`${defaultDirectory}/Mock Story.twee`, 'utf8']
		]);
		expect(writeFileMock).toHaveBeenCalledTimes(1);
		expect(moveMock).toHaveBeenCalledTimes(1);
	});

	it("doesn't write anything and resolves to false if an existing file has the same contents", async () => {
		pathExistsMock.mockResolvedValue(true);
		readFileMock.mockResolvedValue('mock-twee');
		expect(await saveStoryTwee(story, 'mock-twee')).toBe(false);
		expect(writeFileMock).not.toHaveBeenCalled();
		expect(moveMock).not.toHaveBeenCalled();
	});

	it('rejects if the story has no name', async () => {
		await expect(
			saveStoryTwee({id: 'mock-story-id'} as any, 'mock-twee')
		).rejects.toBeInstanceOf(Error);
		expect(writeFileMock).not.toHaveBeenCalled();
	});

	it('rejects if the story has no ID', async () => {
		await expect(
			saveStoryTwee({name: 'Mock Story'} as any, 'mock-twee')
		).rejects.toBeInstanceOf(Error);
		expect(writeFileMock).not.toHaveBeenCalled();
	});

	it('rejects if not given a story', async () => {
		await expect(
			saveStoryTwee(undefined as any, 'mock-twee')
		).rejects.toBeInstanceOf(Error);
		expect(writeFileMock).not.toHaveBeenCalled();
	});

	it('rejects if writing the temp file fails', async () => {
		const error = new Error();

		writeFileMock.mockRejectedValue(error);
		await expect(saveStoryTwee(story, 'mock-twee')).rejects.toBe(error);
		expect(moveMock).not.toHaveBeenCalled();
	});

	it('rejects if moving the temp file fails', async () => {
		const error = new Error();

		moveMock.mockRejectedValue(error);
		await expect(saveStoryTwee(story, 'mock-twee')).rejects.toBe(error);
	});
});

describe('renameStoryTwee', () => {
	const pathExistsMock = pathExists as unknown as jest.Mock;
	const renameMock = rename as unknown as jest.Mock;
	const oldStory = {id: 'mock-story-id', name: 'Old Name'};
	const newStory = {id: 'mock-story-id', name: 'New Name'};

	beforeEach(() => {
		jest.spyOn(console, 'log').mockReturnValue();
	});

	it("renames the story's Twee file if it exists", async () => {
		pathExistsMock.mockResolvedValue(true);
		await renameStoryTwee(oldStory, newStory);
		expect(pathExistsMock.mock.calls).toEqual([
			[`${defaultDirectory}/Old Name.twee`]
		]);
		expect(renameMock.mock.calls).toEqual([
			[`${defaultDirectory}/Old Name.twee`, `${defaultDirectory}/New Name.twee`]
		]);
	});

	it("does nothing if the story's Twee file doesn't exist", async () => {
		pathExistsMock.mockResolvedValue(false);
		await renameStoryTwee(oldStory, newStory);
		expect(renameMock).not.toHaveBeenCalled();
	});

	it('does nothing if both names result in the same file name', async () => {
		pathExistsMock.mockResolvedValue(true);
		await renameStoryTwee(
			{id: 'mock-story-id', name: 'Name?'},
			{id: 'mock-story-id', name: 'Name!'}
		);
		expect(renameMock).not.toHaveBeenCalled();
	});

	it('rejects if either story has no name', async () => {
		pathExistsMock.mockResolvedValue(true);
		await expect(
			renameStoryTwee({id: 'mock-story-id'} as any, newStory)
		).rejects.toBeInstanceOf(Error);
		await expect(
			renameStoryTwee(oldStory, {id: 'mock-story-id'} as any)
		).rejects.toBeInstanceOf(Error);
		expect(renameMock).not.toHaveBeenCalled();
	});

	it('rejects if renaming fails', async () => {
		const error = new Error();

		pathExistsMock.mockResolvedValue(true);
		renameMock.mockRejectedValue(error);
		await expect(renameStoryTwee(oldStory, newStory)).rejects.toBe(error);
	});
});

describe('deleteStoryTwee', () => {
	const pathExistsMock = pathExists as unknown as jest.Mock;
	const trashItemMock = shell.trashItem as jest.Mock;
	const story = {id: 'mock-story-id', name: 'Mock Story'};

	beforeEach(() => {
		jest.spyOn(console, 'log').mockReturnValue();
	});

	it("moves the story's Twee file to the trash if it exists", async () => {
		pathExistsMock.mockResolvedValue(true);
		await deleteStoryTwee(story);
		expect(pathExistsMock.mock.calls).toEqual([
			[`${defaultDirectory}/Mock Story.twee`]
		]);
		expect(trashItemMock.mock.calls).toEqual([
			[`${defaultDirectory}/Mock Story.twee`]
		]);
	});

	it("does nothing if the story's Twee file doesn't exist", async () => {
		pathExistsMock.mockResolvedValue(false);
		await deleteStoryTwee(story);
		expect(trashItemMock).not.toHaveBeenCalled();
	});

	it('rejects if the story has no name', async () => {
		pathExistsMock.mockResolvedValue(true);
		await expect(
			deleteStoryTwee({id: 'mock-story-id'} as any)
		).rejects.toBeInstanceOf(Error);
		expect(trashItemMock).not.toHaveBeenCalled();
	});

	it('rejects if trashing the file fails', async () => {
		const error = new Error();

		pathExistsMock.mockResolvedValue(true);
		trashItemMock.mockRejectedValue(error);
		await expect(deleteStoryTwee(story)).rejects.toBe(error);
	});
});

describe('revealTweeDirectory', () => {
	const mkdirpMock = mkdirp as jest.Mock;
	const openPathMock = shell.openPath as jest.Mock;

	it('creates the Twee directory, then opens it', async () => {
		const order: string[] = [];

		mkdirpMock.mockImplementation(async () => order.push('mkdirp'));
		openPathMock.mockImplementation(async () => order.push('openPath'));
		await revealTweeDirectory();
		expect(mkdirpMock.mock.calls).toEqual([[defaultDirectory]]);
		expect(openPathMock.mock.calls).toEqual([[defaultDirectory]]);
		expect(order).toEqual(['mkdirp', 'openPath']);
	});
});
