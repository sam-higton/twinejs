import {getObject, putObject} from './client';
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
 * Manages a JSON file in online storage that this app is the only writer of in
 * practice, like preferences. If two computers do change it at once, the last
 * one to save wins.
 */
export function createJsonFile(key: string): JsonFile {
	let saver: Saver | undefined;
	let storedBody: string | undefined;
	let pendingBody: string | undefined;

	return {
		async load() {
			const object = await getObject(key);

			if (!object) {
				return;
			}

			storedBody = object.body;

			try {
				return JSON.parse(object.body);
			} catch (error) {
				console.warn(`"${key}" in online storage isn't valid JSON, ignoring`);
				return;
			}
		},

		save(value) {
			pendingBody = JSON.stringify(value, null, '\t') + '\n';

			if (!saver) {
				saver = createSaver({
					async run() {
						const body = pendingBody;

						if (body === undefined || body === storedBody) {
							return;
						}

						await putObject(key, body, {contentType: 'application/json'});
						storedBody = body;
					}
				});
			}

			// If there's nothing to do, don't make it look like we're saving.

			if (pendingBody === storedBody && !saver.hasUnsavedChanges()) {
				return;
			}

			saver.schedule();
		}
	};
}
