import {app, BrowserWindow, dialog} from 'electron';
import {
	getSavedAppMode,
	getSavedSiteUrl,
	normalizeSiteUrl,
	saveAppMode,
	setActiveAppMode
} from '../app-mode';
import {initApp, resetInitApp} from '../init-app';
import {initIpc} from '../ipc';
import {i18n, initLocales} from '../locales';
import {initMenuBar} from '../menu-bar';
import {closeWindow, createSiteWindow, getAppUserAgent} from '../site-window';
import {
	closeStartWindow,
	getStartWindow,
	setStartChoiceHandler,
	showStartWindow
} from '../start-window';
import {
	backupStoryDirectory,
	createStoryDirectory,
	initStoryDirectory
} from '../story-directory';
import {cleanScratchDirectory} from '../scratch-file';

jest.mock('electron');
jest.mock('../app-mode');
jest.mock('../app-prefs');
jest.mock('../site-window');
jest.mock('../start-window');
jest.mock('../ipc');
jest.mock('../locales');
jest.mock('../menu-bar');
jest.mock('../story-directory');
jest.mock('../scratch-file');

describe('initApp', () => {
	const initIpcMock = initIpc as jest.Mock;
	const initLocalesMock = initLocales as jest.Mock;
	const initMenuBarMock = initMenuBar as jest.Mock;
	const initStoryDirectoryMock = initStoryDirectory as jest.Mock;
	const backupStoryDirectoryMock = backupStoryDirectory as jest.Mock;
	const cleanScratchDirectoryMock = cleanScratchDirectory as jest.Mock;
	const createStoryDirectoryMock = createStoryDirectory as jest.Mock;
	const onMock = app.on as jest.Mock;
	const quitMock = app.quit as jest.Mock;
	const showErrorBoxMock = dialog.showErrorBox as jest.Mock;

	const closeStartWindowMock = closeStartWindow as jest.Mock;
	const closeWindowMock = closeWindow as jest.Mock;
	const createSiteWindowMock = createSiteWindow as jest.Mock;
	const getAppUserAgentMock = getAppUserAgent as jest.Mock;
	const getSavedAppModeMock = getSavedAppMode as jest.Mock;
	const getSavedSiteUrlMock = getSavedSiteUrl as jest.Mock;
	const getStartWindowMock = getStartWindow as jest.Mock;
	const normalizeSiteUrlMock = normalizeSiteUrl as jest.Mock;
	const saveAppModeMock = saveAppMode as jest.Mock;
	const setActiveAppModeMock = setActiveAppMode as jest.Mock;
	const setStartChoiceHandlerMock = setStartChoiceHandler as jest.Mock;
	const showStartWindowMock = showStartWindow as jest.Mock;
	const tMock = i18n.t as unknown as jest.Mock;
	let createdWindows: BrowserWindow[];

	beforeEach(() => {
		jest.spyOn(global, 'setInterval').mockReturnValue(0 as any);
		jest.spyOn(console, 'warn').mockReturnValue();
		resetInitApp();
		createdWindows = [];
		jest.spyOn(BrowserWindow.prototype, 'loadURL').mockImplementation(function (
			this: BrowserWindow
		) {
			createdWindows.push(this);
			return Promise.resolve();
		});
		closeWindowMock.mockResolvedValue(true);
		getAppUserAgentMock.mockReturnValue('mock-app-user-agent');
		getSavedAppModeMock.mockReturnValue('standalone');
		tMock.mockImplementation((key: string) => key);
	});

	it('initializes locales', async () => {
		await initApp();
		expect(initLocalesMock).toHaveBeenCalledTimes(1);
	});

	it('initializes the story directory', async () => {
		await initApp();
		expect(initStoryDirectoryMock).toHaveBeenCalledTimes(1);
	});

	it('creates the story directory', async () => {
		await initApp();
		expect(createStoryDirectoryMock).toHaveBeenCalledTimes(1);
	});

	it('backs up the story directory', async () => {
		await initApp();
		expect(backupStoryDirectoryMock).toHaveBeenCalledTimes(1);
	});

	it('initializes backing up the story directory every 20 minutes', async () => {
		await initApp();
		expect((global.setInterval as unknown as jest.Mock).mock.calls).toEqual([
			[backupStoryDirectory, 1000 * 60 * 20]
		]);
	});

	it('sets an event listener to clean the scratch directory when quitting', async () => {
		await initApp();

		const onQuit = onMock.mock.calls.find(([event]) => event === 'will-quit');

		expect(onQuit).not.toBeUndefined();
		expect(cleanScratchDirectoryMock).not.toHaveBeenCalled();
		onQuit[1]();
		expect(cleanScratchDirectoryMock).toHaveBeenCalledTimes(1);
	});

	it('initializes IPC', async () => {
		await initApp();
		expect(initIpcMock).toHaveBeenCalledTimes(1);
	});

	it('initializes the menu bar', async () => {
		await initApp();
		expect(initMenuBarMock).toHaveBeenCalledTimes(1);
	});

	it('creates the main window, telling it that it is running as an app', async () => {
		await initApp();
		expect(createdWindows.length).toBe(1);
		expect(
			(createdWindows[0].webContents.setUserAgent as jest.Mock).mock.calls
		).toEqual([['mock-app-user-agent']]);
		expect(setActiveAppModeMock.mock.calls).toEqual([['standalone']]);
		expect(createSiteWindowMock).not.toHaveBeenCalled();
		expect(showStartWindowMock).not.toHaveBeenCalled();
	});

	it.todo('injects user CSS into the main window if available');

	it('does not show an error dialog when everything loads', async () => {
		await initApp();
		expect(showErrorBoxMock).not.toHaveBeenCalled();
	});

	it('displays an error dialog and quits if an error occurs', async () => {
		initLocalesMock.mockRejectedValue(new Error());
		await initApp();
		expect(showErrorBoxMock).toHaveBeenCalledTimes(1);
		expect(quitMock).toHaveBeenCalledTimes(1);
	});

	describe('when the user has chosen to use a Twine site', () => {
		beforeEach(() => {
			getSavedAppModeMock.mockReturnValue('cloud');
			getSavedSiteUrlMock.mockReturnValue('https://twine.example.com/');
		});

		it('opens a window on the site, and not the main window', async () => {
			await initApp();
			expect(createSiteWindowMock.mock.calls).toEqual([
				['https://twine.example.com/', {onLoadFailed: expect.any(Function)}]
			]);
			expect(createdWindows).toEqual([]);
			expect(setActiveAppModeMock.mock.calls).toEqual([['cloud']]);
		});

		it("doesn't set up anything to do with keeping stories in files", async () => {
			await initApp();
			expect(initStoryDirectoryMock).not.toHaveBeenCalled();
			expect(createStoryDirectoryMock).not.toHaveBeenCalled();
			expect(backupStoryDirectoryMock).not.toHaveBeenCalled();
			expect(global.setInterval).not.toHaveBeenCalled();
			expect(initIpcMock).not.toHaveBeenCalled();
		});

		it('still initializes locales and the menu bar', async () => {
			await initApp();
			expect(initLocalesMock).toHaveBeenCalledTimes(1);
			expect(initMenuBarMock).toHaveBeenCalledTimes(1);
		});

		it("lets the user choose again if the site can't be loaded, before getting rid of the window that tried", async () => {
			const events: string[] = [];
			const window = {destroy: jest.fn(() => events.push('destroy'))};

			showStartWindowMock.mockImplementation(() => events.push('start'));
			await initApp();
			createSiteWindowMock.mock.calls[0][1].onLoadFailed(window);
			expect(showStartWindowMock.mock.calls).toEqual([
				[{error: 'electron.start.couldntReach'}]
			]);
			expect(tMock).toHaveBeenCalledWith('electron.start.couldntReach', {
				site: 'twine.example.com'
			});
			expect(events).toEqual(['start', 'destroy']);
		});
	});

	describe("when the user hasn't chosen how to use the app", () => {
		beforeEach(() => getSavedAppModeMock.mockReturnValue(undefined));

		it('asks, and opens nothing else', async () => {
			await initApp();
			expect(showStartWindowMock.mock.calls).toEqual([[]]);
			expect(createdWindows).toEqual([]);
			expect(createSiteWindowMock).not.toHaveBeenCalled();
			expect(setActiveAppModeMock).not.toHaveBeenCalled();
		});

		it("doesn't set up anything to do with keeping stories in files", async () => {
			await initApp();
			expect(initStoryDirectoryMock).not.toHaveBeenCalled();
			expect(createStoryDirectoryMock).not.toHaveBeenCalled();
			expect(initIpcMock).not.toHaveBeenCalled();
		});

		it('still initializes the menu bar', async () => {
			await initApp();
			expect(initMenuBarMock).toHaveBeenCalledTimes(1);
		});
	});

	describe('when the user chooses how to use the app', () => {
		const startWindow = {mock: 'start-window'};
		let otherWindows: any[];
		let choose: (choice: unknown) => Promise<{error?: string}>;

		beforeEach(async () => {
			getSavedAppModeMock.mockReturnValue(undefined);
			getStartWindowMock.mockReturnValue(startWindow);
			normalizeSiteUrlMock.mockImplementation((value: unknown) =>
				value === 'twine.example.com' ? 'https://twine.example.com/' : undefined
			);
			otherWindows = [];
			jest
				.spyOn(BrowserWindow, 'getAllWindows')
				.mockImplementation(() => [...otherWindows, startWindow] as any);
			await initApp();
			choose = setStartChoiceHandlerMock.mock.calls[0][0];
			initMenuBarMock.mockClear();
		});

		describe('standalone', () => {
			it('remembers that, sets up keeping stories in files, and opens the main window', async () => {
				expect(await choose({mode: 'standalone'})).toEqual({});
				expect(saveAppModeMock.mock.calls).toEqual([['standalone', undefined]]);
				expect(initStoryDirectoryMock).toHaveBeenCalledTimes(1);
				expect(createStoryDirectoryMock).toHaveBeenCalledTimes(1);
				expect(initIpcMock).toHaveBeenCalledTimes(1);
				expect(createdWindows.length).toBe(1);
				expect(setActiveAppModeMock.mock.calls).toEqual([['standalone']]);
			});

			it('sets the menu bar again, since what belongs in it has changed', async () => {
				await choose({mode: 'standalone'});
				expect(initMenuBarMock).toHaveBeenCalledTimes(1);
			});

			it('closes the start window, but only once the main window exists', async () => {
				closeStartWindowMock.mockImplementation(() =>
					expect(createdWindows.length).toBe(1)
				);
				await choose({mode: 'standalone'});
				expect(closeStartWindowMock).toHaveBeenCalledTimes(1);
			});

			it('only sets up keeping stories in files once, however often it is chosen', async () => {
				await choose({mode: 'standalone'});
				await choose({mode: 'cloud', siteUrl: 'twine.example.com'});
				await choose({mode: 'standalone'});
				expect(initStoryDirectoryMock).toHaveBeenCalledTimes(1);
				expect(initIpcMock).toHaveBeenCalledTimes(1);
				expect(
					(global.setInterval as unknown as jest.Mock).mock.calls.length
				).toBe(1);
				expect(createdWindows.length).toBe(2);
			});
		});

		describe('a Twine site', () => {
			it('remembers that and the site, tidied up, and opens a window on it', async () => {
				expect(
					await choose({mode: 'cloud', siteUrl: 'twine.example.com'})
				).toEqual({});
				expect(saveAppModeMock.mock.calls).toEqual([
					['cloud', 'https://twine.example.com/']
				]);
				expect(createSiteWindowMock.mock.calls).toEqual([
					['https://twine.example.com/', {onLoadFailed: expect.any(Function)}]
				]);
				expect(createdWindows).toEqual([]);
				expect(initIpcMock).not.toHaveBeenCalled();
				expect(closeStartWindowMock).toHaveBeenCalledTimes(1);
			});

			it.each([['mock-bad-address'], [''], [undefined], [{}]])(
				'asks again, changing nothing, if the site is %p',
				async siteUrl => {
					expect(await choose({mode: 'cloud', siteUrl})).toEqual({
						error: 'electron.start.invalidAddress'
					});
					expect(saveAppModeMock).not.toHaveBeenCalled();
					expect(createSiteWindowMock).not.toHaveBeenCalled();
					expect(closeWindowMock).not.toHaveBeenCalled();
					expect(closeStartWindowMock).not.toHaveBeenCalled();
				}
			);
		});

		it.each([
			[undefined],
			[null],
			['standalone'],
			[{}],
			[{mode: 'mock-mode'}],
			[[]]
		])('changes nothing if what was chosen is %p', async choice => {
			expect(await choose(choice)).toEqual({error: 'electron.start.failed'});
			expect(saveAppModeMock).not.toHaveBeenCalled();
			expect(createdWindows).toEqual([]);
			expect(closeStartWindowMock).not.toHaveBeenCalled();
		});

		describe('while other windows are open', () => {
			beforeEach(() => {
				otherWindows = [{mock: 'window-1'}, {mock: 'window-2'}];
			});

			it('closes them first, leaving the start window', async () => {
				closeWindowMock.mockImplementation(async () => {
					expect(saveAppModeMock).not.toHaveBeenCalled();
					expect(createdWindows).toEqual([]);
					return true;
				});
				await choose({mode: 'standalone'});
				expect(closeWindowMock.mock.calls).toEqual([
					[otherWindows[0]],
					[otherWindows[1]]
				]);
				expect(createdWindows.length).toBe(1);
			});

			it('changes nothing if the user decides to keep one open', async () => {
				closeWindowMock
					.mockResolvedValueOnce(true)
					.mockResolvedValueOnce(false);
				expect(await choose({mode: 'standalone'})).toEqual({});
				expect(saveAppModeMock).not.toHaveBeenCalled();
				expect(createdWindows).toEqual([]);
				expect(setActiveAppModeMock).not.toHaveBeenCalled();
				expect(closeStartWindowMock).not.toHaveBeenCalled();
			});
		});

		it('says so, and leaves the start window open, if something goes wrong', async () => {
			saveAppModeMock.mockRejectedValue(new Error('mock-error'));
			expect(await choose({mode: 'standalone'})).toEqual({
				error: 'electron.start.failed'
			});
			expect(createdWindows).toEqual([]);
			expect(closeStartWindowMock).not.toHaveBeenCalled();
		});
	});
});
