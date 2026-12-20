import react from '@vitejs/plugin-react';
import browserslistToEsbuild from 'browserslist-to-esbuild';
import {createHash} from 'node:crypto';
import fs from 'node:fs/promises';
import type {IncomingMessage, ServerResponse} from 'node:http';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import checker from 'vite-plugin-checker';
import {nodePolyfills} from 'vite-plugin-node-polyfills';
import {VitePWA} from 'vite-plugin-pwa';
import packageJson from './package.json' with {type: 'json'};

// Make app name and version available to code.
// https://stackoverflow.com/a/74860417/7569568

const appDefines: Record<string, string> = {
	'process.env.VITE_APP_NAME': JSON.stringify(packageJson.name),
	'process.env.VITE_APP_VERSION': JSON.stringify(packageJson.version)
};

/**
 * Replaces the defines above in source code when running the dev server, the
 * same way a build does.
 *
 * Without this, they're undefined there. A build replaces them in code, but
 * the dev server instead sets them on the global `process.env` at runtime--and
 * our code never sees that object, because the Node polyfills plugin gives
 * every module its own `process`. An app without a version number won't load
 * story format editor extensions, like syntax highlighting.
 */
function defineInDevServer(defines: Record<string, string>): Plugin {
	const keys = Object.keys(defines);

	return {
		name: 'twine:define-in-dev-server',
		apply: 'serve',
		enforce: 'pre',
		transform(code, id) {
			if (
				id.includes('/node_modules/') ||
				!keys.some(key => code.includes(key))
			) {
				return;
			}

			return {
				code: keys.reduce(
					(result, key) => result.split(key).join(defines[key]),
					code
				),
				map: null
			};
		}
	};
}

/**
 * Stands in for online storage when running the dev server in hosted mode
 * (`npm run start:hosted`), so that it can be used without any real hosting.
 * It behaves like the real thing as far as the app is concerned: see
 * src/store/persistence/remote/client.ts for what that is.
 *
 * Files are kept in `.hosted-dev-data` at the top level of the project.
 * Signing in is faked: signing out in the app makes requests for data fail
 * until the Sign In button on a placeholder `/login.html` is used.
 *
 * It also stands in when previewing a hosted build (`vite preview --mode
 * hosted`), which is the way to try the app working offline: unlike the dev
 * server, a build has the service worker that lets the app load without a
 * connection. Stop the preview server to play the part of losing it.
 */
