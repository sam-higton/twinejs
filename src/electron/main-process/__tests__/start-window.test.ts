import {BrowserWindow, ipcMain} from 'electron';
import {getSavedSiteUrl} from '../app-mode';
import {pageUrl, startPageHtml} from '../start-page';
import {
	closeStartWindow,
	getStartWindow,
	setStartChoiceHandler,
	showStartWindow
} from '../start-window';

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
		focused = 0;
		loaded: string[] = [];
		menuBarVisible = true;
		options: any;
		shown = false;
		webContents = new MockWebContents();

		constructor(options: any) {
			super();
			this.options = options;
			MockBrowserWindow.created.push(this);
		}

		close() {
			this.emit('closed');
		}
		focus() {
			this.focused++;
		}
		loadURL(url: string) {
			this.loaded.push(url);
		}
		setMenuBarVisibility(value: boolean) {
			this.menuBarVisible = value;
		}
		show() {
			this.shown = true;
		}
	}

	const handlers: Record<string, any> = {};

	return {
		BrowserWindow: MockBrowserWindow,
		ipcMain: {
			handlers,
			handle(channel: string, handler: any) {
				if (channel in handlers) {
					throw new Error(`${channel} is already handled`);
				}

				handlers[channel] = handler;
			}
		}
	};
});
jest.mock('../app-mode');
jest.mock('../start-page');

describe('the start window', () => {
	const created = (BrowserWindow as any).created as any[];
	const handlers = (ipcMain as any).handlers as Record<string, any>;
	const getSavedSiteUrlMock = getSavedSiteUrl as jest.Mock;
	const pageUrlMock = pageUrl as jest.Mock;
	const startPageHtmlMock = startPageHtml as jest.Mock;

	beforeEach(() => {
		getSavedSiteUrlMock.mockReturnValue(undefined);
		startPageHtmlMock.mockImplementation(options => JSON.stringify(options));
		pageUrlMock.mockImplementation(html => `mock-url:${html}`);
	});

	afterEach(() => {
		closeStartWindow();
		created.length = 0;
	});

	// What the page that's showing was built from.

	const pageOptions = (window: any) =>
		JSON.parse(
			window.loaded[window.loaded.length - 1].slice('mock-url:'.length)
		);

	describe('showStartWindow()', () => {
		it('opens a window showing the start page', () => {
			showStartWindow();
			expect(created.length).toBe(1);
			expect(getStartWindow()).toBe(created[0]);
			expect(created[0].loaded.length).toBe(1);
			expect(pageOptions(created[0])).toEqual({nonce: expect.any(String)});
		});

		it("gives the page only its own preload script, and nothing of the app's", () => {
			showStartWindow();

			const {webPreferences} = created[0].options;

			expect(webPreferences.preload).toMatch(/start-preload\.js$/);
			expect(webPreferences).toEqual(
				expect.objectContaining({
					contextIsolation: true,
					nodeIntegration: false,
					sandbox: true
				})
			);
		});

		it('shows the window once it has something to show', () => {
			showStartWindow();
			expect(created[0].shown).toBe(false);
			created[0].emit('ready-to-show');
			expect(created[0].shown).toBe(true);
		});

		it('offers the site that was used last', () => {
			getSavedSiteUrlMock.mockReturnValue('https://twine.example.com/');
			showStartWindow();
			expect(pageOptions(created[0]).siteUrl).toBe(
				'https://twine.example.com/'
			);
		});

		it('shows an error if given one', () => {
			showStartWindow({error: 'mock-error'});
			expect(pageOptions(created[0]).error).toBe('mock-error');
		});

		it('uses a different nonce every time', () => {
			showStartWindow();
			showStartWindow();
			expect(created[0].loaded.length).toBe(2);
			expect(
				JSON.parse(created[0].loaded[0].slice('mock-url:'.length)).nonce
			).not.toBe(pageOptions(created[0]).nonce);
		});

		it('reuses the window if it is already open, bringing it forward', () => {
			showStartWindow();
			showStartWindow({error: 'mock-error'});
			expect(created.length).toBe(1);
			expect(pageOptions(created[0]).error).toBe('mock-error');
			expect(created[0].focused).toBe(2);
		});

		it('opens a new window if the old one was closed', () => {
			showStartWindow();
			created[0].emit('closed');
			expect(getStartWindow()).toBeNull();
			showStartWindow();
			expect(created.length).toBe(2);
			expect(getStartWindow()).toBe(created[1]);
		});

		it("doesn't let the page go anywhere or open anything", () => {
			showStartWindow();

			const event = {preventDefault: jest.fn()};

			created[0].webContents.emit(
				'will-navigate',
				event,
				'https://example.org/'
			);
			expect(event.preventDefault).toHaveBeenCalledTimes(1);
			expect(created[0].webContents.openHandler({url: 'about:blank'})).toEqual({
				action: 'deny'
			});
		});
	});

	describe('closeStartWindow()', () => {
		it('closes the window', () => {
			showStartWindow();
			closeStartWindow();
			expect(getStartWindow()).toBeNull();
		});

		it("does nothing if the window isn't open", () =>
			expect(() => closeStartWindow()).not.toThrow());
	});

	describe('when the page says what the user chose', () => {
		let handler: jest.Mock;

		// Plays the part of the page in a window calling its preload script.

		function choose(
			choice: unknown,
			window: any = getStartWindow(),
			frameUrl: string | undefined = window?.loaded[window.loaded.length - 1]
		) {
			return handlers['choose-app-mode'](
				{sender: window?.webContents, senderFrame: {url: frameUrl}},
				choice
			);
		}

		beforeEach(() => {
			handler = jest.fn().mockResolvedValue({error: 'mock-result'});
			setStartChoiceHandler(handler);
			showStartWindow();
		});

		it('passes it on, and answers with what comes back', async () => {
			expect(await choose({mode: 'standalone'})).toEqual({
				error: 'mock-result'
			});
			expect(handler.mock.calls).toEqual([[{mode: 'standalone'}]]);
		});

		it('refuses to listen to any other window', async () => {
			const other = new (BrowserWindow as any)({});

			other.loaded = [...(getStartWindow() as any).loaded];
			await expect(choose({mode: 'standalone'}, other)).rejects.toThrow();
			expect(handler).not.toHaveBeenCalled();
		});

		it('refuses to listen to any other page in the start window', async () => {
			await expect(
				choose({mode: 'standalone'}, getStartWindow(), 'https://example.org/')
			).rejects.toThrow();
			expect(handler).not.toHaveBeenCalled();
		});

		it('refuses to listen to a page that the window has since replaced', async () => {
			const window = getStartWindow() as any;
			const oldUrl = window.loaded[0];

			showStartWindow({error: 'mock-error'});
			await expect(
				choose({mode: 'standalone'}, window, oldUrl)
			).rejects.toThrow();
			expect(handler).not.toHaveBeenCalled();
		});

		it('refuses to listen once the window has closed', async () => {
			const window = getStartWindow() as any;

			closeStartWindow();
			await expect(
				choose({mode: 'standalone'}, window, window.loaded[0])
			).rejects.toThrow();
			expect(handler).not.toHaveBeenCalled();
		});
	});
});
