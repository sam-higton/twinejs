import {checkConnection, isConnected, subscribeToConnection} from '../client';
import {isViewerTab, offlineStore} from '../offline-store';
import {
	flushSaves,
	hasUnsavedChanges,
	retrySaves,
	setUpdateAvailable
} from '../save-status';
import {flushLocalWrites, storiesChangedOnline} from '../stories/story-files';
import {reconnectInterval, startSync, wouldLoseChanges} from '../sync';

jest.mock('../client');
jest.mock('../offline-store');
jest.mock('../save-status');
jest.mock('../stories/story-files');

describe('keeping in sync with online storage', () => {
	const checkConnectionMock = checkConnection as jest.Mock;
	const flushLocalWritesMock = flushLocalWrites as jest.Mock;
	const flushSavesMock = flushSaves as jest.Mock;
	const hasUnsavedChangesMock = hasUnsavedChanges as jest.Mock;
	const isConnectedMock = isConnected as jest.Mock;
	const isViewerTabMock = isViewerTab as jest.Mock;
	const offlineStoreMock = offlineStore as jest.Mock;
	const retrySavesMock = retrySaves as jest.Mock;
	const setUpdateAvailableMock = setUpdateAvailable as jest.Mock;
	const storiesChangedOnlineMock = storiesChangedOnline as jest.Mock;
	const subscribeToConnectionMock = subscribeToConnection as jest.Mock;
	let connectionListener: (connected: boolean) => void;
	let persistent: boolean;
	let stopListening: jest.Mock;
	let stop: (() => void) | undefined;

	// Lets everything that's waiting on a promise carry on.

	const settle = async () => {
		for (let i = 0; i < 5; i++) {
			await Promise.resolve();
		}
	};

	beforeEach(() => {
		jest.useFakeTimers();
		persistent = true;
		stopListening = jest.fn();
		flushSavesMock.mockResolvedValue(undefined);
		hasUnsavedChangesMock.mockReturnValue(false);
		isConnectedMock.mockReturnValue(undefined);
		isViewerTabMock.mockReturnValue(false);
		offlineStoreMock.mockReturnValue({persistent: () => persistent});
		storiesChangedOnlineMock.mockResolvedValue(false);
		subscribeToConnectionMock.mockImplementation(listener => {
			connectionListener = listener;
			return stopListening;
		});
	});

	afterEach(() => {
		stop?.();
		stop = undefined;
		jest.useRealTimers();
	});

	describe('wouldLoseChanges()', () => {
		it('is false if everything is saved', () => {
			expect(wouldLoseChanges()).toBe(false);
			expect(flushLocalWritesMock).not.toHaveBeenCalled();
		});

		it("is true if there are unsaved changes and nothing's stopping them being saved", () => {
			hasUnsavedChangesMock.mockReturnValue(true);
			isConnectedMock.mockReturnValue(true);
			expect(wouldLoseChanges()).toBe(true);
		});

		it('is false if the changes are only waiting for a connection, and are safe in the offline copy', () => {
			hasUnsavedChangesMock.mockReturnValue(true);
			isConnectedMock.mockReturnValue(false);
			expect(wouldLoseChanges()).toBe(false);
		});

		it("is true without a connection if the browser isn't keeping an offline copy", () => {
			hasUnsavedChangesMock.mockReturnValue(true);
			isConnectedMock.mockReturnValue(false);
			persistent = false;
			expect(wouldLoseChanges()).toBe(true);
		});

		it('puts the latest changes in the offline copy whatever the answer', () => {
			hasUnsavedChangesMock.mockReturnValue(true);
			isConnectedMock.mockReturnValue(false);
			wouldLoseChanges();
			expect(flushLocalWritesMock).toHaveBeenCalledTimes(1);
		});
	});

	describe('startSync()', () => {
		it('looks for a connection when the browser says it has one again', () => {
			stop = startSync();
			window.dispatchEvent(new Event('online'));
			expect(checkConnectionMock).toHaveBeenCalledTimes(1);
		});

		it('notes when the browser says the connection has gone', () => {
			const lost = jest.requireMock('../client').connectionLost as jest.Mock;

			stop = startSync();
			window.dispatchEvent(new Event('offline'));
			expect(lost).toHaveBeenCalledTimes(1);
		});

		it('keeps looking for a connection while there is none', () => {
			stop = startSync();
			jest.advanceTimersByTime(reconnectInterval * 2);
			expect(checkConnectionMock).not.toHaveBeenCalled();
			isConnectedMock.mockReturnValue(false);
			jest.advanceTimersByTime(reconnectInterval * 2);
			expect(checkConnectionMock).toHaveBeenCalledTimes(2);
		});

		it('tries saving again when the window gets focus', () => {
			stop = startSync();
			window.dispatchEvent(new Event('focus'));
			expect(retrySavesMock).toHaveBeenCalledTimes(1);
			expect(checkConnectionMock).not.toHaveBeenCalled();
		});

		it('looks for a connection instead when the window gets focus without one', () => {
			isConnectedMock.mockReturnValue(false);
			stop = startSync();
			window.dispatchEvent(new Event('focus'));
			expect(checkConnectionMock).toHaveBeenCalledTimes(1);
			expect(retrySavesMock).not.toHaveBeenCalled();
		});

		it('puts the latest changes in the offline copy when the page is hidden or left', () => {
			stop = startSync();
			window.dispatchEvent(new Event('pagehide'));
			expect(flushLocalWritesMock).toHaveBeenCalledTimes(1);
			Object.defineProperty(document, 'visibilityState', {
				configurable: true,
				get: () => 'hidden'
			});
			document.dispatchEvent(new Event('visibilitychange'));
			expect(flushLocalWritesMock).toHaveBeenCalledTimes(2);
			delete (document as any).visibilityState;
		});

		describe('when the connection comes back', () => {
			beforeEach(() => {
				stop = startSync();
				connectionListener(false);
			});

			it('saves what was waiting, then checks whether anything changed online', async () => {
				const events: string[] = [];

				retrySavesMock.mockImplementation(() => events.push('retry'));
				flushSavesMock.mockImplementation(async () => events.push('flush'));
				storiesChangedOnlineMock.mockImplementation(async () => {
					events.push('check');
					return false;
				});
				connectionListener(true);
				await settle();
				expect(events).toEqual(['retry', 'flush', 'check']);
				expect(setUpdateAvailableMock).not.toHaveBeenCalled();
			});

			it('says so if something did change online', async () => {
				storiesChangedOnlineMock.mockResolvedValue(true);
				connectionListener(true);
				await settle();
				expect(setUpdateAvailableMock.mock.calls).toEqual([[true]]);
			});

			it("doesn't mind if checking fails", async () => {
				storiesChangedOnlineMock.mockRejectedValue(new Error('mock-error'));
				connectionListener(true);
				await settle();
				expect(setUpdateAvailableMock).not.toHaveBeenCalled();
			});

			it("doesn't check in a tab that only shows a story", async () => {
				isViewerTabMock.mockReturnValue(true);
				connectionListener(true);
				await settle();
				expect(retrySavesMock).toHaveBeenCalledTimes(1);
				expect(storiesChangedOnlineMock).not.toHaveBeenCalled();
			});

			it('only does this once each time it comes back', async () => {
				connectionListener(true);
				connectionListener(true);
				await settle();
				expect(retrySavesMock).toHaveBeenCalledTimes(1);
			});
		});

		it("does nothing when first told there's a connection, since that's just the app loading", async () => {
			stop = startSync();
			connectionListener(true);
			await settle();
			expect(retrySavesMock).not.toHaveBeenCalled();
			expect(storiesChangedOnlineMock).not.toHaveBeenCalled();
		});

		it('catches up if the app was loaded without a connection', async () => {
			isConnectedMock.mockReturnValue(false);
			stop = startSync();
			connectionListener(true);
			await settle();
			expect(retrySavesMock).toHaveBeenCalledTimes(1);
			expect(storiesChangedOnlineMock).toHaveBeenCalledTimes(1);
		});

		it('stops all of it when asked', () => {
			isConnectedMock.mockReturnValue(false);
			startSync()();
			window.dispatchEvent(new Event('online'));
			window.dispatchEvent(new Event('focus'));
			window.dispatchEvent(new Event('pagehide'));
			jest.advanceTimersByTime(reconnectInterval * 2);
			expect(checkConnectionMock).not.toHaveBeenCalled();
			expect(flushLocalWritesMock).not.toHaveBeenCalled();
			expect(stopListening).toHaveBeenCalledTimes(1);
		});
	});
});
