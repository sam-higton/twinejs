import {readFileSync} from 'fs';
import {resolve} from 'path';
import {fakeStory} from '../../test-util';
import {
	addPreviewSupport,
	canMoveSugarCubeOn,
	emptyPreviewStorage,
	moveHarloweSession,
	moveSugarCubeOn,
	parsePreviewStorageMessage,
	previewStorageMessageType,
	previewStorageShim,
	resumeHarloweSessionInDebugMode,
	storyForPreview,
	withPreviewStorage
} from '../preview';

const script = `<script data-twine-preview>${previewStorageShim}</script>`;

describe('addPreviewSupport', () => {
	it('adds a script at the start of <head>', () =>
		expect(
			addPreviewSupport(
				'<!DOCTYPE html><html><head><title>Test</title></head><body></body></html>'
			)
		).toBe(
			`<!DOCTYPE html><html><head>${script}<title>Test</title></head><body></body></html>`
		));

	it('handles attributes on <head>', () =>
		expect(
			addPreviewSupport(
				'<html><head data-test="value"><title>Test</title></head></html>'
			)
		).toBe(
			`<html><head data-test="value">${script}<title>Test</title></head></html>`
		));

	it('handles an uppercase <HEAD>', () =>
		expect(
			addPreviewSupport('<HTML><HEAD><TITLE>Test</TITLE></HEAD></HTML>')
		).toBe(`<HTML><HEAD>${script}<TITLE>Test</TITLE></HEAD></HTML>`));

	it("doesn't mistake <header> for <head>", () =>
		expect(
			addPreviewSupport('<html><body><header>Test</header></body></html>')
		).toBe(`<html>${script}<body><header>Test</header></body></html>`));

	it('adds the script after <html> if there is no <head>', () =>
		expect(
			addPreviewSupport('<!DOCTYPE html><html lang="en"><body></body></html>')
		).toBe(`<!DOCTYPE html><html lang="en">${script}<body></body></html>`));

	it('adds the script after the doctype if there is no <head> or <html>', () =>
		expect(addPreviewSupport('<!doctype html><p>Test</p>')).toBe(
			`<!doctype html>${script}<p>Test</p>`
		));

	it('adds the script at the start if there is no document structure', () =>
		expect(addPreviewSupport('<p>Test</p>')).toBe(`${script}<p>Test</p>`));

	it('only adds the script once', () => {
		const result = addPreviewSupport(
			'<!DOCTYPE html><html><head></head><body><head></head></body></html>'
		);

		expect(result.split('data-twine-preview').length).toBe(2);
	});

	it("isn't affected by replacement patterns in the source", () =>
		expect(addPreviewSupport("<html><head>$& $1 $'</head></html>")).toBe(
			`<html><head>${script}$& $1 $'</head></html>`
		));
});

