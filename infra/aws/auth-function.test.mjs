// Tests for the sign-in function, the login page's key derivation and the
// credentials script. Run with:
//
//   node --test infra/aws/auth-function.test.mjs

import assert from 'node:assert/strict';
import nodeCrypto, {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {
	createConfig,
	deriveKey,
	KEY_ITERATIONS,
	KEY_SALT_PREFIX
} from './set-credentials.mjs';

const read = name =>
	readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');

const cookieName = '__Host-twine-session';

// One slow derivation, shared by every test.

const user = 'Ada L.';
const password = 'correct horse battery staple';
const config = createConfig(user, password);
const key = deriveKey(user, password);

/**
 * Loads the function the way CloudFront would, with a stand-in for the
 * key-value store. `stored` is what the store holds; null means nothing's been
 * set.
 */
function loadHandler(stored = config) {
	const source = read('auth-function.js')
		.replace("import cf from 'cloudfront';", '')
		.replace("import crypto from 'crypto';", '');
	const cf = {
		kvs: () => ({
			async get(name, options) {
				assert.equal(name, 'config');
				assert.deepEqual(options, {format: 'json'});

				if (stored === null) {
					throw new Error('KeyNotFound');
				}

				return stored;
			}
		})
	};

	assert.ok(!/^import /m.test(source), 'unexpected import in the function');
	return new Function('cf', 'crypto', `${source}\nreturn handler;`)(
		cf,
		nodeCrypto
	);
}

function request(uri, {cookies = {}, headers = {}, method = 'GET', querystring = {}} = {}) {
	return {
		request: {
			method,
			uri,
			cookies: Object.fromEntries(
				Object.entries(cookies).map(([name, value]) => [name, {value}])
			),
			headers: Object.fromEntries(
				Object.entries(headers).map(([name, value]) => [name, {value}])
			),
			querystring: Object.fromEntries(
				Object.entries(querystring).map(([name, value]) => [name, {value}])
			)
		}
	};
}

async function signIn(handler = loadHandler()) {
	const response = await handler(
		request('/auth/login', {
			headers: {'x-twine-user': encodeURIComponent(user), 'x-twine-key': key}
		})
	);

	return response;
}

async function sessionCookie(handler) {
	return {[cookieName]: (await signIn(handler)).cookies[cookieName].value};
}

async function withTime(milliseconds, run) {
	const realNow = Date.now;

	Date.now = () => milliseconds;

	try {
		return await run();
	} finally {
		Date.now = realNow;
	}
}

test('the login page is public', async () => {
	const event = request('/login.html');

	assert.equal(await loadHandler()(event), event.request);
	assert.equal(await loadHandler(null)(event), event.request);
});

test('pages redirect to the login page when signed out', async () => {
	for (const uri of ['/', '/index.html', '/assets/index-abc.js']) {
		const response = await loadHandler()(request(uri));

		assert.equal(response.statusCode, 302);
		assert.equal(response.headers.location.value, '/login.html');
		assert.equal(response.headers['cache-control'].value, 'no-store');
	}
});

test('data and auth requests are refused when signed out', async () => {
	for (const uri of ['/data/', '/data/stories/A.twee', '/auth/session']) {
		assert.equal((await loadHandler()(request(uri))).statusCode, 401);
	}

	assert.equal(
		(await loadHandler()(request('/data/stories/A.twee', {method: 'PUT'})))
			.statusCode,
		401
	);
});

test('nobody gets in before credentials are set', async () => {
	const handler = loadHandler(null);

	assert.equal((await handler(request('/'))).statusCode, 302);
	assert.equal((await handler(request('/data/'))).statusCode, 401);
	assert.equal((await signIn(handler)).statusCode, 401);
	assert.equal(
		(
			await handler(
				request('/', {cookies: await sessionCookie(loadHandler())})
			)
		).statusCode,
		302
	);
});

test('signing in with the right credentials sets a session cookie', async () => {
	const response = await signIn();
	const cookie = response.cookies[cookieName];

	assert.equal(response.statusCode, 204);
	assert.match(cookie.value, /^\d+\.[A-Za-z0-9_-]+$/);
	assert.match(cookie.attributes, /Path=\//);
	assert.match(cookie.attributes, /Secure/);
	assert.match(cookie.attributes, /HttpOnly/);
	assert.match(cookie.attributes, /SameSite=Lax/);
	assert.match(cookie.attributes, /Max-Age=2592000/);
	assert.equal(response.headers['cache-control'].value, 'no-store');
});

test('signing in with the wrong credentials is refused', async () => {
	const handler = loadHandler();
	const attempts = [
		{'x-twine-user': encodeURIComponent(user), 'x-twine-key': key.replace(/.$/, key.endsWith('0') ? '1' : '0')},
		{'x-twine-user': 'someone-else', 'x-twine-key': key},
		{'x-twine-user': encodeURIComponent(user), 'x-twine-key': deriveKey(user, 'wrong password!')},
		{'x-twine-user': encodeURIComponent(user)},
		{'x-twine-key': key},
		{}
	];

	for (const headers of attempts) {
		const response = await handler(request('/auth/login', {headers}));

		assert.equal(response.statusCode, 401);
		assert.equal(response.cookies, undefined);
		assert.equal(response.headers['www-authenticate'], undefined);
	}
});

test('the stored hash is not the key the browser sends', async () => {
	// Otherwise a leaked store would be enough to sign in.

	const response = await loadHandler()(
		request('/auth/login', {
			headers: {
				'x-twine-user': encodeURIComponent(user),
				'x-twine-key': config.hash
			}
		})
	);

	assert.equal(response.statusCode, 401);
});

test('a session cookie lets requests through', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);

	for (const uri of ['/index.html', '/assets/index-abc.js', '/story-formats/']) {
		const event = request(uri, {cookies});

		assert.equal(await handler(event), event.request);
		assert.equal(event.request.uri, uri);
	}

	assert.equal(
		(await handler(request('/auth/session', {cookies}))).statusCode,
		204
	);
	assert.equal(
		(await handler(request('/auth/other', {cookies}))).statusCode,
		404
	);
});

