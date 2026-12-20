import {Story} from '../store/stories';

/**
 * Contents of the stand-ins for `localStorage` and `sessionStorage` that a
 * story in a live preview uses. See `previewStorageShim`.
 */
export interface PreviewStorage {
	localStorage: Record<string, string>;
	sessionStorage: Record<string, string>;
}

/**
 * The `type` property of messages that a story in a live preview posts to the
 * window that contains it when the contents of its storage change.
 */
export const previewStorageMessageType = 'twine-preview-storage';

// What the storage shim puts at the start of the preview's window name. See
// the explanation in the shim.

const previewStorageNamePrefix = 'twine-preview-storage:';

// Messages about storage larger than this are ignored. It's the same order of
// magnitude as what browsers allow in real storage.

const maxPreviewStorageLength = 10 * 1024 * 1024;

/**
 * Source code of a script that's added to stories shown in a live preview.
 *
 * A preview runs in a sandboxed frame that isn't allowed to share the editor's
 * origin, so that a story's code can't reach into the editor or the user's
 * library. A side effect is that the browser denies the story access to
 * `localStorage` and `sessionStorage`, and some story formats won't start
 * without them. This provides in-memory stand-ins in that case.
 *
 * Story formats use storage to pick up where the player left off when a page
 * is reloaded, and a preview reloads every time the story is edited. So that
 * this keeps working:
 *
 * - The stand-ins start with the contents of `window.twinePreviewStorage`,
 *   if it's been set. See `withPreviewStorage()`.
 * - Whenever their contents change, they post a message to the window
 *   containing the preview, so that it can hand the contents to the preview
 *   that replaces this one. See `parsePreviewStorageMessage()`.
 * - They also keep a copy in the window's name, which is the only thing here
 *   that survives the story reloading itself, e.g. to restart. After that
 *   kind of reload, the copy is used in preference to
 *   `window.twinePreviewStorage`, which is out of date by then.
 *
 * This is ES5 because it runs as-is, without any build step.
 */
export const previewStorageShim = `(function () {
	var namePrefix = '${previewStorageNamePrefix}';
	var contents = {};
	var initial = {};

	try {
		if (
			typeof window.name === 'string' &&
			window.name.indexOf(namePrefix) === 0
		) {
			initial = JSON.parse(window.name.slice(namePrefix.length));
		} else {
			initial = window.twinePreviewStorage;
		}
	} catch (error) {
		// Fall through to starting empty.
	}

	if (!initial || typeof initial !== 'object') {
		initial = {};
	}

	function report() {
		var json;

		try {
			json = JSON.stringify(contents);
		} catch (error) {
			return;
		}

		try {
			window.name = namePrefix + json;
		} catch (error) {
			// The story won't keep its place if it reloads itself.
		}

		try {
			if (window.parent && window.parent !== window) {
				window.parent.postMessage(
					{type: '${previewStorageMessageType}', storage: json},
					'*'
				);
			}
		} catch (error) {
			// The story won't keep its place when it's next edited.
		}
	}

	function createStorage(name) {
		var data = Object.create(null);
		var initialData = initial[name];
		var storage = {
			clear: function () {
				Object.keys(data).forEach(function (key) {
					delete data[key];
				});
				report();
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
				report();
			},
			setItem: function (key, value) {
				data[String(key)] = String(value);
				report();
			}
		};

		if (
			initialData &&
			typeof initialData === 'object' &&
			!Array.isArray(initialData)
		) {
			Object.keys(initialData).forEach(function (key) {
				if (typeof initialData[key] === 'string') {
					data[key] = initialData[key];
				}
			});
		}

		Object.defineProperty(storage, 'length', {
			get: function () {
				return Object.keys(data).length;
			}
		});
		contents[name] = data;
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
				value: createStorage(name)
			});
		} catch (error) {
			// Nothing more we can do.
			delete contents[name];
		}
	});
})();`;

