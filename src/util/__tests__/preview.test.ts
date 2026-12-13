import {fakeStory} from '../../test-util';
import {
	addPreviewSupport,
	previewStorageShim,
	storyForPreview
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
