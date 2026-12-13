import * as React from 'react';
import {useElectronIpcPersistence} from './electron-ipc/use-electron-ipc-persistence';
import {useLocalStoragePersistence} from './local-storage/use-local-storage-persistence';
import {useRemotePersistence} from './remote/use-remote-persistence';
import {isElectronRenderer} from '../../util/is-electron';
import {isRemoteStorage} from '../../util/storage-mode';
import {StoriesAction, StoriesState} from '../stories';
import {StoryFormatsAction, StoryFormatsState} from '../story-formats';
import {PrefsAction, PrefsState} from '../prefs';

export interface PersistenceHooks {
	prefs: {
		load: () => Promise<Partial<PrefsState>>;
		saveMiddleware: (state: PrefsState, action: PrefsAction) => void;
	};
	stories: {
		load: () => Promise<StoriesState>;
		saveMiddleware: (
			state: StoriesState,
			action: StoriesAction,
			formats: StoryFormatsState
		) => void;
	};
	storyFormats: {
		load: () => Promise<StoryFormatsState>;
		saveMiddleware: (
			state: StoryFormatsState,
			action: StoryFormatsAction
		) => void;
	};
}

export function usePersistence(): PersistenceHooks {
	const electronIpcPersistence = useElectronIpcPersistence();
	const localStoragePersistence = useLocalStoragePersistence();
	const remotePersistence = useRemotePersistence();

	return React.useMemo(() => {
		if (isElectronRenderer()) {
			return electronIpcPersistence;
		}

		// A build of the app made to be hosted keeps everything online instead of
		// in the browser.

		if (isRemoteStorage()) {
			return remotePersistence;
		}

		return localStoragePersistence;
	}, [electronIpcPersistence, localStoragePersistence, remotePersistence]);
}
