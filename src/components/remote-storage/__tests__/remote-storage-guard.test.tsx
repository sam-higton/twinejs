import {render} from '@testing-library/react';
import * as React from 'react';
import {
	startSync,
	wouldLoseChanges
} from '../../../store/persistence/remote/sync';
import {isRemoteStorage} from '../../../util/storage-mode';
import {RemoteStorageGuard} from '../remote-storage-guard';

jest.mock('../../../store/persistence/remote/sync');
jest.mock('../../../util/storage-mode');

describe('<RemoteStorageGuard>', () => {
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const startSyncMock = startSync as jest.Mock;
	const wouldLoseChangesMock = wouldLoseChanges as jest.Mock;
	let stopSync: jest.Mock;

	/**
	 * Fires a beforeunload event and returns whether the user would be asked
	 * to confirm leaving.
	 */
	function leavingIsQuestioned() {
		const event = new Event('beforeunload', {cancelable: true});

		window.dispatchEvent(event);
		return event.defaultPrevented;
	}

	beforeEach(() => {
		stopSync = jest.fn();
		startSyncMock.mockReturnValue(stopSync);
		wouldLoseChangesMock.mockReturnValue(false);
		isRemoteStorageMock.mockReturnValue(true);
	});

	it('renders nothing', () => {
		const {container} = render(<RemoteStorageGuard />);

		expect(container).toBeEmptyDOMElement();
	});

	describe('when the app keeps its data in online storage', () => {
		it('asks the user to confirm leaving while there are changes that would be lost', () => {
			render(<RemoteStorageGuard />);
			wouldLoseChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(true);
		});

		it("doesn't get in the way of leaving when nothing would be lost", () => {
			render(<RemoteStorageGuard />);
			expect(leavingIsQuestioned()).toBe(false);
		});

		it('keeps in sync with online storage while mounted', () => {
			const {unmount} = render(<RemoteStorageGuard />);

			expect(startSyncMock).toHaveBeenCalledTimes(1);
			expect(stopSync).not.toHaveBeenCalled();
			unmount();
			expect(stopSync).toHaveBeenCalledTimes(1);
		});

		it('stops asking about leaving once unmounted', () => {
			const {unmount} = render(<RemoteStorageGuard />);

			unmount();
			wouldLoseChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(false);
		});
	});

	describe("when the app doesn't keep its data in online storage", () => {
		beforeEach(() => isRemoteStorageMock.mockReturnValue(false));

		it("doesn't ask the user to confirm leaving", () => {
			render(<RemoteStorageGuard />);
			wouldLoseChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(false);
		});

		it("doesn't try to keep in sync with anything", () => {
			render(<RemoteStorageGuard />);
			expect(startSyncMock).not.toHaveBeenCalled();
		});
	});
});
