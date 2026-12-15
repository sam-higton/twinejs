// CloudFront Function (runtime cloudfront-js-2.0), run on every viewer request.
//
// - Lets signed-in visitors through, and sends everyone else to the login page.
// - Handles signing in and out under /auth/.
// - Maps /data/ requests onto the data bucket.
// - Lets anyone read what's been made public: published stories under
//   /published/ and their resources under /resources/.
//
// Credentials live in the associated CloudFront KeyValueStore under the key
// `config`, as JSON: {user, salt, hash, secret}. See set-credentials.mjs.

import cf from 'cloudfront';
import crypto from 'crypto';

var SESSION_COOKIE = '__Host-twine-session';
var SESSION_SECONDS = 30 * 24 * 60 * 60;
var COOKIE_ATTRIBUTES = 'Path=/; Secure; HttpOnly; SameSite=Lax';
var LIST_PARAMETERS = ['list-type', 'prefix', 'continuation-token', 'encoding-type'];

function respond(statusCode, statusDescription, headers, cookies) {
	var response = {
		statusCode: statusCode,
		statusDescription: statusDescription,
		headers: {'cache-control': {value: 'no-store'}}
	};

	for (var name in headers) {
		response.headers[name] = {value: headers[name]};
	}

	if (cookies) {
		response.cookies = cookies;
	}

	return response;
}

// Compares two strings without stopping at the first difference, so that how
// long it takes says nothing about how much of a guess was right.

function sameString(a, b) {
	if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
		return false;
	}

	var difference = 0;

	for (var i = 0; i < a.length; i++) {
		difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
	}

	return difference === 0;
}

function signature(secret, expires) {
	return crypto
		.createHmac('sha256', secret)
		.update('twine-session:' + expires)
		.digest('base64url');
}

function hasSession(request, config) {
	var cookie = request.cookies[SESSION_COOKIE];

	if (!cookie || typeof cookie.value !== 'string') {
		return false;
	}

	var separator = cookie.value.indexOf('.');

	if (separator < 1) {
		return false;
	}

	var expires = cookie.value.slice(0, separator);

	if (!/^\d+$/.test(expires) || parseInt(expires, 10) * 1000 <= Date.now()) {
		return false;
	}

	return sameString(
		cookie.value.slice(separator + 1),
		signature(config.secret, expires)
	);
}

function headerValue(request, name) {
	return request.headers[name] ? request.headers[name].value : undefined;
}

// The login page sends the user name (URI-encoded) and a key derived from the
// password. We only ever see and store a hash of that key.

function signIn(request, config) {
	var user = headerValue(request, 'x-twine-user');
	var key = headerValue(request, 'x-twine-key');

	if (!config || !user || !key) {
		return respond(401, 'Unauthorized');
	}

	var hash = crypto
		.createHash('sha256')
		.update(config.salt + ':' + key)
		.digest('hex');

	// Check both even if the first is wrong.

	var userMatches = sameString(user, config.user);
	var hashMatches = sameString(hash, config.hash);

	if (!userMatches || !hashMatches) {
		return respond(401, 'Unauthorized');
	}

	var expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
	var cookies = {};

	cookies[SESSION_COOKIE] = {
		value: expires + '.' + signature(config.secret, expires),
		attributes: COOKIE_ATTRIBUTES + '; Max-Age=' + SESSION_SECONDS
	};
	return respond(204, 'No Content', {}, cookies);
}

function signOut() {
	var cookies = {};

	cookies[SESSION_COOKIE] = {
		value: '',
		attributes: COOKIE_ATTRIBUTES + '; Max-Age=0'
	};
	return respond(204, 'No Content', {}, cookies);
}

// /data/<key> is the object <key> in the data bucket. /data/ itself lists the
// bucket. Nothing else about the bucket is reachable.

