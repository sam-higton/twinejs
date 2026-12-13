import {renderHook} from '@testing-library/react-hooks';
import {isElectronRenderer} from '../../../util/is-electron';
import {isRemoteStorage} from '../../../util/storage-mode';
import {useElectronIpcPersistence} from '../electron-ipc/use-electron-ipc-persistence';
import {useLocalStoragePersistence} from '../local-storage/use-local-storage-persistence';
import {useRemotePersistence} from '../remote/use-remote-persistence';
import {usePersistence} from '../use-persistence';

jest.mock('../../../util/is-electron');
jest.mock('../../../util/storage-mode');
jest.mock('../electron-ipc/use-electron-ipc-persistence');
jest.mock('../local-storage/use-local-storage-persistence');
jest.mock('../remote/use-remote-persistence');

describe('usePersistence()', () => {
	const isElectronRendererMock = isElectronRenderer as jest.Mock;
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const electron = {mockElectron: true};
	const local = {mockLocal: true};
	const remote = {mockRemote: true};

	beforeEach(() => {
		(useElectronIpcPersistence as jest.Mock).mockReturnValue(electron);
		(useLocalStoragePersistence as jest.Mock).mockReturnValue(local);
		(useRemotePersistence as jest.Mock).mockReturnValue(remote);
		isElectronRendererMock.mockReturnValue(false);
		isRemoteStorageMock.mockReturnValue(false);
	});

	it('returns local storage persistence in an ordinary browser build', () =>
		expect(renderHook(() => usePersistence()).result.current).toBe(local));

	it('returns online storage persistence in a hosted build', () => {
		isRemoteStorageMock.mockReturnValue(true);
		expect(renderHook(() => usePersistence()).result.current).toBe(remote);
	});

	it('returns Electron IPC persistence in Electron', () => {
		isElectronRendererMock.mockReturnValue(true);
		expect(renderHook(() => usePersistence()).result.current).toBe(electron);
	});

	it('prefers Electron IPC persistence even if the build is a hosted one', () => {
		isElectronRendererMock.mockReturnValue(true);
		isRemoteStorageMock.mockReturnValue(true);
		expect(renderHook(() => usePersistence()).result.current).toBe(electron);
	});
});