describe('previewStorageShim', () => {
	function runShim(fakeWindow: any) {
		// eslint-disable-next-line no-new-func
		new Function('window', previewStorageShim)(fakeWindow);
	}

	function windowWithoutStorage() {
		const result: any = {};

		for (const name of ['localStorage', 'sessionStorage']) {
			Object.defineProperty(result, name, {
				configurable: true,
				get() {
					throw new Error('The operation is insecure.');
				}
			});
		}

		return result;
	}

	it('is valid JavaScript', () =>
		expect(() => new Function(previewStorageShim)).not.toThrow());

	it('leaves working storage alone', () => {
		const localStorage = {getItem: jest.fn()};
		const sessionStorage = {getItem: jest.fn()};
		const fakeWindow = {localStorage, sessionStorage};

		runShim(fakeWindow);
		expect(fakeWindow.localStorage).toBe(localStorage);
		expect(fakeWindow.sessionStorage).toBe(sessionStorage);
	});

	it('replaces only the storage that is unavailable', () => {
		const fakeWindow = windowWithoutStorage();
		const sessionStorage = {getItem: jest.fn()};

		Object.defineProperty(fakeWindow, 'sessionStorage', {
			configurable: true,
			value: sessionStorage
		});
		runShim(fakeWindow);
		expect(fakeWindow.sessionStorage).toBe(sessionStorage);
		expect(() => fakeWindow.localStorage.getItem('test')).not.toThrow();
	});

	it("doesn't throw if storage can't be replaced", () => {
		const fakeWindow: any = {};

		Object.defineProperty(fakeWindow, 'localStorage', {
			configurable: false,
			get() {
				throw new Error();
			}
		});
		Object.defineProperty(fakeWindow, 'sessionStorage', {
			configurable: false,
			get() {
				throw new Error();
			}
		});
		expect(() => runShim(fakeWindow)).not.toThrow();
	});

	describe.each(['localStorage', 'sessionStorage'])(
		'the stand-in for %s it creates when storage is unavailable',
		name => {
			let storage: Storage;

			beforeEach(() => {
				const fakeWindow = windowWithoutStorage();

				runShim(fakeWindow);
				storage = fakeWindow[name];
			});

			it('starts empty', () => {
				expect(storage.length).toBe(0);
				expect(storage.key(0)).toBeNull();
			});

			it('returns null for items that are not set', () =>
				expect(storage.getItem('nonexistent')).toBeNull());

			it("doesn't treat object prototype properties as items", () => {
				expect(storage.getItem('toString')).toBeNull();
				expect(storage.getItem('constructor')).toBeNull();
			});

			it('stores items', () => {
				storage.setItem('a', 'value-a');
				storage.setItem('b', 'value-b');
				expect(storage.getItem('a')).toBe('value-a');
				expect(storage.getItem('b')).toBe('value-b');
				expect(storage.length).toBe(2);
			});

			it('overwrites items', () => {
				storage.setItem('a', 'old');
				storage.setItem('a', 'new');
				expect(storage.getItem('a')).toBe('new');
				expect(storage.length).toBe(1);
			});

			it('converts keys and values to strings', () => {
				storage.setItem(1 as any, 2 as any);
				expect(storage.getItem('1')).toBe('2');
				expect(storage.getItem(1 as any)).toBe('2');
			});

			it('returns keys by index', () => {
				storage.setItem('a', 'value-a');
				storage.setItem('b', 'value-b');
				expect([storage.key(0), storage.key(1)].sort()).toEqual(['a', 'b']);
				expect(storage.key(2)).toBeNull();
				expect(storage.key(-1)).toBeNull();
			});

			it('removes items', () => {
				storage.setItem('a', 'value-a');
				storage.setItem('b', 'value-b');
				storage.removeItem('a');
				expect(storage.getItem('a')).toBeNull();
				expect(storage.getItem('b')).toBe('value-b');
				expect(storage.length).toBe(1);
			});

			it("doesn't throw when removing an item that isn't set", () =>
				expect(() => storage.removeItem('nonexistent')).not.toThrow());

			it('clears all items', () => {
				storage.setItem('a', 'value-a');
				storage.setItem('b', 'value-b');
				storage.clear();
				expect(storage.length).toBe(0);
				expect(storage.getItem('a')).toBeNull();
				storage.setItem('c', 'value-c');
				expect(storage.getItem('c')).toBe('value-c');
			});
		}
	);

	describe('starting with contents', () => {
		it('uses window.twinePreviewStorage if it is set', () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.twinePreviewStorage = {
				localStorage: {a: 'local-a'},
				sessionStorage: {a: 'session-a', b: 'session-b'}
			};
			runShim(fakeWindow);
			expect(fakeWindow.localStorage.length).toBe(1);
			expect(fakeWindow.localStorage.getItem('a')).toBe('local-a');
			expect(fakeWindow.sessionStorage.length).toBe(2);
			expect(fakeWindow.sessionStorage.getItem('a')).toBe('session-a');
			expect(fakeWindow.sessionStorage.getItem('b')).toBe('session-b');
		});

		it('allows the contents it starts with to be changed', () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.twinePreviewStorage = {sessionStorage: {a: '1', b: '2'}};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', 'changed');
			fakeWindow.sessionStorage.removeItem('b');
			expect(fakeWindow.sessionStorage.getItem('a')).toBe('changed');
			expect(fakeWindow.sessionStorage.getItem('b')).toBeNull();
			expect(fakeWindow.sessionStorage.length).toBe(1);
		});

		it("doesn't change window.twinePreviewStorage", () => {
			const fakeWindow = windowWithoutStorage();
			const initial = {localStorage: {}, sessionStorage: {a: '1'}};

			fakeWindow.twinePreviewStorage = initial;
			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', 'changed');
			fakeWindow.sessionStorage.clear();
			expect(initial).toEqual({localStorage: {}, sessionStorage: {a: '1'}});
		});

		it('ignores values that are not strings', () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.twinePreviewStorage = {
				sessionStorage: {good: 'yes', number: 1, object: {}, nothing: null}
			};
			runShim(fakeWindow);
			expect(fakeWindow.sessionStorage.length).toBe(1);
			expect(fakeWindow.sessionStorage.getItem('good')).toBe('yes');
		});

		it.each([
			['a string', 'bad'],
			['a number', 1],
			['null', null],
			['storage that is not an object', {sessionStorage: 'bad'}],
			['storage that is an array', {sessionStorage: ['bad']}]
		])('starts empty if window.twinePreviewStorage is %s', (_, value) => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.twinePreviewStorage = value;
			expect(() => runShim(fakeWindow)).not.toThrow();
			expect(fakeWindow.sessionStorage.getItem('0')).toBeNull();
			expect(fakeWindow.localStorage.length).toBe(0);
		});

		it('uses what it saved in the window name in preference, so that a story that reloads itself carries on from where it was', () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.twinePreviewStorage = {sessionStorage: {a: 'given'}};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.removeItem('a');
			fakeWindow.sessionStorage.setItem('b', 'set');
			fakeWindow.localStorage.setItem('c', 'local');

			// The page reloads. Everything is as it was at the start, except the
			// window name.

			const reloaded = windowWithoutStorage();

			reloaded.name = fakeWindow.name;
			reloaded.twinePreviewStorage = {sessionStorage: {a: 'given'}};
			runShim(reloaded);
			expect(reloaded.sessionStorage.getItem('a')).toBeNull();
			expect(reloaded.sessionStorage.getItem('b')).toBe('set');
			expect(reloaded.localStorage.getItem('c')).toBe('local');
		});

		it("ignores a window name that it didn't set", () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.name = 'something-else';
			fakeWindow.twinePreviewStorage = {sessionStorage: {a: 'given'}};
			runShim(fakeWindow);
			expect(fakeWindow.sessionStorage.getItem('a')).toBe('given');
		});

		it('starts empty if what is in the window name is corrupted', () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.name = 'twine-preview-storage:{not json';
			expect(() => runShim(fakeWindow)).not.toThrow();
			expect(fakeWindow.sessionStorage.length).toBe(0);
		});
	});

	describe('reporting changes', () => {
		function windowWithParent() {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.parent = {postMessage: jest.fn()};
			return fakeWindow;
		}

		function lastReport(fakeWindow: any) {
			const {calls} = fakeWindow.parent.postMessage.mock;

			return parsePreviewStorageMessage(calls[calls.length - 1][0]);
		}

		it("doesn't post a message until something changes", () => {
			const fakeWindow = windowWithParent();

			fakeWindow.twinePreviewStorage = {sessionStorage: {a: '1'}};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.getItem('a');
			fakeWindow.sessionStorage.key(0);
			expect(fakeWindow.parent.postMessage).not.toHaveBeenCalled();
		});

		it('posts everything in storage to the parent window when an item is set', () => {
			const fakeWindow = windowWithParent();

			fakeWindow.twinePreviewStorage = {localStorage: {kept: 'yes'}};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', '1');
			expect(fakeWindow.parent.postMessage).toHaveBeenCalledTimes(1);
			expect(fakeWindow.parent.postMessage.mock.calls[0]).toEqual([
				{type: previewStorageMessageType, storage: expect.any(String)},
				'*'
			]);
			expect(lastReport(fakeWindow)).toEqual({
				localStorage: {kept: 'yes'},
				sessionStorage: {a: '1'}
			});
		});

		it('posts a message when an item is removed', () => {
			const fakeWindow = windowWithParent();

			fakeWindow.twinePreviewStorage = {sessionStorage: {a: '1', b: '2'}};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.removeItem('a');
			expect(lastReport(fakeWindow)).toEqual({
				localStorage: {},
				sessionStorage: {b: '2'}
			});
		});

		it('posts a message when storage is cleared', () => {
			const fakeWindow = windowWithParent();

			fakeWindow.twinePreviewStorage = {
				localStorage: {c: '3'},
				sessionStorage: {a: '1', b: '2'}
			};
			runShim(fakeWindow);
			fakeWindow.sessionStorage.clear();
			expect(lastReport(fakeWindow)).toEqual({
				localStorage: {c: '3'},
				sessionStorage: {}
			});
		});

		it('only reports on storage it is standing in for', () => {
			const fakeWindow = windowWithParent();

			Object.defineProperty(fakeWindow, 'localStorage', {
				configurable: true,
				value: {getItem: jest.fn()}
			});
			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', '1');
			expect(
				JSON.parse(fakeWindow.parent.postMessage.mock.calls[0][0].storage)
			).toEqual({sessionStorage: {a: '1'}});
		});

		it('saves the same thing in the window name', () => {
			const fakeWindow = windowWithParent();

			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', '1');
			expect(fakeWindow.name).toBe(
				'twine-preview-storage:' +
					fakeWindow.parent.postMessage.mock.calls[0][0].storage
			);
		});

		it("doesn't post a message if there is no parent window", () => {
			const fakeWindow = windowWithoutStorage();

			runShim(fakeWindow);
			expect(() => fakeWindow.sessionStorage.setItem('a', '1')).not.toThrow();
			expect(fakeWindow.sessionStorage.getItem('a')).toBe('1');
		});

		it("doesn't post a message to itself if it is the top window", () => {
			const fakeWindow = windowWithoutStorage();

			fakeWindow.parent = fakeWindow;
			fakeWindow.postMessage = jest.fn();
			runShim(fakeWindow);
			fakeWindow.sessionStorage.setItem('a', '1');
			expect(fakeWindow.postMessage).not.toHaveBeenCalled();
		});

		it('still stores items if posting a message throws an error', () => {
			const fakeWindow = windowWithParent();

			fakeWindow.parent.postMessage.mockImplementation(() => {
				throw new Error();
			});
			runShim(fakeWindow);
			expect(() => fakeWindow.sessionStorage.setItem('a', '1')).not.toThrow();
			expect(fakeWindow.sessionStorage.getItem('a')).toBe('1');
		});
	});

	it('gives localStorage and sessionStorage separate contents', () => {
		const fakeWindow = windowWithoutStorage();

		runShim(fakeWindow);
		fakeWindow.localStorage.setItem('a', 'local');
		expect(fakeWindow.sessionStorage.getItem('a')).toBeNull();
	});
});

