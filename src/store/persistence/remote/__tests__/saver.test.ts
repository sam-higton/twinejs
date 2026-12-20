import {act, renderHook} from '@testing-library/react-hooks';
import {
	checkConnection,
	ConflictError,
	connectionLost,
	OfflineError,
	resetConnection,
	SignedOutError
} from '../client';
import {
	flushSaves,
	getSaveStatus,
	hasUnsavedChanges,
	resetSaveStatus,
	retrySaves,
	setUpdateAvailable,
	subscribeToSaveStatus,
	useSaveStatus
} from '../save-status';
import {createSaver} from '../saver';

/**
 * Creates a promise that can be settled from outside.
 */
function deferred() {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return {promise, reject, resolve};
}

describe('remote storage savers and save status', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		jest.spyOn(console, 'warn').mockReturnValue();
	});

	afterEach(() => {
		resetSaveStatus();
		resetConnection();
		delete (globalThis as any).fetch;
		jest.useRealTimers();
	});

	it('starts out idle with nothing unsaved', () => {
		createSaver({run: jest.fn()});
		expect(getSaveStatus()).toMatchObject({conflicts: [], state: 'idle'});
		expect(hasUnsavedChanges()).toBe(false);
	});

	it('runs after the delay once scheduled', async () => {
		const run = jest.fn(() => Promise.resolve());
		const saver = createSaver({run, delay: 500});

		saver.schedule();
		expect(getSaveStatus().state).toBe('saving');
		expect(hasUnsavedChanges()).toBe(true);
		jest.advanceTimersByTime(499);
		expect(run).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		expect(run).toHaveBeenCalledTimes(1);
		await flushSaves();
		expect(getSaveStatus().state).toBe('saved');
		expect(hasUnsavedChanges()).toBe(false);
	});

	it('waits a second by default', () => {
		const run = jest.fn(() => Promise.resolve());

		createSaver({run}).schedule();
		jest.advanceTimersByTime(999);
		expect(run).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('runs once for a burst of changes', async () => {
		const run = jest.fn(() => Promise.resolve());
		const saver = createSaver({run, delay: 500});

		saver.schedule();
		jest.advanceTimersByTime(400);
		saver.schedule();
		jest.advanceTimersByTime(400);
		saver.schedule();
		jest.advanceTimersByTime(499);
		expect(run).not.toHaveBeenCalled();
		jest.advanceTimersByTime(1);
		await flushSaves();
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('never runs twice at once, and runs again for changes made during a run', async () => {
		const first = deferred();
		const run = jest
			.fn<Promise<void>, []>()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValue();
		const saver = createSaver({run, delay: 500});

		saver.schedule();
		jest.advanceTimersByTime(500);
		expect(run).toHaveBeenCalledTimes(1);

		// A change arrives, and its timer fires, while the first run is still
		// going.

		saver.schedule();
		jest.advanceTimersByTime(500);
		expect(run).toHaveBeenCalledTimes(1);
		expect(hasUnsavedChanges()).toBe(true);
		first.resolve();
		await flushSaves();
		expect(run).toHaveBeenCalledTimes(2);
		expect(getSaveStatus().state).toBe('saved');
		expect(hasUnsavedChanges()).toBe(false);
	});

	it('waits out the delay again for a change made during a run', async () => {
		const first = deferred();
		const run = jest
			.fn<Promise<void>, []>()
			.mockReturnValueOnce(first.promise)
			.mockResolvedValue();
		const saver = createSaver({run, delay: 500});

		saver.schedule();
		jest.advanceTimersByTime(500);
		saver.schedule();
		first.resolve();
		await first.promise;
		await Promise.resolve();
		expect(run).toHaveBeenCalledTimes(1);
		expect(getSaveStatus().state).toBe('saving');
		jest.advanceTimersByTime(500);
		expect(run).toHaveBeenCalledTimes(2);
	});

	describe('flushSaves()', () => {
		it('runs savers that are waiting right away', async () => {
			const run = jest.fn(() => Promise.resolve());

			createSaver({run}).schedule();
			createSaver({run}).schedule();
			createSaver({run});
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(hasUnsavedChanges()).toBe(false);
			jest.advanceTimersByTime(5000);
			expect(run).toHaveBeenCalledTimes(2);
		});

		it('waits for a run in progress', async () => {
			const first = deferred();
			const run = jest.fn(() => first.promise);
			let flushed = false;

			createSaver({run}).schedule();
			jest.advanceTimersByTime(1000);
			flushSaves().then(() => (flushed = true));
			await Promise.resolve();
			await Promise.resolve();
			expect(flushed).toBe(false);
			first.resolve();
			await flushSaves();
			expect(flushed).toBe(true);
		});

		it('also runs savers that are scheduled by the ones it runs', async () => {
			const laterRun = jest.fn(() => Promise.resolve());
			const later = createSaver({run: laterRun});
			const earlier = createSaver({
				run: async () => {
					await Promise.resolve();
					later.schedule();
				}
			});

			earlier.schedule();
			await flushSaves();
			expect(laterRun).toHaveBeenCalledTimes(1);
			expect(hasUnsavedChanges()).toBe(false);
			expect(getSaveStatus().state).toBe('saved');
		});

		it('resolves even if saving fails', async () => {
			const run = jest.fn(() => Promise.reject(new Error('mock-error')));

			createSaver({run}).schedule();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(1);
			expect(hasUnsavedChanges()).toBe(true);
			expect(getSaveStatus().state).toBe('failed');
		});
	});

	describe('when a run fails', () => {
		it('reports the failure and keeps the change as unsaved', async () => {
			const error = new Error('mock-error');
			const saver = createSaver({run: () => Promise.reject(error)});

			saver.schedule();
			await flushSaves();
			expect(getSaveStatus()).toMatchObject({
				error,
				conflicts: [],
				state: 'failed'
			});
			expect(hasUnsavedChanges()).toBe(true);
		});

		it('tries again when retrySaves() is called', async () => {
			const run = jest
				.fn<Promise<void>, []>()
				.mockRejectedValueOnce(new Error('mock-error'))
				.mockResolvedValue();

			createSaver({run}).schedule();
			await flushSaves();
			retrySaves();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('tries again when something else changes', async () => {
			const run = jest
				.fn<Promise<void>, []>()
				.mockRejectedValueOnce(new Error('mock-error'))
				.mockResolvedValue();
			const saver = createSaver({run});

			saver.schedule();
			await flushSaves();
			saver.schedule();
			expect(getSaveStatus().state).toBe('saving');
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(getSaveStatus().state).toBe('saved');
		});
	});

	describe('when the user is signed out', () => {
		it('reports it, and waits to be told to try again', async () => {
			const run = jest
				.fn<Promise<void>, []>()
				.mockRejectedValueOnce(new SignedOutError())
				.mockResolvedValue();
			const saver = createSaver({run});

			saver.schedule();
			await flushSaves();
			expect(getSaveStatus().state).toBe('signedOut');
			expect(hasUnsavedChanges()).toBe(true);

			// More changes don't cause more attempts...

			saver.schedule();
			jest.advanceTimersByTime(5000);
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(1);
			expect(getSaveStatus().state).toBe('signedOut');

			// ... but a retry does.

			retrySaves();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});
	});

	describe('when a run finds a conflict', () => {
		function conflictedSaver(run: jest.Mock) {
			const conflict = {
				id: 'mock-id',
				keepMine: jest.fn(),
				loadTheirs: jest.fn(),
				name: 'mock-name'
			};
			const saver = createSaver({run, conflict: () => conflict});

			return {conflict, saver};
		}

		it('reports the conflict and waits for a decision', async () => {
			const run = jest
				.fn<Promise<void>, []>()
				.mockRejectedValueOnce(new ConflictError('mock-key'))
				.mockResolvedValue();
			const {conflict, saver} = conflictedSaver(run);

			saver.schedule();
			await flushSaves();
			expect(getSaveStatus()).toMatchObject({
				conflicts: [conflict],
				state: 'conflict'
			});
			expect(hasUnsavedChanges()).toBe(true);

			// Neither further changes nor a general retry try again.

			saver.schedule();
			jest.advanceTimersByTime(5000);
			retrySaves();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(1);

			// The saver's own retry does, which is what resolving the conflict
			// uses.

			saver.retry();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(getSaveStatus()).toMatchObject({conflicts: [], state: 'saved'});
		});

		it('treats it as an ordinary failure if the saver has no way to resolve conflicts', async () => {
			const saver = createSaver({
				run: () => Promise.reject(new ConflictError('mock-key'))
			});

			saver.schedule();
			await flushSaves();
			expect(getSaveStatus().state).toBe('failed');
		});
	});

	it('reports the most serious state among savers', async () => {
		const conflicted = createSaver({
			conflict: () => ({
				id: 'mock-id',
				keepMine: jest.fn(),
				loadTheirs: jest.fn(),
				name: 'mock-name'
			}),
			run: () => Promise.reject(new ConflictError('mock-key'))
		});
		const signedOut = createSaver({
			run: () => Promise.reject(new SignedOutError())
		});
		const failed = createSaver({run: () => Promise.reject(new Error())});
		const fine = createSaver({run: () => Promise.resolve()});

		fine.schedule();
		await flushSaves();
		expect(getSaveStatus().state).toBe('saved');
		failed.schedule();
		expect(getSaveStatus().state).toBe('saving');
		await flushSaves();
		expect(getSaveStatus().state).toBe('failed');
		signedOut.schedule();
		await flushSaves();
		expect(getSaveStatus().state).toBe('signedOut');
		conflicted.schedule();
		await flushSaves();
		expect(getSaveStatus().state).toBe('conflict');
		conflicted.dispose();
		expect(getSaveStatus().state).toBe('signedOut');
		signedOut.dispose();
		expect(getSaveStatus().state).toBe('failed');
		failed.dispose();
		expect(getSaveStatus().state).toBe('saved');
	});

	describe('dispose()', () => {
		it('forgets pending work', async () => {
			const run = jest.fn(() => Promise.resolve());
			const saver = createSaver({run});

			saver.schedule();
			saver.dispose();
			expect(hasUnsavedChanges()).toBe(false);
			jest.advanceTimersByTime(5000);
			await flushSaves();
			saver.schedule();
			saver.retry();
			jest.advanceTimersByTime(5000);
			expect(run).not.toHaveBeenCalled();
			expect(getSaveStatus().state).toBe('idle');
		});

		it("ignores the outcome of a run that's in progress", async () => {
			const first = deferred();
			const saver = createSaver({run: () => first.promise});

			saver.schedule();
			jest.advanceTimersByTime(1000);
			saver.dispose();
			first.reject(new Error('mock-error'));
			await first.promise.catch(() => {});
			await Promise.resolve();
			expect(getSaveStatus().state).toBe('idle');
		});
	});

	describe("when a run can't reach online storage", () => {
		const offline = () => Promise.reject(new OfflineError('mock-error'));

		it('reports that changes are waiting for a connection', async () => {
			const saver = createSaver({run: offline});

			saver.schedule();
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');
			expect(hasUnsavedChanges()).toBe(true);
			expect(console.warn).not.toHaveBeenCalled();
		});

		it("doesn't keep trying on every change while there's no connection", async () => {
			const run = jest.fn<Promise<void>, []>(offline);
			const saver = createSaver({run});

			saver.schedule();
			await flushSaves();
			connectionLost();
			saver.schedule();
			jest.advanceTimersByTime(60000);
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(1);
			expect(getSaveStatus().state).toBe('offline');
			expect(hasUnsavedChanges()).toBe(true);
		});

		it('saves once asked to try again, including changes made meanwhile', async () => {
			const run = jest.fn<Promise<void>, []>(offline);
			const saver = createSaver({run});

			saver.schedule();
			await flushSaves();
			connectionLost();
			saver.schedule();
			run.mockImplementation(() => Promise.resolve());
			retrySaves();
			await flushSaves();
			expect(run).toHaveBeenCalledTimes(2);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('takes second place to a conflict, being signed out, or a failure', async () => {
			createSaver({run: offline}).schedule();
			await flushSaves();
			expect(getSaveStatus().state).toBe('offline');

			const failing = createSaver({run: () => Promise.reject(new Error())});

			failing.schedule();
			await flushSaves();
			expect(getSaveStatus().state).toBe('failed');
		});
	});

	describe('the connection in the save status', () => {
		it("is taken to be there until we find out it isn't", async () => {
			createSaver({run: jest.fn()});
			expect(getSaveStatus().connected).toBe(true);
			connectionLost();
			expect(getSaveStatus().connected).toBe(false);
			expect(getSaveStatus().state).toBe('idle');
		});

		it('tells listeners when it comes and goes', async () => {
			const listener = jest.fn();

			createSaver({run: jest.fn()});
			subscribeToSaveStatus(listener);
			connectionLost();
			expect(listener.mock.calls).toEqual([
				[expect.objectContaining({connected: false})]
			]);
			(globalThis as any).fetch = jest.fn(async () => ({status: 204}));
			await checkConnection();
			expect(listener.mock.calls[1]).toEqual([
				expect.objectContaining({connected: true})
			]);
		});
	});

	describe('setUpdateAvailable()', () => {
		it('records whether online storage has something newer', () => {
			const listener = jest.fn();

			expect(getSaveStatus().updateAvailable).toBe(false);
			subscribeToSaveStatus(listener);
			setUpdateAvailable(true);
			expect(getSaveStatus().updateAvailable).toBe(true);
			expect(listener).toHaveBeenCalledTimes(1);
			setUpdateAvailable(true);
			expect(listener).toHaveBeenCalledTimes(1);
		});
	});

	describe('subscribeToSaveStatus()', () => {
		it('calls the listener when the status changes, until unsubscribed', async () => {
			const listener = jest.fn();
			const unsubscribe = subscribeToSaveStatus(listener);
			const saver = createSaver({run: () => Promise.resolve()});

			expect(listener).not.toHaveBeenCalled();
			saver.schedule();
			expect(listener.mock.calls).toEqual([
				[expect.objectContaining({conflicts: [], state: 'saving'})]
			]);

			// Nothing changes as far as listeners are concerned.

			saver.schedule();
			expect(listener).toHaveBeenCalledTimes(1);
			await flushSaves();
			expect(listener.mock.calls[1]).toEqual([
				expect.objectContaining({conflicts: [], state: 'saved'})
			]);
			expect(listener).toHaveBeenCalledTimes(2);
			unsubscribe();
			saver.schedule();
			expect(listener).toHaveBeenCalledTimes(2);
		});
	});

	describe('useSaveStatus()', () => {
		it('returns the current status and updates as it changes', async () => {
			const saver = createSaver({run: () => Promise.resolve()});
			const {result} = renderHook(() => useSaveStatus());

			expect(result.current.state).toBe('idle');
			act(() => saver.schedule());
			expect(result.current.state).toBe('saving');
			await act(() => flushSaves());
			expect(result.current.state).toBe('saved');
		});
	});
});
