import {Story} from '../store/stories';

/**
 * Source code of a script that's added to stories shown in a live preview.
 *
 * A preview runs in a sandboxed frame that isn't allowed to share the editor's
 * origin, so that a story's code can't reach into the editor or the user's
 * library. A side effect is that the browser denies the story access to
 * `localStorage` and `sessionStorage`, and some story formats won't start
 * without them. This provides in-memory stand-ins in that case. They start
 * empty every time the preview loads.
 *
 * This is ES5 because it runs as-is, without any build step.
 */
export const previewStorageShim = `(function () {
	function createStorage() {
		var data = Object.create(null);
		var storage = {
			clear: function () {
				data = Object.create(null);
			},
			getItem: function (key) {
				key = String(key);
				return key in data ? data[key] : null;
			},
			key: function (index) {
				var keys = Object.keys(data);

				return index >= 0 && index < keys.length ? keys[index] : null;
			},
			removeItem: function (key) {
				delete data[String(key)];
			},
			setItem: function (key, value) {
				data[String(key)] = String(value);
			}
		};

		Object.defineProperty(storage, 'length', {
			get: function () {
				return Object.keys(data).length;
			}
		});
		return storage;
	}

	['localStorage', 'sessionStorage'].forEach(function (name) {
		try {
			// If this works, storage is available and we should leave it alone.

			window[name].getItem('twine-preview');
			return;
		} catch (error) {
			// Fall through to replacing it.
		}

		try {
			Object.defineProperty(window, name, {
				configurable: true,
				value: createStorage()
			});
		} catch (error) {
			// Nothing more we can do.
		}
	});
})();`;

/**
 * Adds code to published story HTML that it needs in order to run in a live
 * preview. The code is placed so that it runs before anything else in the
 * story does.
 */
export function addPreviewSupport(html: string) {
	const script = `<script data-twine-preview>${previewStorageShim}</script>`;

	// Try to put the script at the very start of <head>, or failing that, right
	// after the <html> tag. If the document has neither, then it has no
	// structure for us to disturb by putting it first--except a doctype, which
	// needs to stay first to keep the document out of quirks mode.

	for (const tag of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i, /<!doctype[^>]*>/i]) {
		const match = tag.exec(html);

		if (match) {
			const insertAt = match.index + match[0].length;

			return html.slice(0, insertAt) + script + html.slice(insertAt);
		}
	}

	return script + html;
}

/**
 * Returns a copy of a story with everything that only matters to the editor
 * (like where passages are on the story map) set to fixed values. Publishing
 * the result gives output that only changes when the story would actually play
 * differently, which lets a preview avoid reloading unnecessarily.
 */
export function storyForPreview(story: Story): Story {
	return {
		...story,
		passages: story.passages.map(passage => ({
			...passage,
			height: 100,
			highlighted: false,
			left: 0,
			selected: false,
			top: 0,
			width: 100
		})),
		zoom: 1
	};
}
