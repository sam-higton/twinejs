import * as React from 'react';
import {LivePreviewFramesProps} from '../live-preview-frames';

export const LivePreviewFrames: React.FC<LivePreviewFramesProps> = ({
	html,
	reloadKey,
	title
}) => (
	<div
		data-testid="mock-live-preview-frames"
		data-html={html}
		data-reload-key={reloadKey}
		data-title={title}
	/>
);
