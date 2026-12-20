import {createHash, webcrypto} from 'crypto';
import {TextDecoder, TextEncoder} from 'util';
import {
	checkConnection,
	ConflictError,
	connectionLost,
	deleteObject,
	endSession,
	getObject,
	isConnected,
	listObjects,
	objectUrl,
	OfflineError,
	publicUrl,
	putObject,
	RemoteStorageError,
	resetConnection,
	SignedOutError,
	storyKey,
	storyNameFromKey,
	subscribeToConnection
} from '../client';

interface FakeResponseInit {
	body?: string;
	headers?: Record<string, string>;
	status?: number;
}

function fakeResponse({
	body = '',
	headers = {},
	status = 200
}: FakeResponseInit) {
	const lowerCased = Object.fromEntries(
		Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])
	);

	return {
		status,
		headers: {get: (name: string) => lowerCased[name.toLowerCase()] ?? null},
		ok: status >= 200 && status < 300,
		text: async () => body
	};
}

function listXml(
	contents: {
		etag?: string;
		key: string;
		lastModified?: string;
		size?: number;
	}[],
	nextToken?: string
) {
	return (
		'<?xml version="1.0" encoding="UTF-8"?>\n' +
		'<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
		`<IsTruncated>${nextToken ? 'true' : 'false'}</IsTruncated>` +
		contents
			.map(
				({etag, key, lastModified, size}) =>
					`<Contents><Key>${key}</Key>` +
					(lastModified ? `<LastModified>${lastModified}</LastModified>` : '') +
					(etag ? `<ETag>&quot;${etag}&quot;</ETag>` : '') +
					(size !== undefined ? `<Size>${size}</Size>` : '') +
					'</Contents>'
			)
			.join('') +
		(nextToken
			? `<NextContinuationToken>${nextToken}</NextContinuationToken>`
			: '') +
		'</ListBucketResult>'
	);
}

