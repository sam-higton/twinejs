import {
	connectionLost,
	OfflineError,
	RemoteStorageError,
	resetConnection
} from '../client';
import {loadOnline, offlineLoadTimeout} from '../offline-load';
import {
	createMemoryStore,
	markOfflineCopyComplete,
	setOfflineStore
} from '../offline-store';

describe('loadOnline()', () => {
	beforeEach(() => {
		setOfflineStore(createMemoryStore());
		resetConnection();
	});

	afterEach(() => setOfflineStore());

	describe("when there's no offline copy", () => {
		it('resolves to what the task does, giving it no time limit', async () => {
			const task = jest.fn(async () => 'mock-value');

			expect(await loadOnline(task)).toEqual({value: 'mock-value'});
			expect(task.mock.calls).toEqual([[]]);
		});

		it("rejects if online storage can't be reached", async () => {
			const error = new OfflineError('mock-error');

			await expect(loadOnline(() => Promise.reject(error))).rejects.toBe(error);
		});

		it('tries even if we already know there is no connection', async () => {
			const task = jest.fn(async () => 'mock-value');

			connectionLost();
			expect(await loadOnline(task)).toEqual({value: 'mock-value'});
		});
	});

	describe("when there's an offline copy", () => {
		beforeEach(() => markOfflineCopyComplete());

		it('resolves to what the task does, giving it a time limit', async () => {
			const task = jest.fn(async () => 'mock-value');

			expect(await loadOnline(task)).toEqual({value: 'mock-value'});
			expect(task.mock.calls).toEqual([[{timeout: offlineLoadTimeout}]]);
		});

		it("resolves to undefined if online storage can't be reached", async () =>
			expect(
				await loadOnline(() => Promise.reject(new OfflineError('mock-error')))
			).toBeUndefined());

		it("doesn't try at all if we already know there is no connection", async () => {
			const task = jest.fn(async () => 'mock-value');

			connectionLost();
			expect(await loadOnline(task)).toBeUndefined();
			expect(task).not.toHaveBeenCalled();
		});

		it('rejects if the task fails any other way', async () => {
			const error = new RemoteStorageError('mock-error', 500);

			await expect(loadOnline(() => Promise.reject(error))).rejects.toBe(error);
		});
	});
});
