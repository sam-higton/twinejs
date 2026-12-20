import {app, BrowserWindow, dialog, session, shell} from 'electron';
import {
	closeCancelledEvent,
	closeWindow,
	createSiteWindow,
	getAppUserAgent,
	isSiteUrl,
	siteNavigation,
	sitePartition,
	sitePermissionAllowed,
	siteUserAgent
} from '../site-window';

// A stand-in for Electron whose windows emit events, since most of what's
// tested here is how a window reacts to them.

jest.mock('electron', () => {
	const {EventEmitter} = jest.requireActual('events');

	class MockWebContents extends EventEmitter {
		openHandler: any;
		setWindowOpenHandler(handler: any) {
			this.openHandler = handler;
		}
	}

	class MockBrowserWindow extends EventEmitter {
		static created: any[] = [];
		destroyed = false;
		loaded: string[] = [];
		options: any;
		shown = false;
		webContents = new MockWebContents();

		constructor(options: any) {
			super();
			this.options = options;
			MockBrowserWindow.created.push(this);
		}

		close() {
			this.emit('mock-close-requested');
		}
		isDestroyed() {
			return this.destroyed;
		}
		loadURL(url: string) {
			this.loaded.push(url);
		}
		show() {
			this.shown = true;
		}
	}

	const mockSession = {
		checkHandler: undefined as any,
		requestHandler: undefined as any,
		userAgent: undefined as string | undefined,
		getUserAgent: () => 'mock-session-user-agent',
		setPermissionCheckHandler(handler: any) {
			mockSession.checkHandler = handler;
		},
		setPermissionRequestHandler(handler: any) {
			mockSession.requestHandler = handler;
		},
		setUserAgent(value: string) {
			mockSession.userAgent = value;
		}
	};

	return {
		app: {
			getName: () => 'Mock App',
			getVersion: () => '1.2.3',
			userAgentFallback:
				'Mozilla/5.0 (Mock) Mock App/1.2.3 Chrome/9.0 Electron/8.0 Safari/7.0'
		},
		BrowserWindow: MockBrowserWindow,
		dialog: {showMessageBoxSync: jest.fn()},
		screen: {
			getPrimaryDisplay: () => ({workAreaSize: {height: 1000, width: 2000}})
		},
		session: {
			mockSession,
			partitions: [] as string[],
			fromPartition(name: string) {
				this.partitions.push(name);
				return mockSession;
			}
		},
		shell: {openExternal: jest.fn()}
	};
});

const site = 'https://twine.example.com/';

describe('isSiteUrl()', () => {
	it.each([
		['https://twine.example.com/'],
		['https://twine.example.com'],
		['https://twine.example.com/login.html?next=1#top'],
		['https://TWINE.example.com:443/published/story']
	])('is true for %s', url => expect(isSiteUrl(url, site)).toBe(true));

	it.each([
		['http://twine.example.com/'],
		['https://twine.example.com:8443/'],
		['https://example.com/'],
		['https://twine.example.com.evil.example/'],
		['https://evil.example/https://twine.example.com/'],
		['https://twine.example.com@evil.example/'],
		['about:blank'],
		['file:///etc/hosts'],
		['data:text/html,x'],
		['blob:https://twine.example.com/1234'],
		['not a url'],
		['']
	])('is false for %s', url => expect(isSiteUrl(url, site)).toBe(false));
});

describe('siteNavigation()', () => {
	it('allows the site itself', () =>
		expect(siteNavigation('https://twine.example.com/login.html', site)).toBe(
			'allow'
		));

	it.each([['https://example.org/page'], ['http://example.org/']])(
		"hands %s to the user's browser",
		url => expect(siteNavigation(url, site)).toBe('external')
	);

	it.each([
		['file:///etc/hosts'],
		['javascript:alert(1)'],
		['data:text/html,x'],
		['about:blank'],
		['mailto:someone@example.com'],
		['smb://server/share'],
		['https://'],
		['']
	])('refuses %s', url => expect(siteNavigation(url, site)).toBe('deny'));
});

