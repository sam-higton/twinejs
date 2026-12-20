import {
	app,
	BrowserWindow,
	Menu,
	shell,
	MenuItemConstructorOptions
} from 'electron';
import {
	chooseStoryDirectoryPath,
	revealStoryDirectory
} from './story-directory';
import {i18n} from './locales';
import {checkForUpdate} from './check-for-update';
import {toggleHardwareAcceleration} from './hardware-acceleration';
import {getActiveAppMode} from './app-mode';
import {getAppPref} from './app-prefs';
import {showStartWindow} from './start-window';
import {revealTweeDirectory} from './twee-file';

/**
 * Sets the app's menu bar. Call this again when the way the app is being used
 * changes, since some items only make sense when stories are kept in files on
 * this computer.
 */
export function initMenuBar() {
	const standalone = getActiveAppMode() === 'standalone';

	// Items that every platform has in the app menu, after About.

	const appItems: MenuItemConstructorOptions[] = [
		{
			label: i18n.t('electron.menuBar.checkForUpdates'),
			click: checkForUpdate
		},
		{
			label: i18n.t('electron.menuBar.chooseMode'),
			click: () => showStartWindow()
		}
	];

	if (standalone) {
		appItems.push({
			label: i18n.t('electron.menuBar.setStoryLibraryFolder'),
			click: chooseStoryDirectoryPath
		});
	}

	const folderItems: MenuItemConstructorOptions[] = standalone
		? [
				{
					label: i18n.t('electron.menuBar.showStoryLibrary'),
					click: revealStoryDirectory
				},
				{
					label: i18n.t('electron.menuBar.showTweeFolder'),
					click: revealTweeDirectory
				},
				{type: 'separator'}
			]
		: [];

	const template: MenuItemConstructorOptions[] = [
		{
			label: app.getName(),
			submenu: [
				{role: 'about'},
				...appItems,
				{type: 'separator'},
				{role: 'quit'}
			]
		},
		{
			label: i18n.t('electron.menuBar.edit'),
			submenu: [
				{role: 'undo'},
				{role: 'redo'},
				{type: 'separator'},
				{role: 'cut'},
				{role: 'copy'},
				{role: 'paste'},
				{role: 'delete'},
				{role: 'selectAll'}
			]
		},
		{
			label: i18n.t('electron.menuBar.view'),
			submenu: [
				...folderItems,
				{role: 'resetZoom'},
				{role: 'zoomIn'},
				{role: 'zoomOut'},
				{role: 'togglefullscreen'}
			]
		},
		{
			role: 'window',
			submenu: [{role: 'minimize'}, {role: 'close'}]
		},
		{
			role: 'help',
			submenu: [
				{
					label: i18n.t('electron.menuBar.twineHelp'),
					click: () => shell.openExternal('https://twinery.org/2guide')
				},
				{type: 'separator'},
				{
					label: i18n.t('electron.menuBar.troubleshooting'),
					submenu: [
						{
							label: i18n.t('electron.menuBar.disableHardwareAcceleration'),
							checked: !!getAppPref('disableHardwareAcceleration'),
							click: toggleHardwareAcceleration,
							type: 'checkbox'
						},
						{
							label: i18n.t('electron.menuBar.showDevTools'),
							click: () =>
								BrowserWindow.getFocusedWindow()?.webContents.openDevTools()
						}
					]
				}
			]
		}
	];

	if (process.platform === 'darwin') {
		template[0].submenu = [
			{role: 'about'},
			...appItems,
			{type: 'separator'},
			{role: 'services', submenu: []},
			{type: 'separator'},
			{role: 'hide'},
			{role: 'hideOthers'},
			{role: 'unhide'},
			{type: 'separator'},
			{role: 'quit'}
		];

		(template[2].submenu as MenuItemConstructorOptions[]).push(
			{type: 'separator'},
			{
				label: i18n.t('electron.menuBar.speech'),
				submenu: [{role: 'startSpeaking'}, {role: 'stopSpeaking'}]
			}
		);

		template[3].submenu = [
			{role: 'close'},
			{role: 'minimize'},
			{role: 'zoom'},
			{type: 'separator'},
			{role: 'front'}
		];
	}

	Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
