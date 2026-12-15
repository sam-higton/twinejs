import {
	deleteObject,
	listObjects,
	putObject,
	RemoteStorageError
} from '../../client';
import {
	deleteResource,
	listResources,
	maxResourceSize,
	resourceContentType,
	resourceKind,
	resourceName,
	resourcePrefix,
	ResourceTooLargeError,
	uploadResource
} from '..';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	deleteObject: jest.fn(),
	listObjects: jest.fn(),
	putObject: jest.fn()
}));

const story = {ifid: 'abc-123'};
const prefix = 'resources/ABC-123/';
const urlPrefix = `${window.location.origin}/resources/ABC-123/`;

// jsdom's File doesn't implement arrayBuffer().

function fakeFile(name: string, contents: string | number[], type = '') {
	const bytes =
		typeof contents === 'string'
			? Array.from(Buffer.from(contents, 'utf8'))
			: contents;

	return {
		name,
		type,
		size: bytes.length,
		arrayBuffer: async () => new Uint8Array(bytes).buffer
	} as unknown as File;
}

describe('story resources', () => {
	const deleteObjectMock = deleteObject as jest.Mock;
	const listObjectsMock = listObjects as jest.Mock;
	const putObjectMock = putObject as jest.Mock;

	beforeEach(() => {
		deleteObjectMock.mockReset().mockResolvedValue(undefined);
		listObjectsMock.mockReset().mockResolvedValue([]);
		putObjectMock.mockReset().mockResolvedValue({});
	});

	describe('resourceName()', () => {
		it.each([
			['map.png', 'map.png'],
			['World Map (v2).png', 'World-Map-v2.png'],
			['  spaced  out .js', 'spaced-out.js'],
			['a/b\\c.png', 'a-b-c.png'],
			['../../prefs.json', 'prefs.json'],
			['..', 'file'],
			['.', 'file'],
			['', 'file'],
			['???', 'file'],
			['.hidden', 'hidden'],
			['naïve café.jpg', 'na-ve-caf.jpg'],
			['100% #1 & more?.gif', '100-1-more.gif'],
			['under_score-and.dots.min.js', 'under_score-and.dots.min.js']
		])('turns "%s" into "%s"', (input, expected) =>
			expect(resourceName(input)).toBe(expected)
		);

		it('only ever returns characters that are safe anywhere in a URL', () => {
			for (let code = 0; code < 256; code++) {
				expect(
					resourceName(`a${String.fromCharCode(code)}b${code}.png`)
				).toMatch(/^[A-Za-z0-9._-]+$/);
			}
		});

		it('never returns a name that could refer to another folder', () => {
			for (const input of ['..', '.', '...', '../x', './x', '..\\x', '/x']) {
				const result = resourceName(input);

				expect(result).not.toMatch(/^\.+$/);
				expect(result).not.toMatch(/[/\\]/);
				expect(result).not.toBe('');
			}
		});

		it('limits how long a name is', () =>
			expect(resourceName('a'.repeat(300) + '.png').length).toBe(100));
	});

	describe('resourceKind() and resourceContentType()', () => {
		it.each([
			['a.png', 'image', 'image/png'],
			['a.PNG', 'image', 'image/png'],
			['a.jpg', 'image', 'image/jpeg'],
			['a.jpeg', 'image', 'image/jpeg'],
			['a.gif', 'image', 'image/gif'],
			['a.webp', 'image', 'image/webp'],
			['a.svg', 'image', 'image/svg+xml'],
			['a.js', 'script', 'text/javascript; charset=utf-8'],
			['a.min.js', 'script', 'text/javascript; charset=utf-8'],
			['a.mjs', 'script', 'text/javascript; charset=utf-8'],
			['a.css', 'style', 'text/css; charset=utf-8'],
			['a.mp3', 'audio', 'audio/mpeg'],
			['a.ogg', 'audio', 'audio/ogg'],
			['a.wav', 'audio', 'audio/wav']
		])('recognizes %s as %s, stored as %s', (name, kind, contentType) => {
			expect(resourceKind(name)).toBe(kind);
			expect(resourceContentType(name)).toBe(contentType);
		});

		it("goes by the file's name over what the browser reports, so scripts always run", () =>
			expect(resourceContentType('a.js', 'application/x-javascript')).toBe(
				'text/javascript; charset=utf-8'
			));

		it("uses what the browser reports for a file it doesn't recognize", () => {
			expect(resourceKind('a.woff2')).toBe('other');
			expect(resourceContentType('a.woff2', 'font/woff2')).toBe('font/woff2');
		});

		it('falls back to a generic type', () => {
			expect(resourceKind('noextension')).toBe('other');
			expect(resourceContentType('noextension')).toBe(
				'application/octet-stream'
			);
			expect(resourceContentType('a.unknown', '')).toBe(
				'application/octet-stream'
			);
		});

		it("isn't confused by names of built-in properties", () => {
			expect(resourceKind('a.constructor')).toBe('other');
			expect(resourceKind('a.toString')).toBe('other');
			expect(resourceContentType('a.constructor')).toBe(
				'application/octet-stream'
			);
		});
	});

	describe('resourcePrefix()', () => {
		it('is a folder named after the IFID, in capitals', () =>
			expect(resourcePrefix({ifid: 'abc-123'})).toBe('resources/ABC-123/'));

		it("can't refer to anything outside resources/", () => {
			for (const ifid of ['..', '../stories', 'a/b', '', '.', 'a b']) {
				expect(resourcePrefix({ifid})).toMatch(
					/^resources\/[A-Za-z0-9._-]+\/$/
				);
				expect(resourcePrefix({ifid})).not.toMatch(/\/\.+\//);
			}
		});
	});

	describe('listResources()', () => {
		it("lists what's stored under the story's prefix", async () => {
			const lastModified = new Date('2026-01-02T03:04:05Z');

			listObjectsMock.mockResolvedValue([
				{key: prefix + 'map.png', lastModified, size: 1234},
				{key: prefix + 'helper.js', size: 30}
			]);
			expect(await listResources(story)).toEqual([
				{
					kind: 'script',
					lastModified: undefined,
					name: 'helper.js',
					size: 30,
					url: urlPrefix + 'helper.js'
				},
				{
					kind: 'image',
					lastModified,
					name: 'map.png',
					size: 1234,
					url: urlPrefix + 'map.png'
				}
			]);
			expect(listObjectsMock.mock.calls).toEqual([[prefix]]);
		});

		it('sorts by name, ignoring case and treating numbers as numbers', async () => {
			listObjectsMock.mockResolvedValue(
				['b.png', 'A.png', 'img10.png', 'img2.png', 'a2.png'].map(name => ({
					key: prefix + name
				}))
			);
			expect((await listResources(story)).map(({name}) => name)).toEqual([
				'A.png',
				'a2.png',
				'b.png',
				'img2.png',
				'img10.png'
			]);
		});

		it("leaves out anything that isn't directly under the prefix", async () => {
			listObjectsMock.mockResolvedValue([
				{key: prefix},
				{key: prefix + 'sub/a.png'},
				{key: 'resources/ABC-1234/b.png'},
				{key: 'stories/A.twee'},
				{key: prefix + 'ok.png'}
			]);
			expect((await listResources(story)).map(({name}) => name)).toEqual([
				'ok.png'
			]);
		});

		it('rejects if listing fails', async () => {
			const error = new RemoteStorageError('mock-error');

			listObjectsMock.mockRejectedValue(error);
			await expect(listResources(story)).rejects.toBe(error);
		});
	});

	describe('uploadResource()', () => {
		it('stores the file under a safe name with the right content type', async () => {
			const result = await uploadResource(
				story,
				fakeFile('World Map (v2).png', [1, 2, 3], 'image/png')
			);

			expect(putObjectMock).toHaveBeenCalledTimes(1);

			const [key, body, options] = putObjectMock.mock.calls[0];

			expect(key).toBe(prefix + 'World-Map-v2.png');
			expect(Array.from(body as Uint8Array)).toEqual([1, 2, 3]);
			expect(options).toEqual({contentType: 'image/png'});
			expect(result).toEqual({
				kind: 'image',
				lastModified: expect.any(Date),
				name: 'World-Map-v2.png',
				size: 3,
				url: urlPrefix + 'World-Map-v2.png'
			});
		});

		it('stores scripts as JavaScript whatever the browser calls them', async () => {
			await uploadResource(story, fakeFile('a.js', 'x()', 'text/plain'));
			expect(putObjectMock.mock.calls[0][2]).toEqual({
				contentType: 'text/javascript; charset=utf-8'
			});
		});

		it("doesn't make the upload conditional, so a file replaces one of the same name", async () => {
			await uploadResource(story, fakeFile('a.png', [1]));
			expect(putObjectMock.mock.calls[0][2].ifMatch).toBeUndefined();
			expect(putObjectMock.mock.calls[0][2].ifNoneMatch).toBeUndefined();
		});

		it('refuses a file that is too large without uploading it', async () => {
			const file = {
				name: 'big.png',
				type: 'image/png',
				size: maxResourceSize + 1,
				arrayBuffer: jest.fn()
			} as unknown as File;

			await expect(uploadResource(story, file)).rejects.toBeInstanceOf(
				ResourceTooLargeError
			);
			expect(file.arrayBuffer).not.toHaveBeenCalled();
			expect(putObjectMock).not.toHaveBeenCalled();
		});

		it('accepts a file that is exactly the largest size', async () => {
			const file = {
				name: 'big.png',
				type: 'image/png',
				size: maxResourceSize,
				arrayBuffer: async () => new ArrayBuffer(1)
			} as unknown as File;

			await uploadResource(story, file);
			expect(putObjectMock).toHaveBeenCalledTimes(1);
		});

		it("rejects if the file can't be read", async () => {
			const file = {
				name: 'a.png',
				type: '',
				size: 1,
				arrayBuffer: async () => {
					throw new Error('mock-read-error');
				}
			} as unknown as File;

			await expect(uploadResource(story, file)).rejects.toBeInstanceOf(
				RemoteStorageError
			);
			expect(putObjectMock).not.toHaveBeenCalled();
		});

		it('rejects if storing the file fails', async () => {
			const error = new RemoteStorageError('mock-error');

			putObjectMock.mockRejectedValue(error);
			await expect(uploadResource(story, fakeFile('a.png', [1]))).rejects.toBe(
				error
			);
		});
	});

	describe('deleteResource()', () => {
		it('deletes the file', async () => {
			await deleteResource(story, 'map.png');
			expect(deleteObjectMock.mock.calls).toEqual([[prefix + 'map.png']]);
		});

		it.each([[''], ['a/b.png'], ['../stories/A.twee']])(
			'refuses the name "%s", which could only be something else',
			async name => {
				await expect(deleteResource(story, name)).rejects.toThrow();
				expect(deleteObjectMock).not.toHaveBeenCalled();
			}
		);

		it('rejects if deleting fails', async () => {
			const error = new RemoteStorageError('mock-error');

			deleteObjectMock.mockRejectedValue(error);
			await expect(deleteResource(story, 'map.png')).rejects.toBe(error);
		});
	});
});