test('the root serves the app, since the distribution has no default page', async () => {
	const handler = loadHandler();
	const event = request('/', {cookies: await sessionCookie(handler)});

	assert.equal(await handler(event), event.request);
	assert.equal(event.request.uri, '/index.html');

	// Listing the data bucket must still reach the bucket's root.

	const list = request('/data/', {
		cookies: await sessionCookie(handler),
		querystring: {'list-type': '2'}
	});

	await handler(list);
	assert.equal(list.request.uri, '/');
});

test('a session cookie stops working after 30 days', async () => {
	const handler = loadHandler();
	const now = Date.now();
	const cookies = await withTime(now, () => sessionCookie(handler));
	const day = 24 * 60 * 60 * 1000;

	assert.equal(
		(await withTime(now + 29 * day, () => handler(request('/', {cookies}))))
			.statusCode,
		undefined
	);
	assert.equal(
		(await withTime(now + 30 * day + 1000, () => handler(request('/', {cookies}))))
			.statusCode,
		302
	);
});

test('forged and damaged session cookies are refused', async () => {
	const handler = loadHandler();
	const good = (await sessionCookie(handler))[cookieName];
	const [expires, signature] = good.split('.');
	const later = String(Number(expires) + 1000);
	const bad = [
		'',
		'.',
		expires,
		`${expires}.`,
		`.${signature}`,
		`${later}.${signature}`,
		`${expires}.${signature.slice(0, -1)}`,
		`${expires}.${signature}x`,
		`${expires}x.${signature}`,
		'not-a-cookie'
	];

	for (const value of bad) {
		assert.equal(
			(await handler(request('/', {cookies: {[cookieName]: value}}))).statusCode,
			302,
			`accepted ${JSON.stringify(value)}`
		);
	}
});

test('changing the credentials signs everyone out', async () => {
	const cookies = await sessionCookie(loadHandler());
	const changed = loadHandler(createConfig(user, password));

	assert.equal((await changed(request('/', {cookies}))).statusCode, 302);
});

