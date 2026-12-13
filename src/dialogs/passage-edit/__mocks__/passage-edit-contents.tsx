import * as React from 'react';
import {PassageEditContentsProps} from '../passage-edit-contents';

export const PassageEditContents: React.FC<PassageEditContentsProps> = ({
	disabled,
	passageId,
	storyId,
	visible
}) => (
	<div
		data-disabled={disabled}
		data-visible={visible}
		data-testid={`mock-passage-edit-contents-${storyId}-${passageId}`}
	/>
);