describe('sitePermissionAllowed()', () => {
	it.each([['clipboard-sanitized-write'], ['fullscreen']])(
		'lets the site have %s',
		permission =>
			expect(sitePermissionAllowed(permission, `${site}page`, site)).toBe(true)
	);

	it.each([
		['media'],
		['geolocation'],
		['notifications'],
		['clipboard-read'],
		['openExternal'],
		['fileSystem'],
		['mock-unknown']
	])("doesn't let the site have %s", permission =>
		expect(sitePermissionAllowed(permission, site, site)).toBe(false)
	);

	it("doesn't let anything but the site have what the site may", () => {
		expect(
			sitePermissionAllowed('fullscreen', 'https://example.org/', site)
		).toBe(false);
		expect(sitePermissionAllowed('fullscreen', '', site)).toBe(false);
		expect(sitePermissionAllowed('fullscreen', 'null', site)).toBe(false);
	});
});

describe('siteUserAgent()', () => {
	it('removes the parts that say this is an app', () =>
		expect(
			siteUserAgent(
				'Mozilla/5.0 (Mock) AppleWebKit/1.0 (KHTML, like Gecko) Twine/2.12.1 Chrome/9.0 Electron/8.0.1 Safari/7.0',
				'Twine',
				'2.12.1'
			)
		).toBe(
			'Mozilla/5.0 (Mock) AppleWebKit/1.0 (KHTML, like Gecko) Chrome/9.0 Safari/7.0'
		));

	it('copes with an app name that would mean something in a pattern', () =>
		expect(
			siteUserAgent(
				'Mozilla/5.0 T.w+ine (x)/1.0 Chrome/9.0',
				'T.w+ine (x)',
				'1.0'
			)
		).toBe('Mozilla/5.0 Chrome/9.0'));

	it("leaves a user agent that doesn't have them alone", () =>
		expect(
			siteUserAgent('Mozilla/5.0 Chrome/9.0 Safari/7.0', 'Twine', '1.0')
		).toBe('Mozilla/5.0 Chrome/9.0 Safari/7.0'));
});