test('signing out clears the cookie, signed in or not', async () => {
	for (const handler of [loadHandler(), loadHandler(null)]) {
		const response = await handler(request('/auth/logout'));

		assert.equal(response.statusCode, 204);
		assert.equal(response.cookies[cookieName].value, '');
		assert.match(response.cookies[cookieName].attributes, /Max-Age=0/);
	}
});

test('object requests map onto the data bucket', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);

	for (const method of ['GET', 'HEAD', 'PUT', 'DELETE']) {
		const event = request('/data/stories/My%20Story.twee', {
			cookies,
			method,
			querystring: {versionId: 'abc', acl: ''}
		});

		assert.equal(await handler(event), event.request);
		assert.equal(event.request.uri, '/stories/My%20Story.twee');
		assert.deepEqual(event.request.querystring, {});
	}

	for (const method of ['POST', 'PATCH', 'OPTIONS']) {
		assert.equal(
			(
				await handler(
					request('/data/stories/A.twee', {cookies, method})
				)
			).statusCode,
			405
		);
	}
});

test('listing maps onto the bucket and only passes list parameters', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);
	const event = request('/data/', {
		cookies,
		querystring: {
			'list-type': '2',
			prefix: 'stories/',
			'encoding-type': 'url',
			'continuation-token': 'abc',
			versions: '',
			acl: ''
		}
	});

	assert.equal(await handler(event), event.request);
	assert.equal(event.request.uri, '/');
	assert.deepEqual(event.request.querystring, {
		'list-type': {value: '2'},
		prefix: {value: 'stories/'},
		'continuation-token': {value: 'abc'},
		'encoding-type': {value: 'url'}
	});
});

test('the bucket itself can only be listed', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);
	const refused = [
		request('/data/', {cookies}),
		request('/data/', {cookies, querystring: {'list-type': '1'}}),
		request('/data/', {cookies, querystring: {versions: ''}}),
		request('/data/', {cookies, method: 'PUT', querystring: {'list-type': '2'}}),
		request('/data/', {cookies, method: 'DELETE', querystring: {'list-type': '2'}}),
		request('/data/', {cookies, method: 'POST', querystring: {delete: ''}})
	];

	for (const event of refused) {
		assert.equal((await handler(event)).statusCode, 400);
	}
});

test('published stories and resources can be read without signing in', async () => {
	const handler = loadHandler();

	for (const method of ['GET', 'HEAD']) {
		for (const uri of [
			'/published/my-story/index.html',
			'/resources/ABC-123/map.png',
			'/resources/ABC-123/My%20Script.js'
		]) {
			const event = request(uri, {method});

			assert.equal(await handler(event), event.request);
			assert.equal(event.request.uri, uri);
		}
	}
});

test('public files can be read before credentials are set, and with a bad session', async () => {
	for (const handler of [loadHandler(null), loadHandler()]) {
		const event = request('/resources/ABC-123/map.png', {
			cookies: {[cookieName]: '99999999999.forged'}
		});

		assert.equal(await handler(event), event.request);
	}
});

test("a published story's address is its name, with or without a slash", async () => {
	const handler = loadHandler();

	for (const uri of [
		'/published/my-story',
		'/published/my-story/',
		'/published/my-story/index.html'
	]) {
		const event = request(uri);

		assert.equal(await handler(event), event.request);
		assert.equal(event.request.uri, '/published/my-story/index.html');
	}

	const encoded = request('/published/caf%C3%A9');

	await handler(encoded);
	assert.equal(encoded.request.uri, '/published/caf%C3%A9/index.html');

	// Other files in a published story's folder are left alone.

	const other = request('/published/my-story/other.html');

	await handler(other);
	assert.equal(other.request.uri, '/published/my-story/other.html');

	assert.equal((await handler(request('/published/'))).statusCode, 404);
});

