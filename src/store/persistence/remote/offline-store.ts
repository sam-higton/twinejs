// A copy of what's in online storage, kept in this browser so that the app
// can be used without a connection. It holds the last version of everything
// we saw online, and any changes that haven't been saved there yet.
//
// This is a plain key-value store. What's kept under each key is up to the
// modules that use it: see stories/story-files.ts, stories/library.ts and
// json-file.ts.

export interface OfflineStore {
	/**
	 * Removes everything.
	 */
	clear: () => Promise<void>;
	delete: (key: string) => Promise<void>;
	/**
	 * Resolves to every key that starts with a prefix, and its value.
	 */
	entries: <T>(prefix: string) => Promise<[string, T][]>;
	get: <T>(key: string) => Promise<T | undefined>;
	/**
	 * Does what's kept here outlast this page? If not, changes made while
	 * offline are lost when the page is closed.
	 */
	persistent: () => boolean;
	set: (key: string, value: unknown) => Promise<void>;
}

const databaseName = 'twine-offline';
const objectStoreName = 'entries';
const metaKey = 'meta';

/**
 * Creates a store that only lasts as long as the page does. This is what's
 * used when the browser has nowhere better to keep things, and in tests.
 */
export function createMemoryStore(): OfflineStore {
	const values = new Map<string, unknown>();

	return {
		async clear() {
			values.clear();
		},
		async delete(key) {
			values.delete(key);
		},
		async entries<T>(prefix: string) {
			return Array.from(values)
				.filter(([key]) => key.startsWith(prefix))
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) as [string, T][];
		},
		async get<T>(key: string) {
			return values.get(key) as T | undefined;
		},
		persistent: () => false,
		async set(key, value) {
			values.set(key, value);
		}
	};
}

/**
 * Creates a store kept in the browser's IndexedDB. Nothing here rejects: if
 * the database can't be used, reads find nothing, writes are dropped, and
 * the store stops calling itself persistent.
 */
export function createIndexedDbStore(factory: IDBFactory): OfflineStore {
	let database: Promise<IDBDatabase> | undefined;
	let working = true;

	function open() {
		if (!database) {
			database = new Promise<IDBDatabase>((resolve, reject) => {
				const request = factory.open(databaseName, 1);

				request.onupgradeneeded = () => {
					if (!request.result.objectStoreNames.contains(objectStoreName)) {
						request.result.createObjectStore(objectStoreName);
					}
				};
				request.onsuccess = () => {
					// If another tab needs to change the database's structure, get
					// out of its way. We'll reopen it when we next need it.

					request.result.onversionchange = () => {
						request.result.close();
						database = undefined;
					};
					resolve(request.result);
				};
				request.onerror = () => reject(request.error);
				request.onblocked = () => reject(new Error('The database is blocked.'));
			});
			database.catch(() => (database = undefined));
		}

		return database;
	}

	async function run<T>(
		mode: IDBTransactionMode,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		task: (store: IDBObjectStore) => IDBRequest<any> | void,
		fallback: T
	): Promise<T> {
		try {
			const db = await open();

			return await new Promise<T>((resolve, reject) => {
				const transaction = db.transaction(objectStoreName, mode);
				const request = task(transaction.objectStore(objectStoreName));

				transaction.oncomplete = () =>
					resolve(request ? request.result : fallback);
				transaction.onerror = () => reject(transaction.error);
				transaction.onabort = () => reject(transaction.error);
			});
		} catch (error) {
			if (working) {
				console.warn("Couldn't use the offline copy in this browser", error);
			}

			working = false;
			return fallback;
		}
	}

	// Every key that starts with a prefix sorts between the prefix itself and
	// the prefix followed by the highest possible character.

	const range = (prefix: string) =>
		IDBKeyRange.bound(prefix, prefix + '\uffff');

	return {
		async clear() {
			await run<void>('readwrite', store => void store.clear(), undefined);
		},
		async delete(key) {
			await run<void>('readwrite', store => void store.delete(key), undefined);
		},
		async entries<T>(prefix: string) {
			// Both of these come back in key order, so they line up.

			const [keys, values] = await Promise.all([
				run<IDBValidKey[]>(
					'readonly',
					store => store.getAllKeys(range(prefix)),
					[]
				),
				run<T[]>('readonly', store => store.getAll(range(prefix)), [])
			]);

			if (keys.length !== values.length) {
				return [];
			}

			return keys.map((key, index) => [String(key), values[index]]);
		},
		async get<T>(key: string) {
			return await run<T | undefined>(
				'readonly',
				store => store.get(key),
				undefined
			);
		},
		persistent: () => working,
		async set(key, value) {
			await run<void>(
				'readwrite',
				store => void store.put(value, key),
				undefined
			);
		}
	};
}

/**
 * Is this tab one that only shows a story--playing, testing or proofing
 * it--as opposed to the editor? These tabs read the offline copy, so that
 * they show changes that haven't been saved online yet, but leave keeping it
 * up to date and saving those changes to the tab that made them.
 */
export function isViewerTab() {
	return /^#\/stories\/[^/]+\/(play|proof|test)(\/|$)/.test(
		window.location.hash
	);
}

/**
 * Wraps a store so that nothing can be changed through it.
 */
function readOnly(store: OfflineStore): OfflineStore {
	return {
		...store,
		async clear() {},
		async delete() {},
		async set() {}
	};
}

let current: OfflineStore | undefined;

/**
 * Returns the offline copy kept in this browser.
 */
export function offlineStore(): OfflineStore {
	if (!current) {
		let store: OfflineStore;

		try {
			store =
				typeof indexedDB !== 'undefined' && indexedDB
					? createIndexedDbStore(indexedDB)
					: createMemoryStore();
		} catch (error) {
			// Some browsers throw on even mentioning indexedDB in a private window.

			store = createMemoryStore();
		}

		current = isViewerTab() ? readOnly(store) : store;
	}

	return current;
}

/**
 * Replaces the offline copy. This is for tests; passing undefined goes back
 * to the default.
 */
export function setOfflineStore(store?: OfflineStore) {
	current = store;
}

/**
 * Has everything been loaded from online storage into the offline copy at
 * least once? If not, there's nothing to work from without a connection.
 */
export async function hasOfflineCopy() {
	return (await offlineStore().get(metaKey)) !== undefined;
}

/**
 * Records that the offline copy now holds everything in online storage.
 */
export async function markOfflineCopyComplete() {
	await offlineStore().set(metaKey, {loadedAt: new Date().toISOString()});
}