describe('storyForPreview', () => {
	it('preserves story properties besides zoom', () => {
		const story = fakeStory(2);
		const result = storyForPreview(story);

		expect(result).toEqual({
			...story,
			passages: expect.any(Array),
			zoom: 1
		});
	});

	it('preserves passage properties that affect how the story plays', () => {
		const story = fakeStory(3);

		story.passages[0].tags = ['test-tag'];

		const result = storyForPreview(story);

		expect(result.passages.length).toBe(3);

		for (let i = 0; i < story.passages.length; i++) {
			expect(result.passages[i]).toEqual(
				expect.objectContaining({
					id: story.passages[i].id,
					name: story.passages[i].name,
					story: story.passages[i].story,
					tags: story.passages[i].tags,
					text: story.passages[i].text
				})
			);
		}
	});

	it('gives the same result regardless of passage position, size, selection, highlighting, or story zoom', () => {
		const story = fakeStory(2);
		const changed = {
			...story,
			passages: story.passages.map(passage => ({
				...passage,
				height: passage.height + 100,
				highlighted: !passage.highlighted,
				left: passage.left + 100,
				selected: !passage.selected,
				top: passage.top + 100,
				width: passage.width + 100
			})),
			zoom: story.zoom + 1
		};

		expect(storyForPreview(changed)).toEqual(storyForPreview(story));
	});

	it('gives a different result if passage text changes', () => {
		const story = fakeStory(2);
		const changed = {
			...story,
			passages: [
				{...story.passages[0], text: story.passages[0].text + ' changed'},
				story.passages[1]
			]
		};

		expect(storyForPreview(changed)).not.toEqual(storyForPreview(story));
	});

	it("doesn't change the story it's given", () => {
		const story = fakeStory(2);
		const original = JSON.parse(JSON.stringify(story));

		storyForPreview(story);
		expect(JSON.parse(JSON.stringify(story))).toEqual(original);
	});
});

