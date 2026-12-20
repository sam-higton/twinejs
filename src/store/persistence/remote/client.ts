// Everything that knows how to talk to online storage lives in this module:
// the URLs, headers, and response formats, and how we detect that someone else
// has changed a file. The rest of the app only deals in keys (like
// `stories/My Story.twee`), text, and the errors exported here.
//
// The server is an S3 bucket behind CloudFront. Requests go to `/data/<key>`
// on the same origin as the app, and are authorized by a session cookie.

/**
 * The page where the user signs in.
 */
export const loginUrl = '/login.html';

const dataUrlPrefix = '/data/';
const logoutUrl = '/auth/logout';
const sessionUrl = '/auth/session';

/**
 * Thrown when a request is refused because the user isn't signed in (anymore).
 */
export class SignedOutError extends Error {
	constructor() {
		super('You are signed out.');
		this.name = 'SignedOutError';
	}
}

/**
 * Thrown when a file can't be saved because it isn't in the state we expected:
 * it's been changed, created, or deleted by someone else since we last saw it.
 */
export class ConflictError extends Error {
	constructor(public key: string) {
		super(`"${key}" has been changed somewhere else.`);
		this.name = 'ConflictError';
	}
}

/**
 * Thrown when a request fails for any other reason.
 */
export class RemoteStorageError extends Error {
	constructor(
		message: string,
		public status?: number
	) {
		super(message);
		this.name = 'RemoteStorageError';
	}
}

/**
 * Thrown when online storage can't be reached at all: there's no connection,
 * or it's too poor to get an answer.
 */
export class OfflineError extends RemoteStorageError {
	constructor(message: string) {
		super(message);
		this.name = 'OfflineError';
	}
}

let connected: boolean | undefined;
const connectionListeners = new Set<(connected: boolean) => void>();

/**
 * Could online storage be reached the last time we tried? This is undefined
 * until we've tried.
 */
export function isConnected() {
	return connected;
}

function setConnected(value: boolean) {
	if (connected === value) {
		return;
	}

	connected = value;
	connectionListeners.forEach(listener => listener(value));
}

/**
 * Records that the browser says it has no connection, without us having to
 * find out by failing at something.
 */
export function connectionLost() {
	setConnected(false);
}

/**
 * Calls a function whenever we find out that online storage can or can't be
 * reached, when that's a change. Returns a function that stops this.
 */
export function subscribeToConnection(listener: (connected: boolean) => void) {
	connectionListeners.add(listener);
	return () => {
		connectionListeners.delete(listener);
	};
}

/**
 * Forgets what we know about the connection. This is for tests.
 */
export function resetConnection() {
	connected = undefined;
	connectionListeners.clear();
}

export interface RequestOptions {
	/**
	 * Give up, as though there were no connection, if there's no answer after
	 * this many milliseconds.
	 */
	timeout?: number;
}

export interface RemoteObjectInfo {
	/**
	 * An opaque identifier of this version of the object's contents.
	 */
	etag?: string;
	key: string;
	lastModified?: Date;
	size?: number;
}

export interface RemoteObject {
	body: string;
	/**
	 * An opaque identifier of this version of the object's contents.
	 */
	etag?: string;
	lastModified?: Date;
}

export interface PutObjectOptions {
	contentType?: string;
	/**
	 * Only save if the object currently has this ETag, e.g. nobody else has
	 * changed it since we last saw it.
	 */
	ifMatch?: string;
	/**
	 * If `'*'`, only save if the object doesn't exist yet.
	 */
	ifNoneMatch?: '*';
}

export interface PutObjectResult {
	etag?: string;
}

/**
 * Percent-encodes one segment of a URL path. This is stricter than
 * `encodeURIComponent()` so that there's no ambiguity about how the request
 * is signed on its way to storage.
 */
