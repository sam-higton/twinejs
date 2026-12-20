export const app = {
	disableHardwareAcceleration: jest.fn(),
	getName() {
		return `mock-electron-app-name`;
	},
	getPath(name: string) {
		return `mock-electron-app-path-${name}`;
	},
	getVersion() {
		return '1.2.3';
	},
	on: jest.fn(),
	quit: jest.fn(),
	relaunch: jest.fn(),
	userAgentFallback:
		'Mozilla/5.0 (Mock) mock-electron-app-name/1.2.3 Chrome/1.0 Electron/2.0 Safari/1.0'
};

export class BrowserWindow {
	constructor() {
		(this as any).webContents = {
			on: jest.fn(),
			setUserAgent: jest.fn(),
			setWindowOpenHandler: jest.fn()
		};
	}

	close() {}
	destroy() {}
	focus() {}
	isDestroyed() {
		return false;
	}
	loadURL() {}
	on() {}
	once() {}
	setMenuBarVisibility() {}
	show() {}

	static getAllWindows(): BrowserWindow[] {
		return [];
	}
	static getFocusedWindow = jest.fn();
}

export const dialog = {
	showErrorBox: jest.fn(),
	showOpenDialog: jest.fn().mockResolvedValue({canceled: true}),
	showMessageBox: jest.fn().mockResolvedValue({response: 0}),
	showMessageBoxSync: jest.fn().mockReturnValue(0)
};

export const ipcMain = {
	handle: jest.fn(),
	on: jest.fn()
};

export const session = {
	fromPartition() {
		return {
			getUserAgent: () => app.userAgentFallback,
			setPermissionCheckHandler: jest.fn(),
			setPermissionRequestHandler: jest.fn(),
			setUserAgent: jest.fn()
		};
	}
};

export const screen = {
	getPrimaryDisplay() {
		return {workAreaSize: {height: 480, width: 640}};
	}
};

export const shell = {
	openExternal: jest.fn(),
	openPath: jest.fn(),
	trashItem: jest.fn()
};

export const Menu = {
	buildFromTemplate: (template: any) => template,
	setApplicationMenu: jest.fn()
};
