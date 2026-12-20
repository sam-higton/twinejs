import {
	getObject,
	OfflineError,
	putObject,
	RemoteStorageError,
	resetConnection
} from '../client';
import {createJsonFile} from '../json-file';
import {offlineLoadTimeout} from '../offline-load';
import {
	createMemoryStore,
	markOfflineCopyComplete,
	offlineStore,
	setOfflineStore
} from '../offline-store';
import {
	flushSaves,
	getSaveStatus,
	hasUnsavedChanges,
	resetSaveStatus
} from '../save-status';

jest.mock('../client', () => ({
	...jest.requireActual('../client'),
	getObject: jest.fn(),
	putObject: jest.fn()
}));

function body(value: unknown) {
	return JSON.stringify(value, null, '\t') + '\n';
}

describe('createJsonFile()', () => {
	const getObjectMock = getObject as jest.Mock;
	const putObjectMock = putObject as jest.Mock;

	beforeEach(() => {
		jest.useFakeTimers();
		jest.spyOn(console, 'warn').mockReturnValue();
		getObjectMock.mockResolvedValue(undefined);
		putObjectMock.mockResolvedValue({etag: '"saved"'});
		setOfflineStore(createMemoryStore());
		resetConnection();
	});

	afterEach(() => {
		resetSaveStatus();
		setOfflineStore();
		window.location.hash = '';
		jest.useRealTimers();
	});

	describe('load()', () => {
		it('resolves to the parsed contents of the file', async () => {
			getObjectMock.mockResolvedValue({body: '{"a": [1, 2]}'});
			expect(await createJsonFile('mock.json').load()).toEqual({a: [1, 2]});
			expect(getObjectMock.mock.calls).toEqual([['mock.json']]);
		});

		it("resolves to undefined if the file doesn't exist", async () =>
			expect(await createJsonFile('mock.json').load()).toBeUndefined());

		it("resolves to undefined if the file isn't JSON", async () => {
			getObjectMock.mockResolvedValue({body: 'not json'});
			expect(await createJsonFile('mock.json').load()).toBeUndefined();
			expect(console.warn).toHaveBeenCalled();
		});

		it('rejects if the file cannot be fetched', async () => {
			getObjectMock.mockRejectedValue(new Error('mock-error'));
			await expect(createJsonFile('mock.json').load()).rejects.toThrow(
				'mock-error'
			);
		});
	});

	describe('save()', () => {
		it('saves the value as JSON a little later, whatever is in storage', async () => {
			const file = createJsonFile('mock.json');

			file.save({a: 1});
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(true);
			jest.advanceTimersByTime(1000);
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				['mock.json', body({a: 1}), {contentType: 'application/json'}]
			]);
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('saves only the latest of several values', async () => {
			const file = createJsonFile('mock.json');

			file.save({a: 1});
			file.save({a: 2});
			file.save({a: 3});
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(putObjectMock.mock.calls[0][1]).toBe(body({a: 3}));
		});

		it("does nothing if the file wouldn't change from what was loaded", async () => {
			const file = createJsonFile('mock.json');

			getObjectMock.mockResolvedValue({body: body({a: 1})});
			await file.load();
			file.save({a: 1});
			expect(hasUnsavedChanges()).toBe(false);
			expect(getSaveStatus().state).toBe('idle');
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
		});

		it("does nothing if the file wouldn't change from what was last saved", async () => {
			const file = createJsonFile('mock.json');

			file.save({a: 1});
			await flushSaves();
			file.save({a: 1});
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
		});

		it("doesn't save if the value changes back before the save happens", async () => {
			const file = createJsonFile('mock.json');

			getObjectMock.mockResolvedValue({body: body({a: 1})});
			await file.load();
			file.save({a: 2});
			file.save({a: 1});
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('keeps the change as unsaved if saving fails, and tries again with the next one', async () => {
			const file = createJsonFile('mock.json');

			putObjectMock.mockRejectedValueOnce(new RemoteStorageError('mock', 500));
			file.save({a: 1});
			await flushSaves();
			expect(getSaveStatus().state).toBe('failed');
			expect(hasUnsavedChanges()).toBe(true);
			file.save({a: 1});
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(2);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});
	});

	describe('without a connection', () => {
		const offline = () => Promise.reject(new OfflineError('mock-error'));

		// Loads a file while online, so that there's an offline copy of it.

		async function loadOnline(value: unknown) {
			getObjectMock.mockResolvedValue({body: body(value)});
			await createJsonFile('mock.json').load();
			await markOfflineCopyComplete();
			getObjectMock.mockReset().mockImplementation(offline);
		}

		it("rejects if the file has never been loaded in this browser, since there's nothing to show", async () => {
			getObjectMock.mockImplementation(offline);
			await expect(createJsonFile('mock.json').load()).rejects.toBeInstanceOf(
				OfflineError
			);
		});

		it('loads the file as it was when last seen online', async () => {
			await loadOnline({a: 1});
			expect(await createJsonFile('mock.json').load()).toEqual({a: 1});
			expect(getObjectMock.mock.calls).toEqual([
				['mock.json', {timeout: offlineLoadTimeout}]
			]);
		});

		it("resolves to undefined if the file didn't exist when last seen online", async () => {
			await createJsonFile('mock.json').load();
			await markOfflineCopyComplete();
			getObjectMock.mockImplementation(offline);
			expect(await createJsonFile('mock.json').load()).toBeUndefined();
		});

		it('keeps a change in the offline copy, and reports it as waiting', async () => {
			await loadOnline({a: 1});
			putObjectMock.mockImplementation(offline);

			const file = createJsonFile('mock.json');

			await file.load();
			file.save({a: 2});
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');
			expect(hasUnsavedChanges()).toBe(true);
			expect(await offlineStore().get('file:mock.json')).toEqual({
				pending: body({a: 2}),
				stored: body({a: 1})
			});
		});

		it('loads the change the next time, and saves it once there is a connection', async () => {
			await loadOnline({a: 1});
			putObjectMock.mockImplementation(offline);

			const before = createJsonFile('mock.json');

			await before.load();
			before.save({a: 2});
			await flushSaves();
			resetSaveStatus();

			// The app is opened again, still offline.

			expect(await createJsonFile('mock.json').load()).toEqual({a: 2});
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');
			resetSaveStatus();
			resetConnection();

			// And again, now online. Nothing has changed there.

			getObjectMock.mockReset().mockResolvedValue({body: body({a: 1})});
			putObjectMock.mockReset().mockResolvedValue({});
			expect(await createJsonFile('mock.json').load()).toEqual({a: 2});
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				['mock.json', body({a: 2}), {contentType: 'application/json'}]
			]);
			expect(hasUnsavedChanges()).toBe(false);
			expect(await offlineStore().get('file:mock.json')).toEqual({
				stored: body({a: 2})
			});
		});

		it("forgets a change that's already what's online", async () => {
			await loadOnline({a: 1});
			await offlineStore().set('file:mock.json', {
				pending: body({a: 2}),
				stored: body({a: 1})
			});
			resetConnection();
			getObjectMock.mockReset().mockResolvedValue({body: body({a: 2})});
			expect(await createJsonFile('mock.json').load()).toEqual({a: 2});
			expect(hasUnsavedChanges()).toBe(false);
			expect(await offlineStore().get('file:mock.json')).toEqual({
				stored: body({a: 2})
			});
		});

		it('shows a change in a tab that only shows a story, but leaves saving it to the tab that made it', async () => {
			await loadOnline({a: 1});
			await offlineStore().set('file:mock.json', {
				pending: body({a: 2}),
				stored: body({a: 1})
			});
			window.location.hash = '#/stories/abc/play';
			expect(await createJsonFile('mock.json').load()).toEqual({a: 2});
			expect(hasUnsavedChanges()).toBe(false);
		});
	});
});