describe('parsePreviewStorageMessage', () => {
	function message(storage: unknown) {
		return {type: previewStorageMessageType, storage: JSON.stringify(storage)};
	}

	it('returns the storage in a message', () =>
		expect(
			parsePreviewStorageMessage(
				message({localStorage: {a: '1'}, sessionStorage: {b: '2', c: '3'}})
			)
		).toEqual({localStorage: {a: '1'}, sessionStorage: {b: '2', c: '3'}}));

	it('treats storage that is left out as empty', () => {
		expect(
			parsePreviewStorageMessage(message({sessionStorage: {b: '2'}}))
		).toEqual({localStorage: {}, sessionStorage: {b: '2'}});
		expect(parsePreviewStorageMessage(message({}))).toEqual(
			emptyPreviewStorage()
		);
	});

	it('ignores anything else in the storage', () =>
		expect(
			parsePreviewStorageMessage(
				message({sessionStorage: {b: '2'}, somethingElse: {d: '4'}})
			)
		).toEqual({localStorage: {}, sessionStorage: {b: '2'}}));

	it.each([
		['undefined', undefined],
		['null', null],
		['a string', 'twine-preview-storage'],
		['a number', 1],
		['an object without a type', {storage: '{}'}],
		['an object with a different type', {type: 'other', storage: '{}'}],
		['a message without storage', {type: previewStorageMessageType}],
		[
			'a message whose storage is not a string',
			{type: previewStorageMessageType, storage: {sessionStorage: {}}}
		],
		[
			'a message whose storage is not JSON',
			{type: previewStorageMessageType, storage: '{bad'}
		],
		['a message whose storage is JSON null', message(null)],
		['a message whose storage is a JSON string', message('bad')],
		['storage that is not an object', message({sessionStorage: 'bad'})],
		['storage that is an array', message({sessionStorage: ['bad']})],
		['storage that is null', message({sessionStorage: null})],
		[
			'storage containing a value that is not a string',
			message({sessionStorage: {a: '1', b: 2}})
		],
		[
			'storage containing a nested object',
			message({localStorage: {a: {b: 'c'}}})
		]
	])('returns undefined for %s', (_, value) =>
		expect(parsePreviewStorageMessage(value)).toBeUndefined()
	);

	it('returns undefined for a message that is unreasonably large', () => {
		expect(
			parsePreviewStorageMessage(
				message({sessionStorage: {a: 'x'.repeat(11 * 1024 * 1024)}})
			)
		).toBeUndefined();
		expect(
			parsePreviewStorageMessage(
				message({sessionStorage: {a: 'x'.repeat(1024 * 1024)}})
			)
		).not.toBeUndefined();
	});
});