describe('createSiteWindow()', () => {
	const mock = {
		created: (BrowserWindow as any).created as any[],
		session: (session as any).mockSession,
		partitions: (session as any).partitions as string[]
	};
	const openExternalMock = shell.openExternal as jest.Mock;
	const showMessageBoxSyncMock = dialog.showMessageBoxSync as jest.Mock;
	const originalUserAgent = app.userAgentFallback;

	beforeEach(() => {
		jest.spyOn(console, 'warn').mockReturnValue();
		mock.created.length = 0;
	});

	it('opens a window on the site', () => {
		const window = createSiteWindow(site) as any;

		expect(mock.created).toEqual([window]);
		expect(window.loaded).toEqual([site]);
	});

	it('gives the site no way to reach anything the app can do', () => {
		const {webPreferences} = (createSiteWindow(site) as any).options;

		expect(webPreferences.preload).toBeUndefined();
		expect(webPreferences).toEqual(
			expect.objectContaining({
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				webviewTag: false
			})
		);
	});

	it("keeps what the site stores apart from the app's own", () => {
		expect(
			(createSiteWindow(site) as any).options.webPreferences.partition
		).toBe(sitePartition);
		expect(mock.partitions).toContain(sitePartition);
	});

	it('shows the window once it has something to show', () => {
		const window = createSiteWindow(site) as any;

		expect(window.shown).toBe(false);
		window.emit('ready-to-show');
		expect(window.shown).toBe(true);
	});

	it("doesn't tell the site that it's running in an app", () => {
		createSiteWindow(site);
		expect(app.userAgentFallback).toBe(
			'Mozilla/5.0 (Mock) Chrome/9.0 Safari/7.0'
		);
		expect(mock.session.userAgent).toBe(app.userAgentFallback);
	});

	it('remembers the user agent that does say so, however many sites are shown', () => {
		createSiteWindow(site);
		createSiteWindow(site);
		expect(getAppUserAgent()).toBe(originalUserAgent);
		expect(app.userAgentFallback).toBe(
			'Mozilla/5.0 (Mock) Chrome/9.0 Safari/7.0'
		);
	});

	describe('permissions', () => {
		beforeEach(() => createSiteWindow(site));

		it.each([
			['fullscreen', `${site}page`, true],
			['media', `${site}page`, false],
			['fullscreen', 'https://example.org/', false]
		])(
			'answers a request for %s from %s with %p',
			(permission, url, expected) => {
				const callback = jest.fn();

				mock.session.requestHandler({}, permission, callback, {
					requestingUrl: url
				});
				expect(callback.mock.calls).toEqual([[expected]]);
			}
		);

		it("goes by the page that's showing if a request doesn't say where it's from", () => {
			const callback = jest.fn();

			mock.session.requestHandler(
				{getURL: () => 'https://example.org/'},
				'fullscreen',
				callback,
				{}
			);
			mock.session.requestHandler(null, 'fullscreen', callback, {});
			expect(callback.mock.calls).toEqual([[false], [false]]);
		});

		it.each([
			['fullscreen', 'https://twine.example.com', true],
			['geolocation', 'https://twine.example.com', false],
			['fullscreen', 'https://example.org', false]
		])(
			'answers a check for %s from %s with %p',
			(permission, origin, expected) =>
				expect(mock.session.checkHandler({}, permission, origin)).toBe(expected)
		);
	});

	describe.each([['will-navigate'], ['will-redirect']])('on %s', eventName => {
		function navigate(url: string) {
			const window = createSiteWindow(site) as any;
			const event = {preventDefault: jest.fn()};

			window.webContents.emit(eventName, event, url);
			return event;
		}

		it('lets the window go elsewhere on the site', () => {
			expect(
				navigate(`${site}login.html`).preventDefault
			).not.toHaveBeenCalled();
			expect(openExternalMock).not.toHaveBeenCalled();
		});

		it("sends other web pages to the user's browser instead", () => {
			expect(
				navigate('https://example.org/x').preventDefault
			).toHaveBeenCalledTimes(1);
			expect(openExternalMock.mock.calls).toEqual([['https://example.org/x']]);
		});

		it('refuses anything else outright', () => {
			expect(
				navigate('file:///etc/hosts').preventDefault
			).toHaveBeenCalledTimes(1);
			expect(openExternalMock).not.toHaveBeenCalled();
		});
	});

	describe('when the site opens a window', () => {
		function open(url: string) {
			return (createSiteWindow(site) as any).webContents.openHandler({url});
		}

		it.each([[`${site}#/stories/mock/play`], ['about:blank']])(
			'allows %s, with the same restrictions as the first window',
			url => {
				const result = open(url);

				expect(result.action).toBe('allow');
				expect(result.overrideBrowserWindowOptions.webPreferences).toEqual(
					expect.objectContaining({
						contextIsolation: true,
						nodeIntegration: false,
						partition: sitePartition,
						sandbox: true
					})
				);
				expect(
					result.overrideBrowserWindowOptions.webPreferences.preload
				).toBeUndefined();
				expect(openExternalMock).not.toHaveBeenCalled();
			}
		);

		it("sends other web pages to the user's browser instead", () => {
			expect(open('https://example.org/x')).toEqual({action: 'deny'});
			expect(openExternalMock.mock.calls).toEqual([['https://example.org/x']]);
		});

		it.each([
			['file:///etc/hosts'],
			['javascript:alert(1)'],
			['data:text/html,x']
		])('refuses %s outright', url => {
			expect(open(url)).toEqual({action: 'deny'});
			expect(openExternalMock).not.toHaveBeenCalled();
		});

		it('keeps the new window on the site too', () => {
			const window = createSiteWindow(site) as any;
			const child = new (BrowserWindow as any)({});
			const event = {preventDefault: jest.fn()};

			window.webContents.emit('did-create-window', child);
			child.webContents.emit('will-navigate', event, 'https://example.org/x');
			expect(event.preventDefault).toHaveBeenCalledTimes(1);
			expect(child.webContents.openHandler({url: 'file:///etc/hosts'})).toEqual(
				{
					action: 'deny'
				}
			);
		});
	});

	describe('when the site tries to stop the window closing', () => {
		let event: {preventDefault: jest.Mock};
		let cancelled: jest.Mock;
		let window: any;

		beforeEach(() => {
			event = {preventDefault: jest.fn()};
			cancelled = jest.fn();
			window = createSiteWindow(site);
			window.on(closeCancelledEvent, cancelled);
		});

		it('asks the user what to do, defaulting to staying', () => {
			showMessageBoxSyncMock.mockReturnValue(1);
			window.webContents.emit('will-prevent-unload', event);
			expect(showMessageBoxSyncMock.mock.calls).toEqual([
				[
					window,
					expect.objectContaining({
						buttons: ['electron.site.leave', 'electron.site.stay'],
						cancelId: 1,
						defaultId: 1,
						message: 'electron.site.unsavedMessage'
					})
				]
			]);
		});

		it('closes anyway if the user says to leave', () => {
			showMessageBoxSyncMock.mockReturnValue(0);
			window.webContents.emit('will-prevent-unload', event);
			expect(event.preventDefault).toHaveBeenCalledTimes(1);
			expect(cancelled).not.toHaveBeenCalled();
		});

		it('stays open, and says so, if the user says to stay', () => {
			showMessageBoxSyncMock.mockReturnValue(1);
			window.webContents.emit('will-prevent-unload', event);
			expect(event.preventDefault).not.toHaveBeenCalled();
			expect(cancelled).toHaveBeenCalledTimes(1);
		});
	});

	describe("when the site can't be loaded", () => {
		it('calls onLoadFailed with the window', () => {
			const onLoadFailed = jest.fn();
			const window = createSiteWindow(site, {onLoadFailed}) as any;

			window.webContents.emit('did-fail-load', {}, -105, 'mock', site, true);
			expect(onLoadFailed.mock.calls).toEqual([[window]]);
		});

		it.each([
			['a load that was abandoned for another', -3, true],
			['something inside the page', -105, false]
		])('ignores %s', (_, errorCode, isMainFrame) => {
			const onLoadFailed = jest.fn();
			const window = createSiteWindow(site, {onLoadFailed}) as any;

			window.webContents.emit(
				'did-fail-load',
				{},
				errorCode,
				'mock',
				site,
				isMainFrame
			);
			expect(onLoadFailed).not.toHaveBeenCalled();
		});

		it("doesn't mind if nobody wants to know", () => {
			const window = createSiteWindow(site) as any;

			expect(() =>
				window.webContents.emit('did-fail-load', {}, -105, 'mock', site, true)
			).not.toThrow();
		});
	});
});

describe('closeWindow()', () => {
	function fakeWindow() {
		return new (BrowserWindow as any)({});
	}

	it('asks the window to close, and resolves to true once it has', async () => {
		const window = fakeWindow();

		window.on('mock-close-requested', () => window.emit('closed'));
		expect(await closeWindow(window)).toBe(true);
	});

	it('resolves to false if the user decides to keep the window open', async () => {
		const window = fakeWindow();

		window.on('mock-close-requested', () => window.emit(closeCancelledEvent));
		expect(await closeWindow(window)).toBe(false);
	});

	it('resolves to true right away for a window that is already gone', async () => {
		const window = fakeWindow();
		const requested = jest.fn();

		window.destroyed = true;
		window.on('mock-close-requested', requested);
		expect(await closeWindow(window)).toBe(true);
		expect(requested).not.toHaveBeenCalled();
	});

	it('stops listening to the window once it has its answer', async () => {
		const window = fakeWindow();

		window.on('mock-close-requested', () => window.emit(closeCancelledEvent));
		await closeWindow(window);
		expect(window.listenerCount('closed')).toBe(0);
		expect(window.listenerCount(closeCancelledEvent)).toBe(0);
	});
});
