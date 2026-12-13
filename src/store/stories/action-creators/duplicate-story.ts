import {v4 as uuid} from '@lukeed/uuid';
import {CreateStoryAction, Story} from '../stories.types';
import {unusedName} from '../../../util/unused-name';
import {remoteStoryId} from '../../persistence/remote/stories/ids';
import {isRemoteStorage} from '../../../util/storage-mode';

/**
 * Creates a duplicate of an existing story.
 */
export function duplicateStory(
	story: Story,
	stories: Story[]
): CreateStoryAction {
	let id = uuid();
	let ifid: string | undefined;

	if (isRemoteStorage()) {
		// See the comment in create-story.ts.

		ifid = uuid();
		id = remoteStoryId({ifid});
	}

	const duplicatedPassages = story.passages.map(passage => ({
		...passage,
		id: uuid(),
		story: id
	}));
	const originalStartPassage = story.passages.find(
		({id}) => id === story.startPassage
	);

	return {
		type: 'createStory',
		props: {
			...story,
			id,
			ifid: ifid ?? uuid(),
			name: unusedName(
				story.name,
				stories.map(story => story.name)
			),
			passages: duplicatedPassages,
			startPassage: originalStartPassage
				? duplicatedPassages.find(
						({name}) => name === originalStartPassage.name
					)?.id
				: undefined
		}
	};
}
