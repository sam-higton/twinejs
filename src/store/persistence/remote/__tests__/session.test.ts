import {endSession, SignedOutError} from '../client';
import {handleLoadError} from '../load-error';
import {goToLogin, openLogin} from '../navigation';
import {
	createMemoryStore,
	hasOfflineCopy,
	markOfflineCopyComplete,
	offlineStore,
	setOfflineStore
} from '../offline-store';
import {flushSaves, hasUnsavedChanges} from '../save-status';
import {signOut} from '../session';

jest.mock('../client', () => ({
	...jest.requireActual('../client'),
	endSession: jest.fn()
}));
jest.mock('../navigation', () => ({
	...jest.requireActual('../navigation'),
	goToLogin: jest.fn()
}));
jest.mock('../save-status');

describe('remote storage session', () => {
	const goToLoginMock = goToLogin as jest.Mock;
	const endSessionMock = endSession as jest.Mock;
	const flushSavesMock = flushSaves as jest.Mock;
	const hasUnsavedChangesMock = hasUnsavedChanges as jest.Mock;

	beforeEach(() => {
		endSessionMock.mockResolvedValue(undefined);
		flushSavesMock.mockResolvedValue(undefined);
		hasUnsavedChangesMock.mockReturnValue(false);
		setOfflineStore(createMemoryStore());
	});

	afterEach(() => setOfflineStore());

	it('openLogin() opens the sign in page in a new tab', () => {
		const open = jest.spyOn(window, 'open').mockReturnValue(null);

		openLogin();
		expect(open.mock.calls).toEqual([['/login.html', '_blank']]);
		expect(goToLoginMock).not.toHaveBeenCalled();
	});

	describe('signOut()', () => {
		it('saves changes, ends the session, then goes to the sign in page', async () => {
			const events: string[] = [];

			flushSavesMock.mockImplementation(async () => {
				events.push('flush');
			});
			endSessionMock.mockImplementation(async () => {
				events.push('end');
			});
			goToLoginMock.mockImplementation(() => events.push('go'));
			await signOut();
			expect(events).toEqual(['flush', 'end', 'go']);
		});

		it("removes the offline copy of the user's work from the browser", async () => {
			await markOfflineCopyComplete();
			await offlineStore().set('story:mock', {name: 'Mock Story'});
			await signOut();
			expect(await offlineStore().entries('')).toEqual([]);
			expect(await hasOfflineCopy()).toBe(false);
		});

		it("keeps the offline copy if the session couldn't be ended", async () => {
			await offlineStore().set('story:mock', {name: 'Mock Story'});
			endSessionMock.mockRejectedValue(new Error('mock-error'));
			await expect(signOut()).rejects.toThrow('mock-error');
			expect(await offlineStore().get('story:mock')).not.toBeUndefined();
			expect(goToLoginMock).not.toHaveBeenCalled();
		});

		it('keeps the offline copy if the user decides not to sign out', async () => {
			await offlineStore().set('story:mock', {name: 'Mock Story'});
			hasUnsavedChangesMock.mockReturnValue(true);
			await signOut(() => false);
			expect(await offlineStore().get('story:mock')).not.toBeUndefined();
		});

		it("asks before going ahead if some changes couldn't be saved", async () => {
			const confirm = jest.fn(() => true);

			hasUnsavedChangesMock.mockReturnValue(true);
			await signOut(confirm);
			expect(confirm).toHaveBeenCalledTimes(1);
			expect(endSessionMock).toHaveBeenCalledTimes(1);
			expect(goToLoginMock).toHaveBeenCalledTimes(1);
		});

		it('stays signed in if the user decides not to go ahead', async () => {
			hasUnsavedChangesMock.mockReturnValue(true);
			await signOut(() => false);
			expect(endSessionMock).not.toHaveBeenCalled();
			expect(goToLoginMock).not.toHaveBeenCalled();
		});

		it("doesn't ask if everything was saved", async () => {
			const confirm = jest.fn(() => false);

			await signOut(confirm);
			expect(confirm).not.toHaveBeenCalled();
			expect(goToLoginMock).toHaveBeenCalledTimes(1);
		});

		it("rejects, and stays on the page, if the session couldn't be ended", async () => {
			endSessionMock.mockRejectedValue(new Error('mock-error'));
			await expect(signOut()).rejects.toThrow('mock-error');
			expect(goToLoginMock).not.toHaveBeenCalled();
		});
	});

	describe('handleLoadError()', () => {
		it('rejects with ordinary errors', async () => {
			const error = new Error('mock-error');

			await expect(handleLoadError(error)).rejects.toBe(error);
			expect(goToLoginMock).not.toHaveBeenCalled();
		});

		it('goes to the sign in page, and never settles, if the user is signed out', async () => {
			let settled = false;

			handleLoadError(new SignedOutError()).then(
				() => (settled = true),
				() => (settled = true)
			);
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(goToLoginMock).toHaveBeenCalledTimes(1);
			expect(settled).toBe(false);
		});
	});
});