describe('withPreviewStorage', () => {
	const html = addPreviewSupport('<html><head><title>x</title></head></html>');

	// Runs the scripts in HTML the way a browser would, in order, and returns
	// the window they ran in.

	function runScripts(source: string) {
		const fakeWindow: any = {};

		for (const name of ['localStorage', 'sessionStorage']) {
			Object.defineProperty(fakeWindow, name, {
				configurable: true,
				get() {
					throw new Error('The operation is insecure.');
				}
			});
		}

		const doc = new DOMParser().parseFromString(source, 'text/html');

		for (const script of Array.from(doc.querySelectorAll('script'))) {
			// eslint-disable-next-line no-new-func
			new Function('window', script.textContent!)(fakeWindow);
		}

		return fakeWindow;
	}

	it('returns the HTML unchanged if the storage is empty', () =>
		expect(withPreviewStorage(html, emptyPreviewStorage())).toBe(html));

	it("returns the HTML unchanged if it hasn't had preview support added", () =>
		expect(
			withPreviewStorage('<html><head></head></html>', {
				localStorage: {},
				sessionStorage: {a: '1'}
			})
		).toBe('<html><head></head></html>'));

	it('adds a script before the one that sets up storage, leaving the rest alone', () => {
		const result = withPreviewStorage(html, {
			localStorage: {},
			sessionStorage: {a: '1'}
		});
		const added = /<script data-twine-preview-storage>.*?<\/script>/s.exec(
			result
		)!;

		expect(added).not.toBeNull();
		expect(result.replace(added[0], '')).toBe(html);
		expect(result.indexOf(added[0])).toBeLessThan(
			result.indexOf('<script data-twine-preview>')
		);
		expect(result.startsWith('<html><head><script')).toBe(true);
	});

	it('makes the storage start with those contents', () => {
		const storage = {
			localStorage: {'(Saved Game) slot': 'saved'},
			sessionStorage: {'Saved Session': '["a","b"]', other: 'value'}
		};
		const result = runScripts(withPreviewStorage(html, storage));

		expect(result.localStorage.getItem('(Saved Game) slot')).toBe('saved');
		expect(result.localStorage.length).toBe(1);
		expect(result.sessionStorage.getItem('Saved Session')).toBe('["a","b"]');
		expect(result.sessionStorage.getItem('other')).toBe('value');
		expect(result.sessionStorage.length).toBe(2);
	});

	it.each([
		['a closing script tag', '</script><script>window.hacked = true</script>'],
		['an HTML comment', '<!-- --><script>window.hacked = true</script>'],
		['an entity', '&lt;script&gt; &amp;'],
		['quotes and backslashes', `"double" 'single' BS BSBS BSn`],
		['line separators', `aLSbPSc`],
		['characters outside the basic plane', '\u{a56c6}\u{1F600}'],
		['a replacement pattern', "$& $1 $' $`"]
	])('keeps a value containing %s intact and inert', (_, raw) => {
		const value = raw
			.replace(/BS/g, String.fromCharCode(92))
			.replace(/LS/g, String.fromCharCode(0x2028))
			.replace(/PS/g, String.fromCharCode(0x2029));
		const result = withPreviewStorage(html, {
			localStorage: {},
			sessionStorage: {[value]: value}
		});
		const scriptCount = (source: string) =>
			new DOMParser()
				.parseFromString(source, 'text/html')
				.querySelectorAll('script').length;

		expect(scriptCount(result)).toBe(scriptCount(html) + 1);

		const ranIn = runScripts(result);

		expect(ranIn.hacked).toBeUndefined();
		expect(ranIn.sessionStorage.getItem(value)).toBe(value);
	});

	it("doesn't change the storage it's given", () => {
		const storage = {localStorage: {a: '1'}, sessionStorage: {b: '2'}};

		withPreviewStorage(html, storage);
		expect(storage).toEqual({localStorage: {a: '1'}, sessionStorage: {b: '2'}});
	});
});