function hostedDevStorage(): Plugin {
	const dataDir = path.resolve(process.cwd(), '.hosted-dev-data');
	const signedOutFlag = path.join(dataDir, '.signed-out');

	// Keys are turned into file paths one segment at a time. Anything that
	// could mean something to the file system is escaped, so a key can never
	// refer to a file outside the data directory. That includes a leading dot,
	// so `..` can't be a file name and nothing we store is a hidden file.

	const fileNameForSegment = (segment: string) =>
		segment
			.replace(
				// eslint-disable-next-line no-control-regex
				/[%/\\:\x00-\x1f]/g,
				char => '%' + char.charCodeAt(0).toString(16).padStart(2, '0')
			)
			.replace(/^\./, '%2e');

	function filePathForKey(key: string) {
		const segments = key.split('/');

		if (key === '' || segments.some(segment => segment === '')) {
			return;
		}

		const result = path.join(dataDir, ...segments.map(fileNameForSegment));

		if (!result.startsWith(dataDir + path.sep)) {
			return;
		}

		return result;
	}

	const etagFor = (contents: Buffer) =>
		`"${createHash('md5').update(contents).digest('hex')}"`;

	const escapeXml = (value: string) =>
		value
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;');

	async function exists(filePath: string) {
		try {
			await fs.access(filePath);
			return true;
		} catch {
			return false;
		}
	}

	async function listKeys(dir = dataDir, prefix = ''): Promise<string[]> {
		let entries;

		try {
			entries = await fs.readdir(dir, {withFileTypes: true});
		} catch {
			return [];
		}

		const result: string[] = [];

		for (const entry of entries) {
			// Skip our own bookkeeping, and things like .DS_Store. Nothing we
			// store for a key starts with a dot.

			if (entry.name.startsWith('.')) {
				continue;
			}

			let name: string;

			try {
				name = decodeURIComponent(entry.name);
			} catch {
				// Not a file name we would have made.

				continue;
			}

			const key = prefix + name;

			if (entry.isDirectory()) {
				result.push(...(await listKeys(path.join(dir, entry.name), key + '/')));
			} else {
				result.push(key);
			}
		}

		return result;
	}

	function readBody(req: IncomingMessage) {
		return new Promise<Buffer>((resolve, reject) => {
			const chunks: Buffer[] = [];

			req.on('data', chunk => chunks.push(chunk));
			req.on('end', () => resolve(Buffer.concat(chunks)));
			req.on('error', reject);
		});
	}

	function send(
		res: ServerResponse,
		status: number,
		body = '',
		headers: Record<string, string> = {}
	) {
		res.writeHead(status, {'Cache-Control': 'no-store', ...headers});
		res.end(body);
	}

	const sendError = (res: ServerResponse, status: number, code: string) =>
		send(
			res,
			status,
			`<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>${code}</Code></Error>`,
			{'Content-Type': 'application/xml'}
		);

	async function handleList(url: URL, res: ServerResponse) {
		const prefix = url.searchParams.get('prefix') ?? '';
		const encode =
			url.searchParams.get('encoding-type') === 'url'
				? (key: string) => key.split('/').map(encodeURIComponent).join('/')
				: (key: string) => key;
		const keys = (await listKeys())
			.filter(key => key.startsWith(prefix))
			.sort();
		let contents = '';

		for (const key of keys) {
			const filePath = filePathForKey(key);

			if (!filePath) {
				continue;
			}

			const [body, stats] = await Promise.all([
				fs.readFile(filePath),
				fs.stat(filePath)
			]);

			contents +=
				`<Contents><Key>${escapeXml(encode(key))}</Key>` +
				`<LastModified>${stats.mtime.toISOString()}</LastModified>` +
				`<ETag>${escapeXml(etagFor(body))}</ETag>` +
				`<Size>${body.length}</Size></Contents>`;
		}

		send(
			res,
			200,
			'<?xml version="1.0" encoding="UTF-8"?>\n' +
				'<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">' +
				`<Prefix>${escapeXml(encode(prefix))}</Prefix>` +
				`<KeyCount>${keys.length}</KeyCount><IsTruncated>false</IsTruncated>` +
				contents +
				'</ListBucketResult>',
			{'Content-Type': 'application/xml'}
		);
	}

	async function handleObject(
		req: IncomingMessage,
		res: ServerResponse,
		key: string
	) {
		const filePath = filePathForKey(key);

		if (!filePath) {
			return sendError(res, 400, 'InvalidArgument');
		}

		switch (req.method) {
			case 'GET':
			case 'HEAD': {
				if (!(await exists(filePath))) {
					return sendError(res, 404, 'NoSuchKey');
				}

				const [body, stats] = await Promise.all([
					fs.readFile(filePath),
					fs.stat(filePath)
				]);

				res.writeHead(200, {
					'Cache-Control': 'no-store',
					'Content-Length': body.length,
					'Content-Type': 'application/octet-stream',
					ETag: etagFor(body),
					'Last-Modified': stats.mtime.toUTCString()
				});
				res.end(req.method === 'HEAD' ? undefined : body);
				return;
			}

			case 'PUT': {
				const body = await readBody(req);
				const hash = req.headers['x-amz-content-sha256'];

				if (typeof hash !== 'string') {
					return sendError(res, 400, 'MissingContentSHA256');
				}

				if (hash !== createHash('sha256').update(body).digest('hex')) {
					return sendError(res, 400, 'XAmzContentSHA256Mismatch');
				}

				const current = (await exists(filePath))
					? etagFor(await fs.readFile(filePath))
					: undefined;
				const ifMatch = req.headers['if-match'];
				const ifNoneMatch = req.headers['if-none-match'];

				if (ifMatch !== undefined) {
					if (current === undefined) {
						return sendError(res, 404, 'NoSuchKey');
					}

					if (ifMatch !== current) {
						return sendError(res, 412, 'PreconditionFailed');
					}
				}

				if (ifNoneMatch === '*' && current !== undefined) {
					return sendError(res, 412, 'PreconditionFailed');
				}

				await fs.mkdir(path.dirname(filePath), {recursive: true});
				await fs.writeFile(filePath, body);
				return send(res, 200, '', {ETag: etagFor(body)});
			}

			case 'DELETE':
				await fs.rm(filePath, {force: true});
				return send(res, 204);

			default:
				return sendError(res, 405, 'MethodNotAllowed');
		}
	}

	// The real thing remembers the content type each file was saved with. We
	// don't keep that, so for the files that are served publicly, where it
	// matters, we go by the file's name.

	const publicContentTypes: Record<string, string> = {
		css: 'text/css; charset=utf-8',
		gif: 'image/gif',
		html: 'text/html; charset=utf-8',
		jpeg: 'image/jpeg',
		jpg: 'image/jpeg',
		js: 'text/javascript; charset=utf-8',
		mjs: 'text/javascript; charset=utf-8',
		mp3: 'audio/mpeg',
		ogg: 'audio/ogg',
		png: 'image/png',
		svg: 'image/svg+xml',
		wav: 'audio/wav',
		webp: 'image/webp'
	};

	/**
	 * Serves /published/ and /resources/, which anyone can read without being
	 * signed in. They're the folders of the same name in the data directory.
	 * See infra/aws/auth-function.js for the real thing.
	 */
	async function handlePublic(
		req: IncomingMessage,
		res: ServerResponse,
		pathname: string
	) {
		if (req.method !== 'GET' && req.method !== 'HEAD') {
			return send(res, 405);
		}

		let segments: string[];

		try {
			segments = pathname.substring(1).split('/').map(decodeURIComponent);
		} catch {
			return send(res, 400);
		}

		// A published story's address is its folder, with or without a slash.

		if (segments[0] === 'published') {
			if (segments[segments.length - 1] === '') {
				segments.pop();
			}

			if (segments.length === 2) {
				segments.push('index.html');
			}
		}

		if (
			segments.some(
				segment =>
					segment === '.' ||
					segment === '..' ||
					segment.includes('/') ||
					segment.includes('\\')
			)
		) {
			return send(res, 400);
		}

		const filePath = filePathForKey(segments.join('/'));

		if (!filePath || !(await exists(filePath))) {
			return sendError(res, 404, 'NoSuchKey');
		}

		const body = await fs.readFile(filePath);
		const etag = etagFor(body);
		const headers = {
			'Access-Control-Allow-Origin': '*',
			'Cache-Control': 'no-cache',
			ETag: etag
		};

		if (req.headers['if-none-match'] === etag) {
			res.writeHead(304, headers);
			res.end();
			return;
		}

		res.writeHead(200, {
			...headers,
			'Content-Length': body.length,
			'Content-Type':
				publicContentTypes[path.extname(filePath).substring(1).toLowerCase()] ??
				'application/octet-stream',
			'X-Content-Type-Options': 'nosniff'
		});
		res.end(req.method === 'HEAD' ? undefined : body);
	}

	async function handle(
		req: IncomingMessage,
		res: ServerResponse,
		next: () => void
	) {
		const url = new URL(req.url ?? '/', 'http://localhost');
		const {pathname} = url;

		try {
			if (pathname === '/auth/logout') {
				await fs.mkdir(dataDir, {recursive: true});
				await fs.writeFile(signedOutFlag, '');
				return send(res, 204);
			}

			if (pathname === '/auth/session') {
				return send(res, (await exists(signedOutFlag)) ? 401 : 204);
			}

			if (pathname === '/auth/login') {
				await fs.rm(signedOutFlag, {force: true});
				return send(res, 204);
			}

			if (pathname === '/login.html') {
				return send(
					res,
					200,
					'<!doctype html><meta charset="utf-8"><title>Sign In</title>' +
						'<p>This is the dev server standing in for the sign in page.</p>' +
						'<button id="sign-in">Sign In</button>' +
						'<script>document.getElementById("sign-in").addEventListener("click", ' +
						'async () => { await fetch("/auth/login"); location.replace("/"); });</script>',
					{'Content-Type': 'text/html; charset=utf-8'}
				);
			}

			if (
				pathname.startsWith('/published/') ||
				pathname.startsWith('/resources/')
			) {
				return await handlePublic(req, res, pathname);
			}

			if (pathname !== '/data' && !pathname.startsWith('/data/')) {
				return next();
			}

			if (await exists(signedOutFlag)) {
				return send(res, 401, '{"error":"signed out"}', {
					'Content-Type': 'application/json'
				});
			}

			// The path stays percent-encoded here, so a slash that's part of
			// a key segment can't be confused with one that separates them.

			const encodedKey = pathname.substring('/data/'.length);

			if (encodedKey === '') {
				if (req.method !== 'GET') {
					return sendError(res, 405, 'MethodNotAllowed');
				}

				return await handleList(url, res);
			}

			let key: string;

			try {
				key = encodedKey.split('/').map(decodeURIComponent).join('/');
			} catch {
				return sendError(res, 400, 'InvalidURI');
			}

			// A decoded segment that contains a slash would change which
			// object this is. The app never asks for one.

			if (key.split('/').length !== encodedKey.split('/').length) {
				return sendError(res, 400, 'InvalidURI');
			}

			return await handleObject(req, res, key);
		} catch (error) {
			send(res, 500, String(error));
		}
	}
	return {
		name: 'twine:hosted-dev-storage',
		apply: 'serve',
		configurePreviewServer(server) {
			server.middlewares.use(handle);
		},
		configureServer(server) {
			server.middlewares.use(handle);
		}
	};
}

