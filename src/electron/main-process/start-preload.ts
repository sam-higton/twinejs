// Gives the page that asks how the app should be used its one way of
// answering. This is separate from the main preload script so that the page
// can't reach anything else.

import {contextBridge, ipcRenderer} from 'electron';

contextBridge.exposeInMainWorld('twineStart', {
	choose(choice: unknown) {
		return ipcRenderer.invoke('choose-app-mode', choice);
	}
});