describe('moveHarloweSession', () => {
	function storageWithSession(session: unknown) {
		return {
			localStorage: {kept: 'local'},
			sessionStorage: {
				'Saved Session':
					typeof session === 'string' ? session : JSON.stringify(session),
				kept: 'session'
			}
		};
	}

	function sessionIn(storage: {sessionStorage: Record<string, string>}) {
		return JSON.parse(storage.sessionStorage['Saved Session']);
	}

	it('adds a turn at the passage if the session is at a different one', () => {
		const result = moveHarloweSession(storageWithSession(['a', 'b']), 'c');

		expect(sessionIn(result)).toEqual(['a', 'b', 'c']);
	});

	it('leaves everything else in storage alone', () => {
		const result = moveHarloweSession(storageWithSession(['a']), 'c');

		expect(result.localStorage).toEqual({kept: 'local'});
		expect(result.sessionStorage.kept).toBe('session');
		expect(Object.keys(result.sessionStorage).length).toBe(2);
	});

	it('keeps turns that record changes to variables as they are', () => {
		const turns = [
			'a',
			{passage: 'b', variables: {gold: '5', name: {at: 'a', from: 1, to: 4}}},
			{passage: 'c', variables: {}, seed: 'x', seedIter: 2}
		];

		expect(
			sessionIn(moveHarloweSession(storageWithSession(turns), 'd'))
		).toEqual([...turns, 'd']);
	});

	it('returns the same storage if the session is already at the passage', () => {
		const storage = storageWithSession(['a', 'b']);

		expect(moveHarloweSession(storage, 'b')).toBe(storage);
	});

	it('recognizes the passage of a last turn that records changes to variables', () => {
		const storage = storageWithSession(['a', {passage: 'b', variables: {}}]);

		expect(moveHarloweSession(storage, 'b')).toBe(storage);
	});

	it('adds a turn even if the passage was visited earlier in the session', () =>
		expect(
			sessionIn(moveHarloweSession(storageWithSession(['a', 'b']), 'a'))
		).toEqual(['a', 'b', 'a']));

	it('returns the same storage if there is no session', () => {
		const storage = {localStorage: {a: '1'}, sessionStorage: {b: '2'}};

		expect(moveHarloweSession(storage, 'c')).toBe(storage);
		expect(moveHarloweSession(emptyPreviewStorage(), 'c')).toEqual(
			emptyPreviewStorage()
		);
	});

	it.each([
		['is not JSON', '[bad'],
		['is not an array', {passage: 'a'}],
		['is an empty array', []],
		['contains a turn that is not a passage', ['a', 1]],
		['contains a null turn', ['a', null]],
		['contains a turn without a passage', ['a', {variables: {}}]],
		['contains a turn whose passage is not a name', ['a', {passage: 2}]]
	])('removes the session if it %s', (_, session) => {
		const result = moveHarloweSession(storageWithSession(session), 'c');

		expect(result.sessionStorage).toEqual({kept: 'session'});
		expect(result.localStorage).toEqual({kept: 'local'});
	});

	it("doesn't change the storage it's given", () => {
		const storage = storageWithSession(['a']);
		const copy = JSON.parse(JSON.stringify(storage));

		moveHarloweSession(storage, 'c');
		moveHarloweSession(storageWithSession('[bad'), 'c');
		expect(storage).toEqual(copy);
	});
});

