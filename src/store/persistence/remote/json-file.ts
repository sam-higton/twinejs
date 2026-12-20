import {getObject, putObject} from './client';
import {loadOnline} from './offline-load';
import {isViewerTab, offlineStore} from './offline-store';
import {createSaver, Saver} from './saver';

export interface JsonFile {
	/**
	 * Loads the file's contents. Resolves to undefined if the file doesn't
	 * exist, or doesn't contain JSON.
	 */
	load: () => Promise<unknown>;
	/**
	 * Saves a new value to the file soon. If the file would be identical to
	 * what's already stored, nothing happens.
	 */
	save: (value: unknown) => void;
}

/**
 * What's kept in the offline copy for a file.
 */
interface LocalJsonFile {
	/**
	 * Contents that haven't been saved online yet.
	 */
	pending?: string;
	/**
	 * Contents of the file online when we last saw it. Undefined if it didn't
	 * exist.
	 */
	stored?: string;
}

/**
 * Manages a JSON file in online storage that this app is the only writer of in
 * practice, like preferences. If two computers do change it at once, the last
 * one to save wins.
 *
 * The file is also kept in the offline copy, with any changes that haven't
 * been saved online yet, so that it can be loaded and changed without a
 * connection.
 */
export function createJsonFile(key: string): JsonFile {
	const localKey = `file:${key}`;
	let saver: Saver | undefined;
	let storedBody: string | undefined;
	let pendingBody: string | undefined;

	function remember() {
		const value: LocalJsonFile = {stored: storedBody};

		if (pendingBody !== undefined && pendingBody !== storedBody) {
			value.pending = pendingBody;
		}

		offlineStore().set(localKey, value);
	}

	function getSaver() {
		if (!saver) {
			saver = createSaver({
				async run() {
					const body = pendingBody;

					if (body === undefined || body === storedBody) {
						return;
					}

					await putObject(key, body, {contentType: 'application/json'});
					storedBody = body;
					remember();
				}
			});
		}

		return saver;
	}

	return {
		async load() {
			const local = await offlineStore().get<LocalJsonFile>(localKey);
			const online = await loadOnline(options =>
				options ? getObject(key, options) : getObject(key)
			);
			let body = online ? online.value?.body : local?.stored;

			storedBody = body;

			// Changes made here that never made it online take the place of
			// what's there, and still need to be saved.

			if (local?.pending !== undefined && local.pending !== storedBody) {
				body = pendingBody = local.pending;

				if (!isViewerTab()) {
					getSaver().schedule();
				}
			}

			remember();

			if (body === undefined) {
				return;
			}

			try {
				return JSON.parse(body);
			} catch (error) {
				console.warn(`"${key}" in online storage isn't valid JSON, ignoring`);
				return;
			}
		},

		save(value) {
			pendingBody = JSON.stringify(value, null, '\t') + '\n';

			// If there's nothing to do, don't make it look like we're saving.

			if (pendingBody === storedBody && !saver?.hasUnsavedChanges()) {
				return;
			}

			remember();
			getSaver().schedule();
		}
	};
}