/**
 * Returns storage with nothing in it.
 */
export function emptyPreviewStorage(): PreviewStorage {
	return {localStorage: {}, sessionStorage: {}};
}

function isStringRecord(value: unknown): value is Record<string, string> {
	return (
		typeof value === 'object' &&
		value !== null &&
		!Array.isArray(value) &&
		Object.values(value).every(item => typeof item === 'string')
	);
}

/**
 * Reads a message posted by the storage shim in a live preview. Returns the
 * contents of the preview's storage, or undefined if the message isn't one of
 * these or isn't usable. Bear in mind that the message came from the story,
 * which could have sent anything.
 */
export function parsePreviewStorageMessage(
	message: unknown
): PreviewStorage | undefined {
	if (
		typeof message !== 'object' ||
		message === null ||
		(message as any).type !== previewStorageMessageType
	) {
		return;
	}

	const json: unknown = (message as any).storage;

	if (typeof json !== 'string' || json.length > maxPreviewStorageLength) {
		return;
	}

	let parsed: unknown;

	try {
		parsed = JSON.parse(json);
	} catch {
		return;
	}

	if (typeof parsed !== 'object' || parsed === null) {
		return;
	}

	const result = emptyPreviewStorage();

	for (const name of ['localStorage', 'sessionStorage'] as const) {
		const value: unknown = (parsed as any)[name];

		if (value === undefined) {
			continue;
		}

		if (!isStringRecord(value)) {
			return;
		}

		result[name] = {...value};
	}

	return result;
}

/**
 * Returns a value as JSON that's safe to put inside a <script> tag: nothing in
 * it can end the tag or the script early.
 */
