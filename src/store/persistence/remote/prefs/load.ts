import {PrefsState} from '../../../prefs';
import {defaults} from '../../../prefs/defaults';
import {handleLoadError} from '../load-error';
import {prefsFile} from './prefs-file';

export async function load(): Promise<Partial<PrefsState>> {
	const result: Partial<PrefsState> = {};
	const prefKeys = Object.keys(defaults());
	let prefs: unknown;

	try {
		prefs = await prefsFile.load();
	} catch (error) {
		return handleLoadError(error);
	}

	if (prefs && typeof prefs === 'object') {
		for (const key in prefs) {
			if (prefKeys.includes(key)) {
				(result as any)[key] = (prefs as any)[key];
			}
		}
	}

	return result;
}
