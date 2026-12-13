import {fireEvent, render} from '@testing-library/react';
import * as React from 'react';
import {
	hasUnsavedChanges,
	retrySaves
} from '../../../store/persistence/remote/save-status';
import {isRemoteStorage} from '../../../util/storage-mode';
import {RemoteStorageGuard} from '../remote-storage-guard';

jest.mock('../../../store/persistence/remote/save-status');
jest.mock('../../../util/storage-mode');

describe('<RemoteStorageGuard>', () => {
	const hasUnsavedChangesMock = hasUnsavedChanges as jest.Mock;
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const retrySavesMock = retrySaves as jest.Mock;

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
		hasUnsavedChangesMock.mockReturnValue(false);
		isRemoteStorageMock.mockReturnValue(true);
	});

	it('renders nothing', () => {
		const {container} = render(<RemoteStorageGuard />);

		expect(container).toBeEmptyDOMElement();
	});

	describe('when the app keeps its data in online storage', () => {
		it('asks the user to confirm leaving while there are unsaved changes', () => {
			render(<RemoteStorageGuard />);
			hasUnsavedChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(true);
		});

		it("doesn't get in the way of leaving when everything is saved", () => {
			render(<RemoteStorageGuard />);
			expect(leavingIsQuestioned()).toBe(false);
		});

		it('tries saving again when the window gets focus', () => {
			render(<RemoteStorageGuard />);
			expect(retrySavesMock).not.toHaveBeenCalled();
			fireEvent.focus(window);
			expect(retrySavesMock).toHaveBeenCalledTimes(1);
		});

		it('stops doing both once unmounted', () => {
			const {unmount} = render(<RemoteStorageGuard />);

			unmount();
			hasUnsavedChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(false);
			fireEvent.focus(window);
			expect(retrySavesMock).not.toHaveBeenCalled();
		});
	});

	describe("when the app doesn't keep its data in online storage", () => {
		beforeEach(() => isRemoteStorageMock.mockReturnValue(false));

		it('never asks the user to confirm leaving', () => {
			render(<RemoteStorageGuard />);
			hasUnsavedChangesMock.mockReturnValue(true);
			expect(leavingIsQuestioned()).toBe(false);
		});

		it("doesn't try saving when the window gets focus", () => {
			render(<RemoteStorageGuard />);
			fireEvent.focus(window);
			expect(retrySavesMock).not.toHaveBeenCalled();
		});
	});
});
