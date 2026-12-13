import {fakeStory} from '../../../../../test-util';
import {ConflictError, getObject, putObject} from '../../client';
import {
	flushSaves,
	getSaveStatus,
	hasUnsavedChanges,
	resetSaveStatus
} from '../../save-status';
import {
	loadLibrary,
	removeLibraryEntry,
	resetLibrary,
	setLibraryEntry,
	storyExtras
} from '../library';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	getObject: jest.fn(),
	putObject: jest.fn()
}));

const jsonOptions = {contentType: 'application/json'};

function body(library: unknown) {
	return JSON.stringify(library, null, '\t') + '\n';
}

describe('remote storage story library', () => {
	const getObjectMock = getObject as jest.Mock;
	const putObjectMock = putObject as jest.Mock;

	beforeEach(() => {
		jest.spyOn(console, 'warn').mockReturnValue();
		getObjectMock.mockResolvedValue(undefined);
		putObjectMock.mockResolvedValue({etag: '"saved"'});
	});

	afterEach(() => {
		resetLibrary();
		resetSaveStatus();
	});

	describe('loadLibrary()', () => {
		it('resolves to the contents of library.json', async () => {
			getObjectMock.mockResolvedValue({
				body: body({a: {snapToGrid: false, tags: ['one', 'two']}}),
				etag: '"loaded"'
			});
			expect(await loadLibrary()).toEqual({
				a: {snapToGrid: false, tags: ['one', 'two']}
			});
			expect(getObjectMock.mock.calls).toEqual([['library.json']]);
		});

		it("resolves to an empty library if the file doesn't exist", async () =>
			expect(await loadLibrary()).toEqual({}));

		it.each([['not json'], ['[]'], ['null'], ['3']])(
			'resolves to an empty library if the file contains %s',
			async value => {
				getObjectMock.mockResolvedValue({body: value, etag: '"loaded"'});
				expect(await loadLibrary()).toEqual({});
			}
		);

		it('fills in or discards malformed entries', async () => {
			getObjectMock.mockResolvedValue({
				body: body({
					a: {tags: ['ok', 3, null]},
					b: {snapToGrid: 'yes', tags: 'no'},
					c: 'bad',
					d: null
				}),
				etag: '"loaded"'
			});
			expect(await loadLibrary()).toEqual({
				a: {snapToGrid: true, tags: ['ok']},
				b: {snapToGrid: true, tags: []}
			});
		});
	});

	describe('storyExtras()', () => {
		it("returns a story's tags and snap to grid setting", () => {
			const story = fakeStory();

			story.tags = ['a', 'b'];
			story.snapToGrid = false;
			expect(storyExtras(story)).toEqual({snapToGrid: false, tags: ['a', 'b']});
			expect(storyExtras(story).tags).not.toBe(story.tags);
		});
	});

	describe('setLibraryEntry()', () => {
		it("creates the file if it didn't exist", async () => {
			await loadLibrary();
			setLibraryEntry('a', {snapToGrid: false, tags: ['one']});
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				[
					'library.json',
					body({a: {snapToGrid: false, tags: ['one']}}),
					{...jsonOptions, ifNoneMatch: '*'}
				]
			]);
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('replaces the file only if it is still the version that was loaded', async () => {
			getObjectMock.mockResolvedValue({
				body: body({a: {snapToGrid: false, tags: []}}),
				etag: '"loaded"'
			});
			await loadLibrary();
			setLibraryEntry('b', {snapToGrid: true, tags: ['one']});
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				[
					'library.json',
					body({
						a: {snapToGrid: false, tags: []},
						b: {snapToGrid: true, tags: ['one']}
					}),
					{...jsonOptions, ifMatch: '"loaded"'}
				]
			]);
			setLibraryEntry('b', {snapToGrid: true, tags: ['two']});
			await flushSaves();
			expect(putObjectMock.mock.calls[1][2]).toEqual({
				...jsonOptions,
				ifMatch: '"saved"'
			});
		});

		it('does nothing if the entry is unchanged', async () => {
			getObjectMock.mockResolvedValue({
				body: body({a: {snapToGrid: false, tags: ['one']}}),
				etag: '"loaded"'
			});
			await loadLibrary();
			setLibraryEntry('a', {snapToGrid: false, tags: ['one']});
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
		});

		it("doesn't record a story that has nothing special about it", async () => {
			await loadLibrary();
			setLibraryEntry('a', {snapToGrid: true, tags: []});
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
		});

		it('removes the entry of a story that no longer has anything special about it', async () => {
			getObjectMock.mockResolvedValue({
				body: body({
					a: {snapToGrid: false, tags: ['one']},
					b: {snapToGrid: false, tags: []}
				}),
				etag: '"loaded"'
			});
			await loadLibrary();
			setLibraryEntry('a', {snapToGrid: true, tags: []});
			await flushSaves();
			expect(putObjectMock.mock.calls[0][1]).toBe(
				body({b: {snapToGrid: false, tags: []}})
			);
		});

		it('saves several changes at once', async () => {
			await loadLibrary();
			setLibraryEntry('a', {snapToGrid: false, tags: []});
			setLibraryEntry('b', {snapToGrid: true, tags: ['one']});
			setLibraryEntry('a', {snapToGrid: false, tags: ['two']});
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(putObjectMock.mock.calls[0][1]).toBe(
				body({
					a: {snapToGrid: false, tags: ['two']},
					b: {snapToGrid: true, tags: ['one']}
				})
			);
		});
	});

	describe('removeLibraryEntry()', () => {
		it('removes the entry and saves', async () => {
			getObjectMock.mockResolvedValue({
				body: body({
					a: {snapToGrid: false, tags: ['one']},
					b: {snapToGrid: false, tags: []}
				}),
				etag: '"loaded"'
			});
			await loadLibrary();
			removeLibraryEntry('a');
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				[
					'library.json',
					body({b: {snapToGrid: false, tags: []}}),
					{...jsonOptions, ifMatch: '"loaded"'}
				]
			]);
		});

		it("does nothing if there's no entry", async () => {
			await loadLibrary();
			removeLibraryEntry('a');
			expect(hasUnsavedChanges()).toBe(false);
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
		});
	});

	describe('when the file has been changed somewhere else', () => {
		beforeEach(async () => {
			getObjectMock.mockResolvedValueOnce({
				body: body({
					a: {snapToGrid: false, tags: ['one']},
					b: {snapToGrid: false, tags: ['b']}
				}),
				etag: '"loaded"'
			});
			await loadLibrary();
		});

		it('makes its changes to the newer version instead', async () => {
			// In the meantime, someone else has changed a, removed b, and added c.

			getObjectMock.mockResolvedValueOnce({
				body: body({
					a: {snapToGrid: true, tags: ['theirs']},
					c: {snapToGrid: false, tags: ['c']}
				}),
				etag: '"theirs"'
			});
			putObjectMock.mockRejectedValueOnce(new ConflictError('library.json'));
			setLibraryEntry('d', {snapToGrid: false, tags: ['d']});
			removeLibraryEntry('b');
			await flushSaves();
			expect(putObjectMock.mock.calls[1]).toEqual([
				'library.json',
				body({
					a: {snapToGrid: true, tags: ['theirs']},
					c: {snapToGrid: false, tags: ['c']},
					d: {snapToGrid: false, tags: ['d']}
				}),
				{...jsonOptions, ifMatch: '"theirs"'}
			]);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('gives up if it keeps happening, and tries again later', async () => {
			getObjectMock.mockResolvedValue({body: body({}), etag: '"theirs"'});
			putObjectMock.mockRejectedValue(new ConflictError('library.json'));
			setLibraryEntry('d', {snapToGrid: false, tags: ['d']});
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(4);
			expect(getSaveStatus().state).toBe('failed');
			expect(hasUnsavedChanges()).toBe(true);
			putObjectMock.mockResolvedValue({etag: '"saved"'});
			setLibraryEntry('e', {snapToGrid: false, tags: []});
			await flushSaves();
			expect(putObjectMock.mock.calls[4][1]).toBe(
				body({
					d: {snapToGrid: false, tags: ['d']},
					e: {snapToGrid: false, tags: []}
				})
			);
			expect(getSaveStatus().state).toBe('saved');
		});
	});
});
