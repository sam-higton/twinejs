import {v4 as uuid} from '@lukeed/uuid';
import {StoryFormatsState} from '../../../story-formats/story-formats.types';
import {handleLoadError} from '../load-error';
import {formatsFile} from './formats-file';

export async function load(): Promise<StoryFormatsState> {
	let storyFormats: unknown;

	try {
		storyFormats = await formatsFile.load();
	} catch (error) {
		return handleLoadError(error);
	}

	if (!storyFormats || !Array.isArray(storyFormats)) {
		return [];
	}

	return storyFormats
		.filter(
			data =>
				data &&
				typeof data.name === 'string' &&
				typeof data.version === 'string' &&
				typeof data.url === 'string'
		)
		.map(data => ({
			id: uuid(),
			loadState: 'unloaded',
			name: data.name,
			version: data.version,
			url: data.url,
			userAdded: !!data.userAdded
		}));
}
