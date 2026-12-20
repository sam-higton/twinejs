import {
	ConflictError,
	deleteObject,
	getObject,
	OfflineError,
	putObject,
	RemoteStorageError
} from '../../client';
import {createMemoryStore, setOfflineStore} from '../../offline-store';
import {
	AddressInUseError,
	getSitePublication,
	publishAddress,
	publishToSite,
	unpublishFromSite
} from '..';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	deleteObject: jest.fn(),
	getObject: jest.fn(),
	putObject: jest.fn()
}));

const story = {ifid: 'abc-123', name: 'My Story'};
const recordKey = 'publish-records/ABC-123.json';
const origin = window.location.origin;

describe('publishing to the site', () => {
	const deleteObjectMock = deleteObject as jest.Mock;
	const getObjectMock = getObject as jest.Mock;
	const putObjectMock = putObject as jest.Mock;

	// What's in storage, by key.

	let stored: Record<string, string>;

	// Everything that's been done to storage, in order.

	let log: string[];

	beforeEach(() => {
		stored = {};
		log = [];
		setOfflineStore(createMemoryStore());
		jest.spyOn(console, 'warn').mockReturnValue();
		getObjectMock.mockReset().mockImplementation(async (key: string) => {
			return key in stored ? {body: stored[key]} : undefined;
		});
		putObjectMock
			.mockReset()
			.mockImplementation(async (key: string, body: string, options) => {
				if (options?.ifNoneMatch === '*' && key in stored) {
					throw new ConflictError(key);
				}

				log.push(`put ${key}`);
				stored[key] = body;
				return {};
			});
		deleteObjectMock.mockReset().mockImplementation(async (key: string) => {
			log.push(`delete ${key}`);
			delete stored[key];
		});
	});

	afterEach(() => setOfflineStore());

	function record(address: string, publishedAt = '2026-01-02T03:04:05.000Z') {
		return JSON.stringify({address, publishedAt});
	}

	describe('publishAddress()', () => {
		it.each([
			['My Story', 'my-story'],
			['  Spaced   Out  ', 'spaced-out'],
			["It's a Story! (Part 2)", 'it-s-a-story-part-2'],
			['a/b\\c', 'a-b-c'],
			['../../stories', 'stories'],
			['UPPER', 'upper'],
			['Café Ünïcödé', 'café-ünïcödé'],
			['日本語の物語', '日本語の物語'],
			['100%', '100'],
			['a.b', 'a-b']
		])('publishes "%s" as "%s"', (name, expected) =>
			expect(publishAddress({ifid: 'abc-123', name})).toBe(expected)
		);

		it.each([[''], ['???'], ['..'], ['/'], ['   ']])(
			'uses the IFID for the name "%s", which has nothing usable in it',
			name =>
				expect(publishAddress({ifid: 'ABC-123', name})).toBe('story-abc-123')
		);

		it('never returns something that could refer to another folder', () => {
			for (const name of ['..', '.', '../x', 'a/../b', '%2e%2e', '..%2f']) {
				for (const ifid of ['abc', '..', '']) {
					const result = publishAddress({ifid, name});

					expect(result).not.toBe('');
					expect(result).not.toMatch(/[/\\.%]/);
				}
			}
		});

		it('limits how long an address is', () => {
			const result = publishAddress({ifid: 'abc', name: 'ab '.repeat(100)});

			expect(result.length).toBeLessThanOrEqual(100);
			expect(result).not.toMatch(/-$/);
		});
	});

	describe('getSitePublication()', () => {
		it("resolves to undefined if the story hasn't been published", async () => {
			expect(await getSitePublication(story)).toBeUndefined();
			expect(getObjectMock.mock.calls).toEqual([[recordKey]]);
		});

		it('resolves to where the story was published', async () => {
			stored[recordKey] = record('my-story');
			expect(await getSitePublication(story)).toEqual({
				address: 'my-story',
				publishedAt: new Date('2026-01-02T03:04:05.000Z'),
				url: `${origin}/published/my-story`
			});
		});

		it('percent-encodes the address in the URL', async () => {
			stored[recordKey] = record('café');
			expect((await getSitePublication(story))?.url).toBe(
				`${origin}/published/caf%C3%A9`
			);
		});

		it("copes with a record that doesn't say when", async () => {
			stored[recordKey] = JSON.stringify({address: 'my-story'});
			expect(await getSitePublication(story)).toEqual({
				address: 'my-story',
				publishedAt: undefined,
				url: `${origin}/published/my-story`
			});
		});

		it.each([
			['not JSON', '{bad'],
			['JSON null', 'null'],
			['missing an address', '{}'],
			['an empty address', '{"address":""}'],
			['an address that is not text', '{"address":5}'],
			['an address with a folder in it', '{"address":"a/b"}']
		])('resolves to undefined if the record is %s', async (_, body) => {
			stored[recordKey] = body;
			expect(await getSitePublication(story)).toBeUndefined();
		});

		it("keeps each story's record separate, whatever its IFID looks like", async () => {
			await getSitePublication({ifid: '../prefs'});
			expect(getObjectMock.mock.calls[0][0]).toMatch(
				/^publish-records\/[A-Z0-9._-]+\.json$/
			);
			expect(getObjectMock.mock.calls[0][0]).not.toContain('/../');
		});

		it('rejects if storage fails', async () => {
			const error = new RemoteStorageError('mock-error');

			getObjectMock.mockRejectedValue(error);
			await expect(getSitePublication(story)).rejects.toBe(error);
		});
	});

	describe('publishToSite()', () => {
		it('stores the story as a page at its address, then records it', async () => {
			const result = await publishToSite(story, '<html>mock</html>');

			expect(stored['published/my-story/index.html']).toBe('<html>mock</html>');
			expect(putObjectMock.mock.calls[0]).toEqual([
				'published/my-story/index.html',
				'<html>mock</html>',
				{contentType: 'text/html; charset=utf-8', ifNoneMatch: '*'}
			]);
			expect(JSON.parse(stored[recordKey])).toEqual({
				address: 'my-story',
				publishedAt: result.publishedAt?.toISOString()
			});
			expect(putObjectMock.mock.calls[1][2]).toEqual({
				contentType: 'application/json'
			});
			expect(result).toEqual({
				address: 'my-story',
				publishedAt: expect.any(Date),
				url: `${origin}/published/my-story`
			});
			expect(log).toEqual([
				'put published/my-story/index.html',
				`put ${recordKey}`
			]);
		});

		it('replaces what it published before', async () => {
			await publishToSite(story, 'first');
			log = [];
			await publishToSite(story, 'second');
			expect(stored['published/my-story/index.html']).toBe('second');
			expect(putObjectMock.mock.calls[2][2].ifNoneMatch).toBeUndefined();
			expect(log).toEqual([
				'put published/my-story/index.html',
				`put ${recordKey}`
			]);
		});

		it('moves to a new address if the story has been renamed, taking the old page down last', async () => {
			await publishToSite(story, 'first');
			log = [];

			const result = await publishToSite(
				{...story, name: 'New Name'},
				'second'
			);

			expect(result.address).toBe('new-name');
			expect(stored['published/new-name/index.html']).toBe('second');
			expect(stored['published/my-story/index.html']).toBeUndefined();
			expect(JSON.parse(stored[recordKey]).address).toBe('new-name');
			expect(log).toEqual([
				'put published/new-name/index.html',
				`put ${recordKey}`,
				'delete published/my-story/index.html'
			]);
		});

		it("refuses to replace a different story's page, and changes nothing", async () => {
			await publishToSite({ifid: 'other', name: 'My Story'}, 'theirs');
			log = [];

			const error = await publishToSite(story, 'ours').catch(e => e);

			expect(error).toBeInstanceOf(AddressInUseError);
			expect(error.address).toBe('my-story');
			expect(stored['published/my-story/index.html']).toBe('theirs');
			expect(stored[recordKey]).toBeUndefined();
			expect(log).toEqual([]);
		});

		it("refuses to move onto a different story's page, and leaves its own page up", async () => {
			await publishToSite({ifid: 'other', name: 'Taken'}, 'theirs');
			await publishToSite(story, 'ours');
			log = [];
			await expect(
				publishToSite({...story, name: 'Taken'}, 'ours again')
			).rejects.toBeInstanceOf(AddressInUseError);
			expect(stored['published/taken/index.html']).toBe('theirs');
			expect(stored['published/my-story/index.html']).toBe('ours');
			expect(JSON.parse(stored[recordKey]).address).toBe('my-story');
			expect(log).toEqual([]);
		});

		it("doesn't record anything if the page can't be stored", async () => {
			const error = new RemoteStorageError('mock-error');

			putObjectMock.mockRejectedValue(error);
			await expect(publishToSite(story, 'mock')).rejects.toBe(error);
			expect(stored).toEqual({});
		});

		it('publishes even if the old record is damaged', async () => {
			stored[recordKey] = '{bad';
			await publishToSite(story, 'mock');
			expect(stored['published/my-story/index.html']).toBe('mock');
			expect(JSON.parse(stored[recordKey]).address).toBe('my-story');
		});
	});

	describe('unpublishFromSite()', () => {
		it('takes the page down and forgets it was published', async () => {
			await publishToSite(story, 'mock');
			log = [];
			await unpublishFromSite(story);
			expect(stored).toEqual({});
			expect(log).toEqual([
				'delete published/my-story/index.html',
				`delete ${recordKey}`
			]);
			expect(await getSitePublication(story)).toBeUndefined();
		});

		it('takes down the page the story was published at, even if it has been renamed since', async () => {
			await publishToSite(story, 'mock');
			await unpublishFromSite({ifid: story.ifid});
			expect(stored['published/my-story/index.html']).toBeUndefined();
		});

		it("only touches the story's own page", async () => {
			await publishToSite({ifid: 'other', name: 'Other'}, 'theirs');
			await publishToSite(story, 'ours');
			await unpublishFromSite(story);
			expect(Object.keys(stored).sort()).toEqual([
				'publish-records/OTHER.json',
				'published/other/index.html'
			]);
		});

		it("doesn't take any page down if the story was never published", async () => {
			await publishToSite({ifid: 'other', name: 'My Story'}, 'theirs');
			log = [];
			await unpublishFromSite(story);
			expect(stored['published/my-story/index.html']).toBe('theirs');
			expect(log).toEqual([`delete ${recordKey}`]);
		});

		it('keeps the record if the page could not be taken down, so it can be tried again', async () => {
			await publishToSite(story, 'mock');
			deleteObjectMock.mockRejectedValueOnce(
				new RemoteStorageError('mock-error')
			);
			await expect(unpublishFromSite(story)).rejects.toThrow('mock-error');
			expect(stored[recordKey]).not.toBeUndefined();
		});
	});

	describe('without a connection', () => {
		const offline = () => Promise.reject(new OfflineError('mock-offline'));

		it('goes by where the story was published when we last knew', async () => {
			const published = await publishToSite(story, 'mock');

			getObjectMock.mockImplementation(offline);
			expect(await getSitePublication(story)).toEqual(published);
		});

		it('goes by what was found the last time we looked', async () => {
			stored[recordKey] = record('my-story');

			const found = await getSitePublication(story);

			getObjectMock.mockImplementation(offline);
			expect(await getSitePublication(story)).toEqual(found);
			expect(await getSitePublication({ifid: 'ABC-123'})).toEqual(found);
		});

		it("knows a story isn't published if it wasn't when we last looked", async () => {
			await getSitePublication(story);
			getObjectMock.mockImplementation(offline);
			expect(await getSitePublication(story)).toBeUndefined();
		});

		it('knows a story is no longer published once it has been taken down', async () => {
			await publishToSite(story, 'mock');
			await unpublishFromSite(story);
			getObjectMock.mockImplementation(offline);
			expect(await getSitePublication(story)).toBeUndefined();
		});

		it("rejects if we've never known either way", async () => {
			getObjectMock.mockImplementation(offline);
			await expect(getSitePublication(story)).rejects.toBeInstanceOf(
				OfflineError
			);
		});

		it("doesn't go by what it remembers when storage fails some other way", async () => {
			await publishToSite(story, 'mock');
			getObjectMock.mockRejectedValue(new RemoteStorageError('mock', 500));
			await expect(getSitePublication(story)).rejects.toBeInstanceOf(
				RemoteStorageError
			);
		});
	});
});
