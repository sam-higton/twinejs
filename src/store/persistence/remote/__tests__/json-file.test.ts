import {getObject, putObject, RemoteStorageError} from '../client';
import {createJsonFile} from '../json-file';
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
	});

	afterEach(() => {
		resetSaveStatus();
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
});