describe('remote storage client', () => {
	const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
	const originalTextEncoder = (globalThis as any).TextEncoder;
	let fetchMock: jest.Mock;

	beforeEach(() => {
		// jsdom doesn't provide these.

		Object.defineProperty(globalThis, 'crypto', {
			configurable: true,
			value: webcrypto
		});
		(globalThis as any).TextEncoder = TextEncoder;
		fetchMock = jest.fn();
		(globalThis as any).fetch = fetchMock;
		resetConnection();
	});

	afterEach(() => {
		if (originalCrypto) {
			Object.defineProperty(globalThis, 'crypto', originalCrypto);
		} else {
			delete (globalThis as any).crypto;
		}

		(globalThis as any).TextEncoder = originalTextEncoder;
		delete (globalThis as any).fetch;
	});

	describe('objectUrl()', () => {
		it('puts keys under /data/', () =>
			expect(objectUrl('prefs.json')).toBe('/data/prefs.json'));

		it('percent-encodes each segment of the key', () =>
			expect(objectUrl("stories/A story's name (1)! *+&?#.twee")).toBe(
				'/data/stories/A%20story%27s%20name%20%281%29%21%20%2A%2B%26%3F%23.twee'
			));

		it('encodes non-ASCII characters as UTF-8', () =>
			expect(objectUrl('stories/Ünïcödé ✓.twee')).toBe(
				'/data/stories/%C3%9Cn%C3%AFc%C3%B6d%C3%A9%20%E2%9C%93.twee'
			));
	});

	describe('publicUrl()', () => {
		it('returns a full URL outside /data/ for published stories and resources', () => {
			expect(publicUrl('published/my-story/index.html')).toBe(
				`${window.location.origin}/published/my-story/index.html`
			);
			expect(publicUrl('resources/ABC-123/map.png')).toBe(
				`${window.location.origin}/resources/ABC-123/map.png`
			);
		});

		it('percent-encodes each segment of the key', () =>
			expect(publicUrl('resources/ABC/a b?#%.png')).toBe(
				`${window.location.origin}/resources/ABC/a%20b%3F%23%25.png`
			));

		it.each([
			['prefs.json'],
			['stories/A.twee'],
			['publish-records/ABC.json'],
			['published'],
			['resourcesx/a.png'],
			['']
		])('throws an error for "%s", which is not public', key =>
			expect(() => publicUrl(key)).toThrow()
		);
	});

	describe('storyKey() and storyNameFromKey()', () => {
		it('stores stories as Twee files under stories/', () =>
			expect(storyKey('My Story')).toBe('stories/My Story.twee'));

		it.each([
			['My Story'],
			['a/b'],
			['100% done'],
			['already %2F escaped'],
			['/leading and trailing/'],
			['..'],
			['.'],
			['']
		])('round-trips the story name "%s" without adding path segments', name => {
			const key = storyKey(name);

			expect(key.split('/').length).toBe(2);
			expect(storyNameFromKey(key)).toBe(name);
		});

		it.each([
			['prefs.json'],
			['stories/a.txt'],
			['stories/sub/a.twee'],
			['a.twee']
		])('returns undefined for the non-story key "%s"', key =>
			expect(storyNameFromKey(key)).toBeUndefined()
		);
	});

	describe('listObjects()', () => {
		it('requests a URL-encoded listing of the prefix', async () => {
			fetchMock.mockResolvedValue(fakeResponse({body: listXml([])}));
			expect(await listObjects('stories/')).toEqual([]);
			expect(fetchMock.mock.calls).toEqual([
				[
					'/data/?list-type=2&encoding-type=url&prefix=stories%2F',
					{cache: 'no-store', credentials: 'same-origin'}
				]
			]);
		});

		it('resolves to the objects listed, with keys decoded', async () => {
			fetchMock.mockResolvedValue(
				fakeResponse({
					body: listXml([
						{
							etag: 'abc',
							key: 'stories/My%20Story.twee',
							lastModified: '2026-12-13T08:00:00.000Z',
							size: 12
						},
						{key: 'stories/Plus+and%2Bplus%20%C3%9C.twee'},
						{key: 'stories/a%252Fb.twee'}
					])
				})
			);
			expect(await listObjects('stories/')).toEqual([
				{
					etag: '"abc"',
					key: 'stories/My Story.twee',
					lastModified: new Date('2026-12-13T08:00:00.000Z'),
					size: 12
				},
				{
					etag: undefined,
					key: 'stories/Plus and+plus Ü.twee',
					lastModified: undefined,
					size: undefined
				},
				{
					etag: undefined,
					key: 'stories/a%2Fb.twee',
					lastModified: undefined,
					size: undefined
				}
			]);
		});

		it('requests further pages while the listing is truncated', async () => {
			fetchMock
				.mockResolvedValueOnce(
					fakeResponse({body: listXml([{key: 'stories/a.twee'}], 'token 1/+')})
				)
				.mockResolvedValueOnce(
					fakeResponse({body: listXml([{key: 'stories/b.twee'}], 'token2')})
				)
				.mockResolvedValueOnce(
					fakeResponse({body: listXml([{key: 'stories/c.twee'}])})
				);
			expect((await listObjects('stories/')).map(({key}) => key)).toEqual([
				'stories/a.twee',
				'stories/b.twee',
				'stories/c.twee'
			]);
			expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
				'/data/?list-type=2&encoding-type=url&prefix=stories%2F',
				'/data/?list-type=2&encoding-type=url&prefix=stories%2F&continuation-token=token+1%2F%2B',
				'/data/?list-type=2&encoding-type=url&prefix=stories%2F&continuation-token=token2'
			]);
		});

		it('skips keys that cannot be decoded', async () => {
			jest.spyOn(console, 'warn').mockReturnValue();
			fetchMock.mockResolvedValue(
				fakeResponse({
					body: listXml([
						{key: 'stories/%E0%A4%A.twee'},
						{key: 'stories/ok.twee'}
					])
				})
			);
			expect((await listObjects('stories/')).map(({key}) => key)).toEqual([
				'stories/ok.twee'
			]);
		});

		it('rejects with a SignedOutError if the response is a 401', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await expect(listObjects('stories/')).rejects.toBeInstanceOf(
				SignedOutError
			);
		});

		it('rejects if the request fails', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 500}));
			await expect(listObjects('stories/')).rejects.toMatchObject({
				name: 'RemoteStorageError',
				status: 500
			});
		});

		it("rejects if the response isn't a listing", async () => {
			fetchMock.mockResolvedValue(
				fakeResponse({body: '<!doctype html><html><body>hi</body></html>'})
			);
			await expect(listObjects('stories/')).rejects.toBeInstanceOf(
				RemoteStorageError
			);
		});

		it('rejects if the network request itself fails', async () => {
			fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
			await expect(listObjects('stories/')).rejects.toBeInstanceOf(
				RemoteStorageError
			);
		});
	});

	describe('getObject()', () => {
		it("resolves to the object's body, ETag, and last modified date", async () => {
			fetchMock.mockResolvedValue(
				fakeResponse({
					body: 'mock-body',
					headers: {
						ETag: '"abc"',
						'Last-Modified': 'Sun, 13 Dec 2026 08:00:00 GMT'
					}
				})
			);
			expect(await getObject('stories/My Story.twee')).toEqual({
				body: 'mock-body',
				etag: '"abc"',
				lastModified: new Date('2026-12-13T08:00:00.000Z')
			});
			expect(fetchMock.mock.calls).toEqual([
				[
					'/data/stories/My%20Story.twee',
					{cache: 'no-store', credentials: 'same-origin'}
				]
			]);
		});

		it('resolves to undefined if the response is a 404', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 404}));
			expect(await getObject('prefs.json')).toBeUndefined();
		});

		it.each([[403], [500]])(
			'rejects with a RemoteStorageError if the response is a %d',
			async status => {
				fetchMock.mockResolvedValue(fakeResponse({status}));
				await expect(getObject('prefs.json')).rejects.toBeInstanceOf(
					RemoteStorageError
				);
			}
		);

		it('rejects with a SignedOutError if the response is a 401', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await expect(getObject('prefs.json')).rejects.toBeInstanceOf(
				SignedOutError
			);
		});

		it('rejects if the request fails otherwise', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 503}));
			await expect(getObject('prefs.json')).rejects.toMatchObject({
				name: 'RemoteStorageError',
				status: 503
			});
		});
	});

	describe('putObject()', () => {
		const body = 'Ünïcödé body ✓\n';
		const bodyHash = createHash('sha256').update(body, 'utf8').digest('hex');

		function sentRequest() {
			const [url, init] = fetchMock.mock.calls[0];

			return {
				url,
				body: new TextDecoder().decode(init.body),
				headers: init.headers as Record<string, string>,
				method: init.method
			};
		}

		beforeEach(() =>
			fetchMock.mockResolvedValue(fakeResponse({headers: {ETag: '"new"'}}))
		);

		it('PUTs bytes exactly as they are, with their SHA-256 hash', async () => {
			// Not valid UTF-8, as an image wouldn't be.

			const bytes = new Uint8Array([0, 255, 137, 80, 78, 71, 13, 10, 254]);

			await putObject('resources/ABC/a.png', bytes, {contentType: 'image/png'});

			const [url, init] = fetchMock.mock.calls[0];

			expect(url).toBe('/data/resources/ABC/a.png');
			expect(Array.from(init.body as Uint8Array)).toEqual(Array.from(bytes));
			expect(init.headers).toEqual({
				'Content-Type': 'image/png',
				'x-amz-content-sha256': createHash('sha256').update(bytes).digest('hex')
			});
		});

		it('PUTs the body as UTF-8 with a SHA-256 hash of exactly those bytes', async () => {
			expect(
				await putObject('stories/My Story.twee', body, {
					contentType: 'text/plain; charset=utf-8'
				})
			).toEqual({etag: '"new"'});
			expect(sentRequest()).toEqual({
				body,
				headers: {
					'Content-Type': 'text/plain; charset=utf-8',
					'x-amz-content-sha256': bodyHash
				},
				method: 'PUT',
				url: '/data/stories/My%20Story.twee'
			});
			expect(fetchMock.mock.calls[0][1]).toMatchObject({
				cache: 'no-store',
				credentials: 'same-origin'
			});
		});

		it('sends the right hash for an empty body', async () => {
			await putObject('empty', '');
			expect(sentRequest().headers['x-amz-content-sha256']).toBe(
				'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
			);
		});

		it('sends an If-Match header with the ETag exactly as given', async () => {
			await putObject('key', body, {ifMatch: '"abc"'});
			expect(sentRequest().headers['If-Match']).toBe('"abc"');
			expect(sentRequest().headers).not.toHaveProperty('If-None-Match');
		});

		it('sends an If-None-Match header when asked to only create', async () => {
			await putObject('key', body, {ifNoneMatch: '*'});
			expect(sentRequest().headers['If-None-Match']).toBe('*');
			expect(sentRequest().headers).not.toHaveProperty('If-Match');
		});

		it('sends neither header by default', async () => {
			await putObject('key', body);
			expect(sentRequest().headers).not.toHaveProperty('If-Match');
			expect(sentRequest().headers).not.toHaveProperty('If-None-Match');
		});

		it.each([[412], [409]])(
			'rejects with a ConflictError if the response is a %d',
			async status => {
				fetchMock.mockResolvedValue(fakeResponse({status}));

				const result = putObject('key', body, {ifMatch: '"abc"'});

				await expect(result).rejects.toBeInstanceOf(ConflictError);
				await expect(result).rejects.toMatchObject({key: 'key'});
			}
		);

		it('rejects with a ConflictError if the object it expected to replace is gone', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 404}));
			await expect(
				putObject('key', body, {ifMatch: '"abc"'})
			).rejects.toBeInstanceOf(ConflictError);
		});

		it('rejects with a SignedOutError if the response is a 401', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await expect(putObject('key', body)).rejects.toBeInstanceOf(
				SignedOutError
			);
		});

		it.each([[400], [403], [404], [500]])(
			'rejects with an ordinary error if the response is a %d',
			async status => {
				fetchMock.mockResolvedValue(fakeResponse({status}));
				await expect(putObject('key', body)).rejects.toMatchObject({
					status,
					name: 'RemoteStorageError'
				});
			}
		);

		it("resolves without an ETag if the response doesn't have one", async () => {
			fetchMock.mockResolvedValue(fakeResponse({}));
			expect(await putObject('key', body)).toEqual({etag: undefined});
		});
	});

	describe('deleteObject()', () => {
		it('sends a DELETE request for the object', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 204}));
			await deleteObject('stories/My Story.twee');
			expect(fetchMock.mock.calls).toEqual([
				[
					'/data/stories/My%20Story.twee',
					{cache: 'no-store', credentials: 'same-origin', method: 'DELETE'}
				]
			]);
		});

		it("resolves if the object didn't exist", async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 404}));
			await expect(deleteObject('key')).resolves.toBeUndefined();
		});

		it('rejects with a SignedOutError if the response is a 401', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await expect(deleteObject('key')).rejects.toBeInstanceOf(SignedOutError);
		});

		it('rejects if the request fails otherwise', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 500}));
			await expect(deleteObject('key')).rejects.toBeInstanceOf(
				RemoteStorageError
			);
		});
	});

	describe('endSession()', () => {
		it('requests /auth/logout', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 204}));
			await endSession();
			expect(fetchMock.mock.calls).toEqual([
				['/auth/logout', {cache: 'no-store', credentials: 'same-origin'}]
			]);
		});

		it('resolves if the user was already signed out', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await expect(endSession()).resolves.toBeUndefined();
		});

		it('rejects if the request fails', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 500}));
			await expect(endSession()).rejects.toBeInstanceOf(RemoteStorageError);
		});
	});

	describe("when online storage can't be reached", () => {
		it('rejects with an OfflineError', async () => {
			fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

			const error = await getObject('key').catch(e => e);

			expect(error).toBeInstanceOf(OfflineError);
			expect(error).toBeInstanceOf(RemoteStorageError);
			expect(error.name).toBe('OfflineError');
			expect(error.message).toContain('Failed to fetch');
		});

		it("doesn't treat a refusal or a failure by storage as being offline", async () => {
			for (const status of [401, 403, 500, 503]) {
				fetchMock.mockResolvedValue(fakeResponse({status}));
				expect(await getObject('key').catch(e => e)).not.toBeInstanceOf(
					OfflineError
				);
			}
		});
	});

	describe('keeping track of the connection', () => {
		it("doesn't know whether there's a connection until something is tried", () =>
			expect(isConnected()).toBeUndefined());

		it('knows there is one once anything is answered, even with a refusal', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			await getObject('key').catch(() => {});
			expect(isConnected()).toBe(true);
		});

		it("knows there isn't one once a request fails to get through", async () => {
			fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
			await getObject('key').catch(() => {});
			expect(isConnected()).toBe(false);
		});

		it('takes the word of connectionLost()', () => {
			connectionLost();
			expect(isConnected()).toBe(false);
		});

		it('tells listeners when it changes, until they unsubscribe', async () => {
			const listener = jest.fn();
			const unsubscribe = subscribeToConnection(listener);

			fetchMock.mockResolvedValue(fakeResponse({body: '{}'}));
			await getObject('key');
			await getObject('key');
			expect(listener.mock.calls).toEqual([[true]]);
			fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
			await getObject('key').catch(() => {});
			expect(listener.mock.calls).toEqual([[true], [false]]);
			unsubscribe();
			fetchMock.mockResolvedValue(fakeResponse({body: '{}'}));
			await getObject('key');
			expect(listener).toHaveBeenCalledTimes(2);
		});
	});

	describe('giving up on a slow connection', () => {
		beforeEach(() => jest.useFakeTimers());
		afterEach(() => jest.useRealTimers());

		// Stands in for a request that never gets an answer, but can be
		// abandoned.

		function hangingFetch() {
			fetchMock.mockImplementation(
				(_, {signal}: RequestInit) =>
					new Promise((resolve, reject) =>
						signal?.addEventListener('abort', () =>
							reject(new Error('mock-aborted'))
						)
					)
			);
		}

		it('rejects with an OfflineError once the time limit passes', async () => {
			hangingFetch();

			const result = getObject('key', {timeout: 5000}).catch(e => e);

			jest.advanceTimersByTime(4999);
			expect(isConnected()).toBeUndefined();
			jest.advanceTimersByTime(1);
			expect(await result).toBeInstanceOf(OfflineError);
			expect(isConnected()).toBe(false);
		});

		it('applies the limit to listing too', async () => {
			hangingFetch();

			const result = listObjects('stories/', {timeout: 5000}).catch(e => e);

			jest.advanceTimersByTime(5000);
			expect(await result).toBeInstanceOf(OfflineError);
		});

		it('sets no limit unless asked to', async () => {
			fetchMock.mockResolvedValue(fakeResponse({body: '{}'}));
			await getObject('key');
			expect(fetchMock.mock.calls[0][1].signal).toBeUndefined();
		});

		it("doesn't abandon a request that was answered in time", async () => {
			fetchMock.mockResolvedValue(fakeResponse({body: 'mock-body'}));
			expect((await getObject('key', {timeout: 5000}))?.body).toBe('mock-body');
			expect(jest.getTimerCount()).toBe(0);
		});
	});

	describe('checkConnection()', () => {
		it('asks whether there is a session, and resolves to true if answered', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 204}));
			expect(await checkConnection()).toBe(true);
			expect(fetchMock.mock.calls[0][0]).toBe('/auth/session');
			expect(isConnected()).toBe(true);
		});

		it('counts being told the user is signed out as an answer', async () => {
			fetchMock.mockResolvedValue(fakeResponse({status: 401}));
			expect(await checkConnection()).toBe(true);
			expect(isConnected()).toBe(true);
		});

		it("resolves to false if there's no answer", async () => {
			fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
			expect(await checkConnection()).toBe(false);
			expect(isConnected()).toBe(false);
		});
	});
});