test('public files can only be read, and only as they are now', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);

	for (const uri of ['/published/my-story', '/resources/ABC-123/map.png']) {
		for (const method of ['PUT', 'DELETE', 'POST', 'PATCH', 'OPTIONS']) {
			// Signed in or not: changes go through /data/.

			assert.equal((await handler(request(uri, {method}))).statusCode, 405);
			assert.equal(
				(await handler(request(uri, {cookies, method}))).statusCode,
				405
			);
		}

		const event = request(uri, {
			querystring: {versionId: 'abc', acl: '', 'list-type': '2', prefix: 'stories/'}
		});

		await handler(event);
		assert.deepEqual(event.request.querystring, {});
	}
});

test('nothing else in the data bucket is public', async () => {
	const handler = loadHandler();

	// Paths that only look like the public ones are treated like any other
	// page: they need a session, and go to the app's bucket, not the data one.

	for (const uri of [
		'/published',
		'/resources',
		'/publishedx/story',
		'/resourcesx/a.png',
		'/stories/A.twee',
		'/prefs.json',
		'/publish-records/ABC-123.json'
	]) {
		const response = await handler(request(uri));

		assert.equal(response.statusCode, 302, uri);
		assert.equal(response.headers.location.value, '/login.html');
	}

	for (const uri of [
		'/data/published/my-story/index.html',
		'/data/resources/ABC-123/map.png',
		'/data/publish-records/ABC-123.json'
	]) {
		for (const method of ['GET', 'PUT', 'DELETE']) {
			assert.equal((await handler(request(uri, {method}))).statusCode, 401);
		}
	}

	// A public path can't be used to climb out of its folder, however it's
	// spelled.

	for (const uri of [
		'/published/../stories/A.twee',
		'/published/my-story/../../stories/A.twee',
		'/resources/../prefs.json',
		'/resources/%2e%2e/prefs.json',
		'/resources/%2E%2E/prefs.json',
		'/resources/.%2e/prefs.json',
		'/resources/./prefs.json',
		'/resources/..%2Fprefs.json',
		'/resources/..%5Cprefs.json',
		'/resources/a%2F..%2F..%2Fprefs.json',
		'/resources//prefs.json',
		'/published//index.html',
		'/resources/%zz/a.png'
	]) {
		assert.equal((await handler(request(uri))).statusCode, 400, uri);
	}

	// Names that merely contain dots are fine.

	for (const uri of ['/resources/ABC-123/a..b.png', '/resources/ABC-123/.hidden']) {
		const event = request(uri);

		assert.equal(await handler(event), event.request, uri);
	}
});

test('public files are written through /data/ once signed in', async () => {
	const handler = loadHandler();
	const cookies = await sessionCookie(handler);

	for (const [uri, key] of [
		['/data/published/my-story/index.html', '/published/my-story/index.html'],
		['/data/resources/ABC-123/map.png', '/resources/ABC-123/map.png']
	]) {
		for (const method of ['PUT', 'DELETE']) {
			const event = request(uri, {cookies, method});

			assert.equal(await handler(event), event.request);
			assert.equal(event.request.uri, key);
		}
	}
});

test('the login page derives the same key as the credentials script', async () => {
	const script = /<script>([\s\S]*)<\/script>/.exec(read('login.html'))[1];
	const page = new Function(
		'crypto',
		'TextEncoder',
		`${script}\nreturn {deriveKey, KEY_ITERATIONS, KEY_SALT_PREFIX};`
	)(webcrypto, TextEncoder);

	assert.equal(page.KEY_ITERATIONS, KEY_ITERATIONS);
	assert.equal(page.KEY_SALT_PREFIX, KEY_SALT_PREFIX);
	assert.equal(await page.deriveKey(user, password), key);
	assert.equal(
		await page.deriveKey('zoë', 'pässwörd with ünïcode'),
		deriveKey('zoë', 'pässwörd with ünïcode')
	);
});

test('the credentials script never stores the password or its key', () => {
	const stored = JSON.stringify(config);

	assert.ok(!stored.includes(password));
	assert.ok(!stored.includes(key));
	assert.equal(config.user, 'Ada%20L.');
	assert.notEqual(createConfig(user, password).salt, config.salt);
	assert.notEqual(createConfig(user, password).secret, config.secret);
});
