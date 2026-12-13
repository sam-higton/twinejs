import classNames from 'classnames';
import * as React from 'react';

export interface LivePreviewFramesProps {
	/**
	 * HTML to show. Whenever this changes, the preview reloads.
	 */
	html: string;
	/**
	 * Changing this value reloads the preview even if the HTML is the same.
	 */
	reloadKey?: number;
	/**
	 * Accessible name for the preview.
	 */
	title: string;
}

interface Frame {
	html: string;
	key: number;
	loaded: boolean;
}

// What a story is allowed to do in a preview. The crucial thing here is what's
// missing, `allow-same-origin`: the story runs in an origin of its own, so its
// code can't touch the editor, the user's library, or anything else the app
// has access to.

const sandbox = [
	'allow-downloads',
	'allow-forms',
	'allow-modals',
	'allow-pointer-lock',
	'allow-popups',
	'allow-scripts'
].join(' ');

/**
 * Shows story HTML in a sandboxed frame. When the HTML changes, the new
 * version loads in a second, hidden frame and replaces the visible one once
 * it's ready. That way, the preview doesn't flash blank on every edit.
 */
export const LivePreviewFrames: React.FC<LivePreviewFramesProps> = props => {
	const {html, reloadKey, title} = props;
	const [frames, setFrames] = React.useState<Frame[]>([]);
	const nextKey = React.useRef(0);

	React.useEffect(() => {
		// Keep the frame that's currently visible, if there is one, and throw away
		// any other that was still loading--it's now out of date.

		setFrames(frames => [
			...frames.filter(frame => frame.loaded).slice(-1),
			{html, key: nextKey.current++, loaded: false}
		]);
	}, [html, reloadKey]);

	function handleLoad(key: number) {
		setFrames(frames =>
			frames
				.filter(frame => frame.key >= key)
				.map(frame => (frame.key === key ? {...frame, loaded: true} : frame))
		);
	}

	return (
		<div className="live-preview-frames">
			{frames.map(frame => (
				<iframe
					aria-hidden={!frame.loaded}
					className={classNames({loading: !frame.loaded})}
					key={frame.key}
					onLoad={() => handleLoad(frame.key)}
					sandbox={sandbox}
					srcDoc={frame.html}
					title={title}
				/>
			))}
		</div>
	);
};