describe('resumeHarloweSessionInDebugMode', () => {
	const check =
		'(r=!Utils.options.debug&&State.hasSessionStorage&&sessionStorage.getItem("Saved Session"))&&!0===State.deserialise(e,r)?Engine.showPassage(State.passage):Engine.goToPassage(a)';

	it('removes the condition that debug mode is off from where Harlowe decides whether to resume a session', () =>
		expect(resumeHarloweSessionInDebugMode(`before;${check};after`)).toBe(
			'before;(r=State.hasSessionStorage&&sessionStorage.getItem("Saved Session"))&&!0===State.deserialise(e,r)?Engine.showPassage(State.passage):Engine.goToPassage(a);after'
		));

	it('handles code that has not been minified', () =>
		expect(
			resumeHarloweSessionInDebugMode(
				"const sessionData = !Utils.options.debug && State.hasSessionStorage && sessionStorage.getItem('Saved Session');"
			)
		).toBe(
			"const sessionData = State.hasSessionStorage && sessionStorage.getItem('Saved Session');"
		));

	it('leaves other uses of the debug option alone', () => {
		const source =
			'if(!Utils.options.debug)return;Utils.options.debug&&State.hasSessionStorage;sessionStorage.getItem("Saved Session")';

		expect(resumeHarloweSessionInDebugMode(source)).toBe(source);
	});

	it("leaves HTML that doesn't contain the code alone", () => {
		expect(resumeHarloweSessionInDebugMode('<html></html>')).toBe(
			'<html></html>'
		);
		expect(resumeHarloweSessionInDebugMode('')).toBe('');
	});

	it("isn't affected by replacement patterns in the source", () =>
		expect(resumeHarloweSessionInDebugMode(`$&$1${check}$'`)).toBe(
			`$&$1${check.replace('!Utils.options.debug&&', '')}$'`
		));

	it('changes the version of Harlowe that comes with the app', () => {
		// If this fails after Harlowe is updated, its code for resuming a session
		// has changed, and previews that show test tools will have stopped
		// keeping their place when the story is edited.

		const source = readFileSync(
			resolve(
				__dirname,
				'../../../public/story-formats/harlowe-3.3.9/format.js'
			),
			'utf8'
		);
		let formatSource = '';

		// eslint-disable-next-line no-new-func
		new Function('window', source)({
			storyFormat: (data: {source: string}) => (formatSource = data.source)
		});
		expect(formatSource).toContain(
			'!Utils.options.debug&&State.hasSessionStorage'
		);

		const result = resumeHarloweSessionInDebugMode(formatSource);

		expect(result).not.toContain(
			'!Utils.options.debug&&State.hasSessionStorage'
		);
		expect(result.length).toBe(
			formatSource.length - '!Utils.options.debug&&'.length
		);
	});
});

describe('canMoveSugarCubeOn', () => {
	it.each([
		['SugarCube', '2.31.0'],
		['SugarCube', '2.37.3'],
		['sugarcube', '2.100.0'],
		['SUGARCUBE', '2.31']
	])('is true for %s %s', (name, version) =>
		expect(canMoveSugarCubeOn(name, version)).toBe(true)
	);

	it.each([
		['SugarCube', '2.30.9'],
		['SugarCube', '2.4.0'],
		['SugarCube', '1.0.35'],
		['SugarCube', '3.0.0'],
		['SugarCube', ''],
		['SugarCube', 'mock-version'],
		['Harlowe', '2.37.3'],
		['SugarCube Plus', '2.37.3'],
		['', '2.37.3']
	])('is false for %s %s', (name, version) =>
		expect(canMoveSugarCubeOn(name, version)).toBe(false)
	);
});

