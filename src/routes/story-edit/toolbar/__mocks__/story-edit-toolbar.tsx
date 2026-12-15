import * as React from 'react';
import {StoryEditToolbarProps} from '../story-edit-toolbar';

export const StoryEditToolbar: React.FC<StoryEditToolbarProps> = ({
	defaultTabIndex,
	onSelectTab
}) => (
	<div
		data-testid="mock-story-edit-toolbar"
		data-default-tab-index={defaultTabIndex}
	>
		<button onClick={() => onSelectTab?.(3)}>onSelectTab</button>
	</div>
);
