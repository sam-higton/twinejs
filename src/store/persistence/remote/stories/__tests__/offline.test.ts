// Tests of working without a connection, from loading stories through to
// saving them once there's a connection again. Only online storage itself is
// faked here.

import {fakeStory} from '../../../../../test-util';
import {Story} from '../../../../stories';
import {tweeFileContents} from '../../../../twee-sync';
import {
	ConflictError,
	connectionLost,
	deleteObject,
	getObject,
	listObjects,
	OfflineError,
	putObject,
	resetConnection
} from '../../client';
import {
	createMemoryStore,
	offlineStore,
	setOfflineStore
} from '../../offline-store';
import {
	flushSaves,
	getSaveStatus,
	hasUnsavedChanges,
	resetSaveStatus,
	retrySaves
} from '../../save-status';
import {reloadApp} from '../../session';
import {resetLibrary} from '../library';
import {load} from '../load';
import {
	deleteStory,
	flushLocalWrites,
	LocalStory,
	resetStoryFiles,
	saveStory,
	storiesChangedOnline
} from '../story-files';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	deleteObject: jest.fn(),
	getObject: jest.fn(),
	listObjects: jest.fn(),
	putObject: jest.fn()
}));
jest.mock('../../session');

describe('working on stories without a connection', () => {
	const deleteObjectMock = deleteObject as jest.Mock;
	const getObjectMock = getObject as jest.Mock;
	const listObjectsMock = listObjects as jest.Mock;
	const putObjectMock = putObject as jest.Mock;
	const reloadAppMock = reloadApp as jest.Mock;
	const fileKey = 'stories/Mock Story.twee';

	// What's in online storage, and whether it can be reached.

	let files: Record<string, {body: string; etag: string}>;
	let online: boolean;
	let version: number;
	let story: Story;
	let storyKeyInCopy: string;

	function reach() {
		if (!online) {
			connectionLost();
			throw new OfflineError('mock-offline');
		}
	}

	function putOnline(key: string, body: string) {
		files[key] = {body, etag: `"v${++version}"`};
		return files[key].etag;
	}

	/**
	 * Opens the app afresh: everything in memory is forgotten, the way it is
	 * when the page is loaded, and stories are loaded again.
	 */
	async function open() {
		resetStoryFiles();
		resetLibrary();
		resetSaveStatus();
		resetConnection();
		return await load();
	}

	/**
	 * Changes the text of a story's first passage, the way the reducer would,
	 * and asks for it to be saved.
	 */
	function edit(original: Story, text: string, name = original.name) {
		const result = {
			...original,
			name,
			passages: original.passages.map((passage, index) =>
				index === 0 ? {...passage, text} : passage
			)
		};

		saveStory(result);
		return result;
	}

	/**
	 * Returns the text of the passage that `edit()` changes.
	 */
	function textOf(value: Story | string | undefined) {
		if (value === undefined) {
			return;
		}

		if (typeof value !== 'string') {
			return value.passages.find(({name}) => name === story.passages[0].name)
				?.text;
		}

		for (const text of ['first edit', 'second edit', 'their edit']) {
			if (value.includes(text)) {
				return text;
			}
		}

		return 'original';
	}

	function copyOf() {
		return offlineStore().get<LocalStory>(storyKeyInCopy);
	}

	/**
	 * Resolves to the Twee of the change to the story that's waiting in the
	 * offline copy, if there is one.
	 */
	async function pendingTwee() {
		const pending = (await copyOf())?.pending;

		return pending && !pending.deleted ? pending.twee : undefined;
	}

	beforeEach(() => {
		jest.useFakeTimers();
		jest.spyOn(console, 'warn').mockReturnValue();
		setOfflineStore(createMemoryStore());
		files = {};
		online = true;
		version = 0;
		story = fakeStory(2);
		story.name = 'Mock Story';
		story.ifid = 'D674C58C-DEFA-4F70-B7A2-27742230C0FC';
		story.passages[0].name = 'First';
		story.passages[0].text = 'original';
		story.passages[1].name = 'Second';
		storyKeyInCopy = `story:${story.ifid.toLowerCase()}`;
		putOnline(fileKey, tweeFileContents(story));
		listObjectsMock.mockImplementation(async (prefix: string) => {
			reach();
			return Object.keys(files)
				.filter(key => key.startsWith(prefix))
				.sort()
				.map(key => ({key, etag: files[key].etag}));
		});
		getObjectMock.mockImplementation(async (key: string) => {
			reach();
			return files[key] && {...files[key]};
		});
		putObjectMock.mockImplementation(
			async (key: string, body: string, options = {}) => {
				reach();

				const current = files[key];

				if (
					(options.ifMatch !== undefined &&
						current?.etag !== options.ifMatch) ||
					(options.ifNoneMatch === '*' && current)
				) {
					throw new ConflictError(key);
				}

				return {etag: putOnline(key, body)};
			}
		);
		deleteObjectMock.mockImplementation(async (key: string) => {
			reach();
			delete files[key];
		});
	});

	afterEach(() => {
		resetStoryFiles();
		resetLibrary();
		resetSaveStatus();
		resetConnection();
		setOfflineStore();
		window.location.hash = '';
		jest.useRealTimers();
	});

	it("can't load stories without a connection in a browser that's never loaded them", async () => {
		online = false;
		await expect(open()).rejects.toBeInstanceOf(OfflineError);
	});

	it('keeps a copy of each story as it loads them', async () => {
		await open();
		expect(await copyOf()).toMatchObject({
			ifid: story.ifid,
			name: 'Mock Story',
			pending: undefined,
			stored: {
				etag: files[fileKey].etag,
				name: 'Mock Story',
				twee: files[fileKey].body
			}
		});
	});

	it('loads stories from the copy when there is no connection', async () => {
		await open();
		online = false;

		const [loaded, ...others] = await open();

		expect(others).toEqual([]);
		expect(loaded).toMatchObject({
			id: story.ifid.toLowerCase(),
			ifid: story.ifid,
			name: 'Mock Story'
		});
		expect(textOf(loaded)).toBe('original');
		expect(hasUnsavedChanges()).toBe(false);
	});

	it("doesn't keep the user waiting on a connection that isn't there", async () => {
		await open();
		online = false;
		await open();

		// Online storage was only tried once, with a time limit.

		expect(listObjectsMock.mock.calls.slice(-1)).toEqual([
			['stories/', {timeout: 8000}]
		]);
	});

	describe('when a story is changed without a connection', () => {
		let loaded: Story;

		beforeEach(async () => {
			[loaded] = await open();
			online = false;
			edit(loaded, 'first edit');
		});

		it('keeps the change in the copy within moments', async () => {
			expect((await copyOf())?.pending).toBeUndefined();
			jest.advanceTimersByTime(300);
			await flushLocalWrites();
			expect(textOf(await pendingTwee())).toBe('first edit');
			expect((await copyOf())?.stored?.etag).toBe(files[fileKey].etag);
		});

		it('keeps it right away when asked', async () => {
			await flushLocalWrites();
			expect(textOf(await pendingTwee())).toBe('first edit');
		});

		it('reports the change as waiting for a connection', async () => {
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');
			expect(hasUnsavedChanges()).toBe(true);
			expect(textOf(files[fileKey].body)).toBe('original');
		});

		it('saves it when the connection comes back', async () => {
			await flushSaves();
			online = true;
			retrySaves();
			await flushSaves();
			expect(textOf(files[fileKey].body)).toBe('first edit');
			expect(hasUnsavedChanges()).toBe(false);
			expect(getSaveStatus().state).toBe('saved');
			expect((await copyOf())?.pending).toBeUndefined();
			expect((await copyOf())?.stored?.etag).toBe(files[fileKey].etag);
		});

		it('shows the change when the app is opened again without a connection', async () => {
			await flushLocalWrites();

			const [reopened] = await open();

			expect(textOf(reopened)).toBe('first edit');
			expect(reopened.id).toBe(loaded.id);
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');
		});

		it('keeps further changes made after reopening', async () => {
			await flushLocalWrites();
			edit((await open())[0], 'second edit');
			await flushLocalWrites();
			expect(textOf((await open())[0])).toBe('second edit');
		});

		it('saves the change when the app is next opened with a connection', async () => {
			await flushLocalWrites();
			online = true;

			const [reopened] = await open();

			expect(textOf(reopened)).toBe('first edit');
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(textOf(files[fileKey].body)).toBe('first edit');
			expect(getSaveStatus().state).toBe('saved');
			expect((await copyOf())?.pending).toBeUndefined();

			// The save was conditional on the story not having changed online.

			expect(putObjectMock.mock.calls.slice(-1)[0][2].ifMatch).toBe('"v1"');
		});

		it("doesn't save anything if the change is already online, e.g. from another tab", async () => {
			await flushLocalWrites();
			online = true;
			putOnline(fileKey, (await pendingTwee())!);
			putObjectMock.mockClear();
			expect(textOf((await open())[0])).toBe('first edit');
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
			expect((await copyOf())?.pending).toBeUndefined();
		});

		describe('and the story has also been changed somewhere else', () => {
			beforeEach(async () => {
				await flushLocalWrites();
				online = true;
				putOnline(
					fileKey,
					tweeFileContents({
						...story,
						passages: [
							{...story.passages[0], text: 'their edit'},
							story.passages[1]
						]
					})
				);
			});

			it("shows the version made here, and doesn't overwrite the other", async () => {
				expect(textOf((await open())[0])).toBe('first edit');
				await flushSaves();
				expect(getSaveStatus().state).toBe('conflict');
				expect(getSaveStatus().conflicts[0].name).toBe('Mock Story');
				expect(textOf(files[fileKey].body)).toBe('their edit');
				expect(hasUnsavedChanges()).toBe(true);
			});

			it('does the same if the connection comes back while the app is open', async () => {
				online = false;
				await open();
				await flushSaves();
				expect(getSaveStatus().state).toBe('offline');
				online = true;
				retrySaves();
				await flushSaves();
				expect(getSaveStatus().state).toBe('conflict');
				expect(textOf(files[fileKey].body)).toBe('their edit');
			});

			it('overwrites the other version if the user keeps theirs', async () => {
				await open();
				await flushSaves();
				getSaveStatus().conflicts[0].keepMine();
				await flushSaves();
				expect(textOf(files[fileKey].body)).toBe('first edit');
				expect(getSaveStatus().state).toBe('saved');
				expect((await copyOf())?.pending).toBeUndefined();
			});

			it('discards the version made here if the user loads the other', async () => {
				await open();
				await flushSaves();
				getSaveStatus().conflicts[0].loadTheirs();
				await flushSaves();
				await flushLocalWrites();
				await Promise.resolve();
				expect(reloadAppMock).toHaveBeenCalledTimes(1);
				expect((await copyOf())?.pending).toBeUndefined();
				expect(textOf((await open())[0])).toBe('their edit');
				expect(hasUnsavedChanges()).toBe(false);
			});
		});

		it('asks which version to keep if the story was deleted somewhere else', async () => {
			await flushLocalWrites();
			online = true;
			delete files[fileKey];
			expect(textOf((await open())[0])).toBe('first edit');
			await flushSaves();
			expect(getSaveStatus().state).toBe('conflict');
			expect(files[fileKey]).toBeUndefined();
			getSaveStatus().conflicts[0].keepMine();
			await flushSaves();
			expect(textOf(files[fileKey].body)).toBe('first edit');
		});

		it('shows the change in a tab that only shows the story, without saving or changing anything', async () => {
			await flushLocalWrites();
			online = true;
			window.location.hash = `#/stories/${loaded.id}/play`;
			setOfflineStore(readOnlyView(offlineStore()));
			expect(textOf((await open())[0])).toBe('first edit');
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(textOf(files[fileKey].body)).toBe('original');
			expect(textOf(await pendingTwee())).toBe('first edit');
		});
	});

	// What offlineStore() gives a tab that only shows a story.

	function readOnlyView(store: ReturnType<typeof offlineStore>) {
		return {
			...store,
			clear: async () => {},
			delete: async () => {},
			set: async () => {}
		};
	}

	it('saves a story that was renamed without a connection under its new name', async () => {
		const [loaded] = await open();

		online = false;
		edit(loaded, 'first edit', 'New Name');
		await flushLocalWrites();
		online = true;

		const [reopened] = await open();

		expect(reopened.name).toBe('New Name');
		await flushSaves();
		expect(
			Object.keys(files).filter(key => key.startsWith('stories/'))
		).toEqual(['stories/New Name.twee']);
		expect(hasUnsavedChanges()).toBe(false);
	});

	describe('when a story is created without a connection', () => {
		let created: Story;

		beforeEach(async () => {
			await open();
			online = false;
			created = fakeStory(1);
			created.name = 'Made Offline';
			created.ifid = 'AAAAAAAA-DEFA-4F70-B7A2-27742230C0FC';
			created.id = created.ifid.toLowerCase();
			saveStory(created);
			await flushLocalWrites();
		});

		it('is still there when the app is opened again without a connection', async () => {
			expect((await open()).map(({name}) => name).sort()).toEqual([
				'Made Offline',
				'Mock Story'
			]);
		});

		it('is saved when the app is next opened with a connection', async () => {
			online = true;
			expect((await open()).map(({name}) => name).sort()).toEqual([
				'Made Offline',
				'Mock Story'
			]);
			await flushSaves();
			expect(files['stories/Made Offline.twee']).not.toBeUndefined();
			expect(hasUnsavedChanges()).toBe(false);
		});
	});

	describe('when a story is deleted without a connection', () => {
		beforeEach(async () => {
			const [loaded] = await open();

			online = false;
			deleteStory(loaded.id);
			await flushLocalWrites();
		});

		it('stays deleted when the app is opened again without a connection', async () => {
			expect(await open()).toEqual([]);
			expect(hasUnsavedChanges()).toBe(true);
		});

		it('is deleted online when the app is next opened with a connection', async () => {
			online = true;
			expect(await open()).toEqual([]);
			await flushSaves();
			expect(files[fileKey]).toBeUndefined();
			expect(await copyOf()).toBeUndefined();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it("is kept after all if it's been changed somewhere else", async () => {
			online = true;
			putOnline(fileKey, files[fileKey].body.replace('original', 'their edit'));

			const [kept] = await open();

			expect(textOf(kept)).toBe('their edit');
			await flushSaves();
			expect(files[fileKey]).not.toBeUndefined();
			expect((await copyOf())?.pending).toBeUndefined();
		});
	});

	it('forgets its copy of a story that was deleted somewhere else', async () => {
		await open();
		delete files[fileKey];
		expect(await open()).toEqual([]);
		expect(await copyOf()).toBeUndefined();
	});

	it("treats a save that's refused as done if what's online is exactly what was being saved", async () => {
		const [loaded] = await open();
		const edited = edit(loaded, 'first edit');

		// The save gets through, but we never hear back, so we still think the
		// old version is online.

		putObjectMock.mockImplementationOnce(async (key: string, body: string) => {
			putOnline(key, body);
			throw new OfflineError('mock-offline');
		});
		await flushSaves();
		expect(getSaveStatus().state).toBe('offline');
		retrySaves();
		await flushSaves();
		expect(getSaveStatus().state).toBe('saved');
		expect(files[fileKey].body).toBe(tweeFileContents(edited));

		// Later saves are conditional on the version that's really there.

		edit(edited, 'second edit');
		await flushSaves();
		expect(textOf(files[fileKey].body)).toBe('second edit');
		expect(getSaveStatus().state).toBe('saved');
	});

	describe('storiesChangedOnline()', () => {
		it('resolves to false before stories have been loaded', async () =>
			expect(await storiesChangedOnline()).toBe(false));

		it('resolves to false if nothing has changed', async () => {
			await open();
			expect(await storiesChangedOnline()).toBe(false);
		});

		it('resolves to true if a story has been changed somewhere else', async () => {
			await open();
			putOnline(fileKey, files[fileKey].body.replace('original', 'their edit'));
			expect(await storiesChangedOnline()).toBe(true);
		});

		it('resolves to true if a story has been added somewhere else', async () => {
			await open();
			putOnline('stories/Another.twee', 'mock-twee');
			expect(await storiesChangedOnline()).toBe(true);
		});

		it('resolves to true if a story has been deleted somewhere else', async () => {
			await open();
			delete files[fileKey];
			expect(await storiesChangedOnline()).toBe(true);
		});

		it('ignores files that are not stories', async () => {
			await open();
			putOnline('stories/notes.txt', 'mock');
			expect(await storiesChangedOnline()).toBe(false);
		});

		it('leaves a story with unsaved changes of our own to be dealt with when it is saved', async () => {
			const [loaded] = await open();

			putOnline(fileKey, files[fileKey].body.replace('original', 'their edit'));
			edit(loaded, 'first edit');
			expect(await storiesChangedOnline()).toBe(false);
		});

		it('resolves to false after our own saves', async () => {
			const [loaded] = await open();

			edit(loaded, 'first edit');
			await flushSaves();
			expect(await storiesChangedOnline()).toBe(false);
		});

		it("rejects if online storage can't be asked", async () => {
			await open();
			online = false;
			await expect(storiesChangedOnline()).rejects.toBeInstanceOf(OfflineError);
		});
	});
});