function jsonForScript(value: unknown) {
	return JSON.stringify(value).replace(
		/[<>&\u2028\u2029]/g,
		character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`
	);
}

/**
 * Gives a story that's been through `addPreviewSupport()` the storage contents
 * it should start with. HTML that hasn't is returned as-is, as is all HTML if
 * the storage is empty.
 */
export function withPreviewStorage(html: string, storage: PreviewStorage) {
	if (
		Object.keys(storage.localStorage).length === 0 &&
		Object.keys(storage.sessionStorage).length === 0
	) {
		return html;
	}

	const marker = '<script data-twine-preview>';
	const insertAt = html.indexOf(marker);

	if (insertAt === -1) {
		return html;
	}

	return (
		html.slice(0, insertAt) +
		`<script data-twine-preview-storage>window.twinePreviewStorage=${jsonForScript(storage)};</script>` +
		html.slice(insertAt)
	);
}

// Where Harlowe keeps the turns the player has taken, so it can pick up from
// there if the page is reloaded.

const harloweSessionKey = 'Saved Session';

/**
 * Changes the session that Harlowe has saved in storage, if there is one, so
 * that the story resumes at a particular passage with its variables as they
 * were. This is for when a preview needs to show a passage other than the one
 * the player had reached.
 *
 * This depends on how Harlowe 3.3 saves a session: as a JSON-encoded array of
 * turns, each of which is either the name of a passage or an object with a
 * `passage` property. Moving on is a matter of adding a turn. Bear in mind
 * that Harlowe saves at the start of each turn, so what the passage the player
 * was looking at did to variables isn't carried over.
 *
 * If the session isn't in that form, it's removed, so that the story starts
 * where it's been told to instead of resuming in the wrong place.
 */
export function moveHarloweSession(
	storage: PreviewStorage,
	passageName: string
): PreviewStorage {
	const saved = storage.sessionStorage[harloweSessionKey];

	if (saved === undefined) {
		return storage;
	}

	let turns: unknown;

	try {
		turns = JSON.parse(saved);
	} catch {
		// Handled below.
	}

	const passageOfTurn = (turn: unknown) =>
		typeof turn === 'string'
			? turn
			: typeof turn === 'object' && turn !== null
				? (turn as any).passage
				: undefined;

	if (
		!Array.isArray(turns) ||
		turns.length === 0 ||
		turns.some(turn => typeof passageOfTurn(turn) !== 'string')
	) {
		const sessionStorage = {...storage.sessionStorage};

		delete sessionStorage[harloweSessionKey];
		return {...storage, sessionStorage};
	}

	if (passageOfTurn(turns[turns.length - 1]) === passageName) {
		return storage;
	}

	return {
		...storage,
		sessionStorage: {
			...storage.sessionStorage,
			[harloweSessionKey]: JSON.stringify([...turns, passageName])
		}
	};
}

/**
 * Harlowe doesn't resume a saved session when its debug mode is on, which is
 * what showing test tools in a preview turns on. This changes Harlowe's code
 * in a published story so that it does. Versions of Harlowe whose code doesn't
 * look as expected are left alone, and start over every time they load when
 * in debug mode.
 */
export function resumeHarloweSessionInDebugMode(html: string) {
	return html.replace(
		/!\s*Utils\.options\.debug\s*&&\s*(State\.hasSessionStorage\s*&&\s*sessionStorage\.getItem\(\s*["']Saved Session["']\s*\))/,
		(_, rest: string) => rest
	);
}

/**
 * Can a story in this format and version be moved on to a passage with
 * `moveSugarCubeOn()`? That needs SugarCube 2.31 or later, which is when it
 * began announcing that a story has finished starting.
 */
export function canMoveSugarCubeOn(formatName: string, formatVersion: string) {
	const version = /^(\d+)\.(\d+)(\.|$)/.exec(formatVersion);

	if (!/^sugarcube$/i.test(formatName) || !version) {
		return false;
	}

	const [major, minor] = [parseInt(version[1]), parseInt(version[2])];

	return major === 2 && minor >= 31;
}

/**
 * Changes a published SugarCube story that's been through
 * `addPreviewSupport()` so that it ends up at a particular passage with its
 * variables as they were. This is for when a preview needs to show a passage
 * other than the one the player had reached.
 *
 * A SugarCube story that's resuming a session ignores where it's been told to
 * start. Rather than change what it has in storage, whose form is SugarCube's
 * own business, this adds a script that waits for the story to finish
 * starting, then has it go to the passage the way a link would. Nothing
 * happens if the story is already there, which is the case when it isn't
 * resuming.
 *
 * Bear in mind that SugarCube runs the passage it's resuming at before it's
 * moved on, so what that passage does to variables happens again.
 *
 * This is ES5 because it runs as-is, without any build step.
 */
export function moveSugarCubeOn(html: string, passageName: string) {
	const marker = '<script data-twine-preview>';
	const insertAt = html.indexOf(marker);

	if (insertAt === -1) {
		return html;
	}

	const script = `(function () {
	var name = ${jsonForScript(passageName)};
	var done = false;

	function moveOn() {
		if (done) {
			return;
		}

		done = true;

		try {
			var story = window.SugarCube;

			if (story.State.passage !== name && story.Story.has(name)) {
				story.Engine.play(name);
			}
		} catch (error) {
			// The story stays where it resumed.
		}
	}

	// Newer versions announce that the story has started with a DOM event, and
	// older ones with a jQuery one. jQuery isn't loaded yet.

	document.addEventListener(':storyready', moveOn);
	document.addEventListener('DOMContentLoaded', function () {
		try {
			window.jQuery(document).one(':storyready', moveOn);
		} catch (error) {
			// We have to rely on the DOM event.
		}
	});
})();`;

	return (
		html.slice(0, insertAt) +
		`<script data-twine-preview-start>${script}</script>` +
		html.slice(insertAt)
	);
}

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

	for (const tag of [
		/<head(\s[^>]*)?>/i,
		/<html(\s[^>]*)?>/i,
		/<!doctype[^>]*>/i
	]) {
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