function dataRequest(request) {
	var key = request.uri.slice('/data/'.length);
	var method = request.method;

	if (key === '') {
		if (method !== 'GET' || !request.querystring['list-type'] ||
			request.querystring['list-type'].value !== '2') {
			return respond(400, 'Bad Request');
		}

		var querystring = {};

		for (var i = 0; i < LIST_PARAMETERS.length; i++) {
			var name = LIST_PARAMETERS[i];

			if (request.querystring[name]) {
				querystring[name] = {value: request.querystring[name].value};
			}
		}

		request.querystring = querystring;
		request.uri = '/';
		return request;
	}

	if (method !== 'GET' && method !== 'HEAD' && method !== 'PUT' && method !== 'DELETE') {
		return respond(405, 'Method Not Allowed');
	}

	// Query strings on object requests can ask S3 for other things entirely
	// (versions, ACLs, uploads), so none are passed on.

	request.querystring = {};
	request.uri = '/' + key;
	return request;
}

// /published/ and /resources/ are folders of the same name in the data
// bucket, which anyone may read, signed in or not. They can only be changed
// through /data/, which needs a session.

function isPublic(uri) {
	return uri.indexOf('/published/') === 0 || uri.indexOf('/resources/') === 0;
}

// Is every part of a path an ordinary name? Anything that could be read as
// "the folder above", in any spelling, is refused, so that a public path can
// never be made to refer to something outside its folder.

function isPlainPath(uri) {
	var segments = uri.split('/');

	for (var i = 1; i < segments.length; i++) {
		var segment;

		try {
			segment = decodeURIComponent(segments[i]);
		} catch (error) {
			return false;
		}

		// Only the very end of the path may be empty (a trailing slash).

		if (segment === '' && i < segments.length - 1) {
			return false;
		}

		if (segment === '.' || segment === '..' ||
			segment.indexOf('/') !== -1 || segment.indexOf('\\') !== -1) {
			return false;
		}
	}

	return true;
}

function publicRequest(request) {
	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return respond(405, 'Method Not Allowed');
	}

	if (!isPlainPath(request.uri)) {
		return respond(400, 'Bad Request');
	}

	// As with /data/, a query string could ask S3 for something other than
	// the current contents of the file.

	request.querystring = {};

	// A story published as `my-story` is the file published/my-story/index.html,
	// and its address is /published/my-story, with or without a slash after it.

	if (request.uri.indexOf('/published/') === 0) {
		var name = request.uri.slice('/published/'.length);

		if (name.charAt(name.length - 1) === '/') {
			name = name.slice(0, -1);
		}

		if (name === '') {
			return respond(404, 'Not Found');
		}

		if (name.indexOf('/') === -1) {
			request.uri = '/published/' + name + '/index.html';
		}
	}

	return request;
}

async function handler(event) {
	var request = event.request;
	var uri = request.uri;

	if (uri === '/login.html') {
		return request;
	}

	if (isPublic(uri)) {
		return publicRequest(request);
	}

	if (uri === '/auth/logout') {
		return signOut();
	}

	var config = null;

	try {
		config = await cf.kvs().get('config', {format: 'json'});
	} catch (error) {
		// No credentials have been set yet. Nobody can sign in.
	}

	if (uri === '/auth/login') {
		return signIn(request, config);
	}

	var isApi = uri.indexOf('/data/') === 0 || uri.indexOf('/auth/') === 0;

	if (!config || !hasSession(request, config)) {
		return isApi
			? respond(401, 'Unauthorized')
			: respond(302, 'Found', {location: '/login.html'});
	}

	if (uri === '/auth/session') {
		return respond(204, 'No Content');
	}

	if (uri.indexOf('/auth/') === 0) {
		return respond(404, 'Not Found');
	}

	if (uri.indexOf('/data/') === 0) {
		return dataRequest(request);
	}

	// The distribution has no default root object, because CloudFront would
	// apply it to the data bucket's root too, and break listing it.

	if (uri === '/') {
		request.uri = '/index.html';
	}

	return request;
}
