import {
	createIndexedDbStore,
	createMemoryStore,
	hasOfflineCopy,
	isViewerTab,
	markOfflineCopyComplete,
	offlineStore,
	setOfflineStore
} from '../offline-store';

describe('the offline copy', () => {
	afterEach(() => {
		setOfflineStore();
		window.location.hash = '';
	});

	describe('createMemoryStore()', () => {
		it('keeps values by key', async () => {
			const store = createMemoryStore();

			expect(await store.get('a')).toBeUndefined();
			await store.set('a', {value: 1});
			expect(await store.get('a')).toEqual({value: 1});
			await store.set('a', {value: 2});
			expect(await store.get('a')).toEqual({value: 2});
			await store.delete('a');
			expect(await store.get('a')).toBeUndefined();
		});

		it('lists entries whose key starts with a prefix, in key order', async () => {
			const store = createMemoryStore();

			await store.set('story:b', 2);
			await store.set('other', 3);
			await store.set('story:a', 1);
			expect(await store.entries('story:')).toEqual([
				['story:a', 1],
				['story:b', 2]
			]);
		});

		it('removes everything when cleared', async () => {
			const store = createMemoryStore();

			await store.set('a', 1);
			await store.clear();
			expect(await store.entries('')).toEqual([]);
		});

		it("doesn't claim to outlast the page", () =>
			expect(createMemoryStore().persistent()).toBe(false));
	});

	describe('createIndexedDbStore()', () => {
		// jsdom has no IndexedDB, so what's tested here is that a database
		// that can't be used never gets in the way of the app.

		function brokenFactory() {
			return {
				open() {
					const request: any = {};

					setTimeout(() => {
						request.error = new Error('mock-error');
						request.onerror();
					}, 0);
					return request;
				}
			} as unknown as IDBFactory;
		}

		beforeEach(() => jest.spyOn(console, 'warn').mockReturnValue());

		it('reads nothing and drops writes instead of rejecting', async () => {
			const store = createIndexedDbStore(brokenFactory());

			expect(store.persistent()).toBe(true);
			expect(await store.get('a')).toBeUndefined();
			await store.set('a', 1);
			await store.delete('a');
			await store.clear();
			expect(await store.entries('')).toEqual([]);
			expect(store.persistent()).toBe(false);
			expect(console.warn).toHaveBeenCalledTimes(1);
		});
	});

	describe('isViewerTab()', () => {
		it.each([
			['#/stories/abc/play', true],
			['#/stories/abc/proof', true],
			['#/stories/abc/test', true],
			['#/stories/abc/test/def', true],
			['#/stories/abc', false],
			['#/stories/play', false],
			['#/', false],
			['', false]
		])('for a tab at %s, returns %s', (hash, expected) => {
			window.location.hash = hash;
			expect(isViewerTab()).toBe(expected);
		});
	});

	describe('offlineStore()', () => {
		it('returns the same store every time', () =>
			expect(offlineStore()).toBe(offlineStore()));

		it('returns the store set by setOfflineStore()', () => {
			const store = createMemoryStore();

			setOfflineStore(store);
			expect(offlineStore()).toBe(store);
		});

		it("doesn't let a tab that only shows a story change anything", async () => {
			window.location.hash = '#/stories/abc/play';

			const store = offlineStore();

			await store.set('a', 1);
			expect(await store.get('a')).toBeUndefined();
		});
	});

	describe('hasOfflineCopy()', () => {
		beforeEach(() => setOfflineStore(createMemoryStore()));

		it('is false until the copy has been marked complete', async () => {
			expect(await hasOfflineCopy()).toBe(false);
			await markOfflineCopyComplete();
			expect(await hasOfflineCopy()).toBe(true);
		});

		it('is false again once the copy is cleared', async () => {
			await markOfflineCopyComplete();
			await offlineStore().clear();
			expect(await hasOfflineCopy()).toBe(false);
		});
	});
});
