import * as React from 'react';
import {ButtonBar} from '../../../../components/container/button-bar';
import {RenameStoryButton} from '../../../../components/story/rename-story-button';
import {Story, updateStory, useStoriesContext} from '../../../../store/stories';
import {isRemoteStorage} from '../../../../util/storage-mode';
import {DetailsButton} from './details-button';
import {FindReplaceButton} from './find-replace-button';
import {JavaScriptButton} from './javascript-button';
import {PassageTagsButton} from './passage-tags-button';
import {ResetWindowsButton} from './reset-windows-button';
import {ResourcesButton} from './resources-button';
import {StylesheetButton} from './stylesheet-button';

export interface StoryActionsProps {
	story: Story;
}

export const StoryActions: React.FC<StoryActionsProps> = props => {
	const {dispatch, stories} = useStoriesContext();
	const {story} = props;

	return (
		<ButtonBar>
			<FindReplaceButton story={story} />
			<RenameStoryButton
				existingStories={stories}
				onRename={name => dispatch(updateStory(stories, story, {name}))}
				story={story}
			/>
			<DetailsButton story={story} />
			<PassageTagsButton story={story} />
			<JavaScriptButton story={story} />
			<StylesheetButton story={story} />
			{/* Resources are kept in online storage, so need a copy of the app that uses it. */}
			{isRemoteStorage() && <ResourcesButton story={story} />}
			<ResetWindowsButton />
		</ButtonBar>
	);
};
