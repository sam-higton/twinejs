// Shows the window that asks how the app should be used.

import {randomBytes} from 'crypto';
import {BrowserWindow, ipcMain} from 'electron';
import path from 'path';
import {getSavedSiteUrl} from './app-mode';
import {pageUrl, startPageHtml} from './start-page';

/**
 * What the user chose in the start window. This comes from a page, so nothing
 * about it can be relied on.
 */
export type StartChoice = unknown;

/**
 * Acts on what the user chose. If it resolves to an error, it's shown to the
 * user so they can choose again.
 */
export type StartChoiceHandler = (
	choice: StartChoice
) => Promise<{error?: string}>;

let startWindow: BrowserWindow | null = null;
let startUrl: string | undefined;
let choiceHandler: StartChoiceHandler | undefined;
let listening = false;

/**
 * Sets what happens when the user chooses how to use the app.
 */
export function setStartChoiceHandler(handler: StartChoiceHandler) {
	choiceHandler = handler;
}

/**
 * Returns the start window, if it's open.
 */
export function getStartWindow() {
	return startWindow;
}

/**
 * Closes the start window, if it's open.
 */
export function closeStartWindow() {
	startWindow?.close();
}

/**
 * Shows the window that asks how the app should be used, replacing what it
 * says if it's already open.
 */
export function showStartWindow(options: {error?: string} = {}) {
	if (!listening) {
		listening = true;
		ipcMain.handle('choose-app-mode', async (event, choice: StartChoice) => {
			// Only the start page itself gets a say.

			if (
				!startWindow ||
				event.sender !== startWindow.webContents ||
				event.senderFrame?.url !== startUrl ||
				!choiceHandler
			) {
				throw new Error('Not allowed');
			}

			return await choiceHandler(choice);
		});
	}

	if (!startWindow) {
		const created = new BrowserWindow({
			height: 620,
			width: 560,
			show: false,
			webPreferences: {
				contextIsolation: true,
				nodeIntegration: false,
				preload: path.resolve(__dirname, './start-preload.js'),
				sandbox: true
			}
		});

		startWindow = created;
		created.setMenuBarVisibility(false);
		created.once('ready-to-show', () => created.show());
		created.on('closed', () => {
			if (startWindow === created) {
				startWindow = null;
				startUrl = undefined;
			}
		});

		// The page has nowhere else to go.

		created.webContents.on('will-navigate', event => event.preventDefault());
		created.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
	}

	startUrl = pageUrl(
		startPageHtml({
			error: options.error,
			nonce: randomBytes(16).toString('base64'),
			siteUrl: getSavedSiteUrl()
		})
	);
	startWindow.loadURL(startUrl);
	startWindow.focus();
}
