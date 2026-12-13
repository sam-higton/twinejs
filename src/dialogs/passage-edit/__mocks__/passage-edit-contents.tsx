import * as React from 'react';
import {PassageEditContentsProps} from '../passage-edit-contents';

export const PassageEditContents: React.FC<PassageEditContentsProps> = ({
	disabled,
	passageId,
	storyId
}) => (
	<div
		data-disabled={disabled}
		data-testid={`mock-passage-edit-contents-${storyId}-${passageId}`}
	/>
);
