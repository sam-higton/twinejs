import {app, BrowserWindow, dialog, screen, shell} from 'electron';
import path from 'path';
import {
	AppMode,
	getSavedAppMode,
	getSavedSiteUrl,
	normalizeSiteUrl,
	saveAppMode,
	setActiveAppMode
} from './app-mode';
import {initIpc} from './ipc';
import {i18n, initLocales} from './locales';
import {initMenuBar} from './menu-bar';
import {cleanScratchDirectory} from './scratch-file';
import {closeWindow, createSiteWindow, getAppUserAgent} from './site-window';
import {
	closeStartWindow,
	getStartWindow,
	setStartChoiceHandler,
	showStartWindow,
	StartChoice
} from './start-window';
import {
	backupStoryDirectory,
	createStoryDirectory,
	initStoryDirectory
} from './story-directory';
import {getUserCss} from './user-css';

let mainWindow: BrowserWindow | null;

async function createWindow() {
	const screenSize = screen.getPrimaryDisplay().workAreaSize;

	mainWindow = new BrowserWindow({
		height: Math.round(screenSize.height * 0.9),
		width: Math.round(screenSize.width * 0.9),
		show: false,
		webPreferences: {
			preload: path.resolve(__dirname, './preload.js'),
			sandbox: true
		}
	});

	// The app decides that it's running as an app, and so keeps stories in
	// files, by looking at this.

	mainWindow.webContents.setUserAgent(getAppUserAgent());
	mainWindow.loadURL(
		// Path is relative to this file in the electron-build/ directory that's
		// created during `npm run build:electron-main`.
		// app.isPackaged
		`file://${path.resolve(__dirname, '../../../../renderer/index.html')}`
	);

	mainWindow.once('ready-to-show', async () => {
		const userCss = await getUserCss();

		if (userCss) {
			console.log('Adding user CSS');
			mainWindow!.webContents.insertCSS(userCss);
		}

		mainWindow!.show();

		if (!app.isPackaged) {
			mainWindow!.webContents.openDevTools();
		}
	});
	mainWindow.on('closed', () => (mainWindow = null));

	// Load external links in the system browser.

	mainWindow.webContents.on('will-navigate', (event, url) => {
		shell.openExternal(url);
		event.preventDefault();
	});
	mainWindow.webContents.setWindowOpenHandler(({url}) => {
		shell.openExternal(url);
		return {action: 'deny'};
	});
}

let standaloneReady = false;

/**
 * Forgets what's been set up so far. This is for tests.
 */
export function resetInitApp() {
	standaloneReady = false;
	mainWindow = null;
}

// Sets up what the app needs in order to keep stories in files on this
// computer. This happens at most once, and not at all unless the app is used
// that way.

async function initStandalone() {
	if (standaloneReady) {
		return;
	}

	await initStoryDirectory();
	await createStoryDirectory();
	await backupStoryDirectory();
	setInterval(backupStoryDirectory, 1000 * 60 * 20);
	initIpc();
	standaloneReady = true;
}

// Starts using the app one way or the other, opening its window.

async function startMode(mode: AppMode, siteUrl?: string) {
	if (mode === 'standalone') {
		await initStandalone();
	}

	setActiveAppMode(mode);
	initMenuBar();

	if (mode === 'standalone') {
		createWindow();
		return;
	}

	createSiteWindow(siteUrl!, {
		onLoadFailed(window) {
			// Give the user the chance to correct the address or use the app
			// another way. The start window has to exist before this one goes,
			// because the app quits when its last window closes.

			showStartWindow({
				error: i18n.t('electron.start.couldntReach', {
					site: new URL(siteUrl!).host
				})
			});
			window.destroy();
		}
	});
}

// Acts on what the user chose in the start window.

async function handleStartChoice(choice: StartChoice) {
	const {mode, siteUrl: enteredSiteUrl} = (
		typeof choice === 'object' && choice !== null ? choice : {}
	) as Record<string, unknown>;

	if (mode !== 'cloud' && mode !== 'standalone') {
		return {error: i18n.t('electron.start.failed')};
	}

	const siteUrl =
		mode === 'cloud' ? normalizeSiteUrl(enteredSiteUrl) : undefined;

	if (mode === 'cloud' && !siteUrl) {
		return {error: i18n.t('electron.start.invalidAddress')};
	}

	// Close what's open now. If the user would rather not, because they have
	// changes that haven't been saved, leave things as they are.

	const startWindow = getStartWindow();

	for (const window of BrowserWindow.getAllWindows()) {
		if (window !== startWindow && !(await closeWindow(window))) {
			return {};
		}
	}

	try {
		await saveAppMode(mode, siteUrl);
		await startMode(mode, siteUrl);
	} catch (error) {
		console.warn(error);
		return {error: i18n.t('electron.start.failed')};
	}

	closeStartWindow();
	return {};
}

export async function initApp() {
	try {
		await initLocales();
		app.on('will-quit', async () => {
			await cleanScratchDirectory();
		});
		setStartChoiceHandler(handleStartChoice);

		const mode = getSavedAppMode();

		if (mode) {
			await startMode(mode, getSavedSiteUrl());
		} else {
			// The user hasn't said how they want to use the app yet.

			initMenuBar();
			showStartWindow();
		}
	} catch (error) {
		// Not localized because that may be the cause of the error.

		dialog.showErrorBox(
			'An error occurred during startup.',
			(error as Error).message
		);
		app.quit();
	}
}