function encodeSegment(value: string) {
	return encodeURIComponent(value).replace(
		/[!'()*]/g,
		char => '%' + char.charCodeAt(0).toString(16).toUpperCase()
	);
}

/**
 * Returns the URL of an object.
 */
export function objectUrl(key: string) {
	return dataUrlPrefix + key.split('/').map(encodeSegment).join('/');
}

/**
 * Keys that start with these are public: anyone can read them, at the URL
 * `publicUrl()` returns, without being signed in. They can only be changed by
 * someone who is, the same way as any other object.
 */
export const publicPrefixes = ['published/', 'resources/'];

/**
 * Returns the full URL that anyone can read a public object at. Throws an
 * error if the key isn't a public one.
 */
export function publicUrl(key: string) {
	if (!publicPrefixes.some(prefix => key.startsWith(prefix))) {
		throw new Error(`"${key}" isn't public.`);
	}

	return (
		window.location.origin + '/' + key.split('/').map(encodeSegment).join('/')
	);
}

const storyKeyPrefix = 'stories/';
const storyKeySuffix = '.twee';

/**
 * Returns the key that a story with a particular name is stored under. A story
 * name can contain slashes, but we don't want those to act like folders in a
 * key, so they're escaped.
 */
export function storyKey(storyName: string) {
	return (
		storyKeyPrefix +
		storyName.replace(/%/g, '%25').replace(/\//g, '%2F') +
		storyKeySuffix
	);
}

/**
 * Returns the story name that a key belongs to. If the key isn't one for a
 * story, this returns undefined.
 */
export function storyNameFromKey(key: string) {
	if (!key.startsWith(storyKeyPrefix) || !key.endsWith(storyKeySuffix)) {
		return;
	}

	const name = key.substring(
		storyKeyPrefix.length,
		key.length - storyKeySuffix.length
	);

	if (name.includes('/')) {
		return;
	}

	return name.replace(/%2F/gi, '/').replace(/%25/g, '%');
}

/**
 * The key prefix that all stories are stored under.
 */
export const storiesPrefix = storyKeyPrefix;

async function sha256Hex(bytes: Uint8Array) {
	const digest = await crypto.subtle.digest('SHA-256', bytes);

	return Array.from(new Uint8Array(digest))
		.map(byte => byte.toString(16).padStart(2, '0'))
		.join('');
}

async function request(
	url: string,
	init: RequestInit = {},
	{timeout}: RequestOptions = {}
) {
	let response: Response;
	const controller =
		timeout !== undefined && typeof AbortController !== 'undefined'
			? new AbortController()
			: undefined;
	const timer = controller
		? window.setTimeout(() => controller.abort(), timeout)
		: undefined;

	try {
		response = await fetch(url, {
			cache: 'no-store',
			credentials: 'same-origin',
			...init,
			...(controller ? {signal: controller.signal} : {})
		});
	} catch (error) {
		setConnected(false);
		throw new OfflineError(
			`Couldn't reach online storage (${(error as Error).message}).`
		);
	} finally {
		window.clearTimeout(timer);
	}

	// Any answer at all, even a refusal, means we're connected.

	setConnected(true);

	if (response.status === 401) {
		throw new SignedOutError();
	}

	return response;
}

function failure(response: Response, action: string) {
	return new RemoteStorageError(
		`Online storage couldn't ${action} (status ${response.status}).`,
		response.status
	);
}

function parseDate(value: string | null | undefined) {
	if (!value) {
		return;
	}

	const result = new Date(value);

	return isNaN(result.getTime()) ? undefined : result;
}

/**
 * Lists all objects whose key starts with a prefix.
 */
export async function listObjects(
	prefix: string,
	options?: RequestOptions
): Promise<RemoteObjectInfo[]> {
	const result: RemoteObjectInfo[] = [];
	let continuationToken: string | undefined;

	do {
		const params = new URLSearchParams({
			'list-type': '2',
			'encoding-type': 'url',
			prefix
		});

		if (continuationToken) {
			params.set('continuation-token', continuationToken);
		}

		const response = await request(`${dataUrlPrefix}?${params}`, {}, options);

		if (!response.ok) {
			throw failure(response, 'list files');
		}

		const doc = new DOMParser().parseFromString(
			await response.text(),
			'application/xml'
		);

		if (
			doc.getElementsByTagName('parsererror').length > 0 ||
			doc.getElementsByTagName('ListBucketResult').length === 0
		) {
			throw new RemoteStorageError(
				"Online storage sent a file list that couldn't be understood."
			);
		}

		const textOf = (parent: Element | Document, tagName: string) =>
			parent.getElementsByTagName(tagName)[0]?.textContent ?? undefined;

		for (const contents of Array.from(doc.getElementsByTagName('Contents'))) {
			const encodedKey = textOf(contents, 'Key');

			if (encodedKey === undefined) {
				continue;
			}

			let key: string;

			try {
				// We asked for keys to be URL-encoded, because XML can't represent
				// every character a key might contain. A plus sign stands for a
				// space; a real plus sign is always percent-encoded.

				key = decodeURIComponent(encodedKey.replace(/\+/g, ' '));
			} catch (error) {
				console.warn(`Couldn't decode key "${encodedKey}", skipping`);
				continue;
			}

			const size = parseInt(textOf(contents, 'Size') ?? '');

			result.push({
				key,
				etag: textOf(contents, 'ETag'),
				lastModified: parseDate(textOf(contents, 'LastModified')),
				size: isNaN(size) ? undefined : size
			});
		}

		continuationToken =
			textOf(doc, 'IsTruncated') === 'true'
				? textOf(doc, 'NextContinuationToken')
				: undefined;
	} while (continuationToken);

	return result;
}

/**
 * Retrieves an object. If it doesn't exist, this resolves to undefined.
 */
export async function getObject(
	key: string,
	options?: RequestOptions
): Promise<RemoteObject | undefined> {
	const response = await request(objectUrl(key), {}, options);

	// Only a 404 means the object doesn't exist. Anything else, like a 403, is a
	// problem with storage itself, and treating it as a missing object could
	// lead to what's really there being overwritten.

	if (response.status === 404) {
		return;
	}

	if (!response.ok) {
		throw failure(response, `load "${key}"`);
	}

	return {
		body: await response.text(),
		etag: response.headers.get('ETag') ?? undefined,
		lastModified: parseDate(response.headers.get('Last-Modified'))
	};
}

/**
 * Saves an object. If either of the conditions in options isn't met, this
 * rejects with a ConflictError and nothing is changed.
 */
export async function putObject(
	key: string,
	body: string | Uint8Array,
	options: PutObjectOptions = {}
): Promise<PutObjectResult> {
	const bytes =
		typeof body === 'string' ? new TextEncoder().encode(body) : body;
	const headers: Record<string, string> = {
		'Content-Type': options.contentType ?? 'application/octet-stream',

		// Storage requires a hash of exactly what we're sending.

		'x-amz-content-sha256': await sha256Hex(bytes)
	};

	if (options.ifMatch) {
		headers['If-Match'] = options.ifMatch;
	} else if (options.ifNoneMatch) {
		headers['If-None-Match'] = options.ifNoneMatch;
	}

	const response = await request(objectUrl(key), {
		headers,
		body: bytes,
		method: 'PUT'
	});

	if (
		response.status === 412 ||
		response.status === 409 ||
		// We expected a particular version of the object, but it's gone.
		(response.status === 404 && options.ifMatch)
	) {
		throw new ConflictError(key);
	}

	if (!response.ok) {
		throw failure(response, `save "${key}"`);
	}

	return {etag: response.headers.get('ETag') ?? undefined};
}

/**
 * Deletes an object. Deleting an object that doesn't exist isn't an error.
 */
export async function deleteObject(key: string) {
	const response = await request(objectUrl(key), {method: 'DELETE'});

	if (!response.ok && response.status !== 404) {
		throw failure(response, `delete "${key}"`);
	}
}

/**
 * Ends the user's session. This doesn't navigate anywhere.
 */
export async function endSession() {
	let response: Response;

	try {
		response = await request(logoutUrl);
	} catch (error) {
		if (error instanceof SignedOutError) {
			// That's what we wanted anyway.

			return;
		}

		throw error;
	}

	if (!response.ok) {
		throw failure(response, 'sign out');
	}
}

/**
 * Finds out whether online storage can be reached right now, and resolves to
 * the answer. Anything waiting on `subscribeToConnection()` hears about it too.
 */
export async function checkConnection() {
	try {
		await request(sessionUrl, {}, {timeout: 10000});
	} catch (error) {
		// Being told we're signed out is still an answer.

		return error instanceof SignedOutError;
	}

	return true;
}
