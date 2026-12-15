import * as React from 'react';
import {LivePreviewFramesProps} from '../live-preview-frames';

/**
 * To simulate the story changing its storage, dispatch a `mock-storage-change`
 * CustomEvent on the element this renders, with the storage as its detail.
 */
export const LivePreviewFrames: React.FC<LivePreviewFramesProps> = ({
	html,
	onStorageChange,
	reloadKey,
	title
}) => {
	const element = React.useRef<HTMLDivElement>(null);
	const latestOnStorageChange = React.useRef(onStorageChange);

	latestOnStorageChange.current = onStorageChange;

	React.useEffect(() => {
		const current = element.current;
		const listener = (event: Event) =>
			latestOnStorageChange.current?.((event as CustomEvent).detail);

		current?.addEventListener('mock-storage-change', listener);
		return () => current?.removeEventListener('mock-storage-change', listener);
	}, []);

	return (
		<div
			data-testid="mock-live-preview-frames"
			data-html={html}
			data-reload-key={reloadKey}
			data-title={title}
			ref={element}
		/>
	);
};