/**
 * Marks a build as a hosted one, so that the script that uploads it can tell
 * it hasn't been handed the ordinary web build, which would keep its data in
 * the browser. See infra/aws/publish-site.sh.
 */
function hostedBuildMarker(): Plugin {
	return {
		name: 'twine:hosted-build-marker',
		apply: 'build',
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'hosted-build.txt',
				source: 'This build of Twine keeps its data in online storage.\n'
			});
		}
	};
}

export default defineConfig(({mode}) => {
	// In hosted mode, the app is built to be served from a web site that keeps
	// everything in online storage behind a sign in, instead of in the
	// browser. See `build:web:hosted` and `start:hosted` in package.json.

	const hosted = mode === 'hosted';
	const defines = {
		...appDefines,
		'process.env.VITE_STORAGE': JSON.stringify(hosted ? 'remote' : 'local')
	};

	return {
		base: './',
		build: {
			outDir: 'dist/web',
			target: browserslistToEsbuild(['>0.2%', 'not dead', 'not op_mini all'])
		},
		define: defines,
		plugins: [
			defineInDevServer(defines),
			...(hosted ? [hostedDevStorage(), hostedBuildMarker()] : []),
			checker({
				eslint: {lintCommand: 'eslint src'},
				overlay: {
					initialIsOpen: false
				},
				typescript: true
			}),
			nodePolyfills(
				// We only need a `global` injected, for CodeMirror.
				{include: [], globals: {global: true}}
			),
			react(),
			VitePWA({
				// In a hosted build, the manifest is behind the sign in like
				// everything else, so the browser has to send its cookie to get it.
				useCredentials: hosted,
				manifest: {
					icons: [
						{
							src: './icons/pwa.png',
							sizes: '1024x1024',
							type: 'image/png'
						},
						{
							src: './icons/pwa-maskable.png',
							purpose: 'maskable',
							sizes: '1024x1024',
							type: 'image/png'
						}
					]
				},
				registerType: 'autoUpdate',
				includeAssets: ['locales/**', 'pwa/**', 'story-formats/**'],
				workbox: {
					globPatterns: ['**/*.{js,css,html,svg,woff,woff2}'],

					// Story formats are loaded with a callback name on the end of
					// their address. Without this, that wouldn't count as the file
					// we have, and formats wouldn't load without a connection.
					ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^callback$/],

					// The service worker answers requests for pages with the app, so
					// that it loads without a connection. In a hosted build, some
					// addresses on the same site aren't the app, and must always come
					// from the network: the sign in page, online storage, and what's
					// been made public.
					...(hosted
						? {
								navigateFallbackDenylist: [
									/^\/login\.html/,
									/^\/(auth|data|published|resources)(\/|$)/
								]
							}
						: {})
				}
			})
		],
		server: {
			open: true
		}
	};
});