describe('moveSugarCubeOn', () => {
	const html = addPreviewSupport('<html><head><title>x</title></head></html>');

	// What the story in the preview sees, with ways to play the part of
	// SugarCube starting up.

	function fakePage(sugarCube: any = fakeSugarCube('Start')) {
		const listeners: Record<string, (() => void)[]> = {};
		const jQueryListeners: Record<string, (() => void)[]> = {};
		const fakeDocument = {
			addEventListener: (name: string, listener: () => void) =>
				(listeners[name] = [...(listeners[name] ?? []), listener])
		};
		const fakeWindow: any = {SugarCube: sugarCube};
		const fire = (all: Record<string, (() => void)[]>, name: string) =>
			(all[name] ?? []).forEach(listener => listener());

		return {
			fakeDocument,
			fakeWindow,
			sugarCube,
			// The page finishes loading, by which time the story format has loaded
			// jQuery.
			load(withJQuery = true) {
				if (withJQuery) {
					fakeWindow.jQuery = (target: unknown) => {
						expect(target).toBe(fakeDocument);
						return {
							one: (name: string, listener: () => void) =>
								(jQueryListeners[name] = [
									...(jQueryListeners[name] ?? []),
									listener
								])
						};
					};
				}

				fire(listeners, 'DOMContentLoaded');
			},
			// The story announces that it's started, the way SugarCube 2.37 does:
			// with a DOM event, which jQuery listeners hear too.
			storyReady() {
				fire(listeners, ':storyready');
				fire(jQueryListeners, ':storyready');
			},
			// The same, the way older versions do: only jQuery listeners hear it.
			storyReadyInJQueryOnly() {
				fire(jQueryListeners, ':storyready');
			}
		};
	}

	function fakeSugarCube(passage: string, passages = ['Start', 'Shop']) {
		return {
			Engine: {play: jest.fn()},
			State: {passage},
			Story: {has: (name: string) => passages.includes(name)}
		};
	}

	// Runs the script that was added to HTML in a page.

	function run(source: string, page: ReturnType<typeof fakePage>) {
		const added = /<script data-twine-preview-start>(.*?)<\/script>/s.exec(
			source
		);

		// eslint-disable-next-line no-new-func
		new Function('window', 'document', added![1])(
			page.fakeWindow,
			page.fakeDocument
		);
	}

	it('adds a script ahead of the rest of the preview support, and changes nothing else', () => {
		const result = moveSugarCubeOn(html, 'Shop');
		const added = /<script data-twine-preview-start>.*?<\/script>/s.exec(
			result
		)!;

		expect(result.replace(added[0], '')).toBe(html);
		expect(added.index).toBe(html.indexOf('<script data-twine-preview>'));
	});

	it('adds valid JavaScript', () => {
		const added = /<script data-twine-preview-start>(.*?)<\/script>/s.exec(
			moveSugarCubeOn(html, 'Shop')
		)!;

		expect(() => new Function(added[1])).not.toThrow();
	});

	it("leaves HTML that hasn't been through addPreviewSupport() alone", () =>
		expect(moveSugarCubeOn('<html></html>', 'Shop')).toBe('<html></html>'));

	it("has the story go to the passage once it's started, if it resumed somewhere else", () => {
		const page = fakePage();

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		expect(page.sugarCube.Engine.play).not.toHaveBeenCalled();
		page.storyReady();
		expect(page.sugarCube.Engine.play.mock.calls).toEqual([['Shop']]);
	});

	it('does the same with versions of SugarCube that only announce starting through jQuery', () => {
		const page = fakePage();

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		page.storyReadyInJQueryOnly();
		expect(page.sugarCube.Engine.play.mock.calls).toEqual([['Shop']]);
	});

	it("does the same if jQuery isn't there to listen with", () => {
		const page = fakePage();

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load(false);
		page.storyReady();
		expect(page.sugarCube.Engine.play.mock.calls).toEqual([['Shop']]);
	});

	it('leaves the story alone if it started at the passage', () => {
		const page = fakePage(fakeSugarCube('Shop'));

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		page.storyReady();
		expect(page.sugarCube.Engine.play).not.toHaveBeenCalled();
	});

	it("leaves the story alone if it doesn't have the passage", () => {
		const page = fakePage();

		run(moveSugarCubeOn(html, 'Nonexistent'), page);
		page.load();
		page.storyReady();
		expect(page.sugarCube.Engine.play).not.toHaveBeenCalled();
	});

	it("only does it once, so the player isn't brought back later", () => {
		const page = fakePage();

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		page.storyReady();
		page.storyReady();
		expect(page.sugarCube.Engine.play).toHaveBeenCalledTimes(1);
	});

	it.each([
		['nothing where SugarCube should be', undefined],
		['an unexpected object', {State: {}}]
	])("doesn't throw if there is %s", (_, sugarCube) => {
		const page = fakePage(sugarCube);

		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		expect(() => page.storyReady()).not.toThrow();
	});

	it("doesn't throw if the story fails to go to the passage", () => {
		const page = fakePage();

		page.sugarCube.Engine.play.mockImplementation(() => {
			throw new Error('mock-error');
		});
		run(moveSugarCubeOn(html, 'Shop'), page);
		page.load();
		expect(() => page.storyReady()).not.toThrow();
	});

	it("can't be broken out of by a passage name", () => {
		const name = `</script><script>alert('x')</script>"'\\\u2028&`;
		const result = moveSugarCubeOn(html, name);
		const doc = new DOMParser().parseFromString(result, 'text/html');
		const page = fakePage(fakeSugarCube('Start', ['Start', name]));

		// Nothing was added but our one script.

		expect(doc.querySelectorAll('script').length).toBe(
			new DOMParser()
				.parseFromString(html, 'text/html')
				.querySelectorAll('script').length + 1
		);
		expect(doc.body.textContent).not.toContain('alert');

		// eslint-disable-next-line no-new-func
		new Function(
			'window',
			'document',
			doc.querySelector('script[data-twine-preview-start]')!.textContent!
		)(page.fakeWindow, page.fakeDocument);
		page.load();
		page.storyReady();
		expect(page.sugarCube.Engine.play.mock.calls).toEqual([[name]]);
	});
});
