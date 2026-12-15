import classNames from 'classnames';
import * as React from 'react';
import {parsePreviewStorageMessage, PreviewStorage} from '../../util/preview';

export interface LivePreviewFramesProps {
	/**
	 * HTML to show. Whenever this changes, the preview reloads.
	 */
	html: string;
	/**
	 * Called when the story in the preview changes what it's keeping in
	 * storage, with everything that's now there. Handing this back to the next
	 * preview, using `withPreviewStorage()`, lets the story pick up where it
	 * left off.
	 */
	onStorageChange?: (storage: PreviewStorage) => void;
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
	const {html, onStorageChange, reloadKey, title} = props;
	const [frames, setFrames] = React.useState<Frame[]>([]);
	const nextKey = React.useRef(0);
	const container = React.useRef<HTMLDivElement>(null);
	const latestOnStorageChange = React.useRef(onStorageChange);

	latestOnStorageChange.current = onStorageChange;

	// Listen for what the story reports about its storage. Only the newest
	// frame is listened to, even while it's still loading: it was given what
	// the frame it's replacing had stored, and that frame is on its way out.
	// Messages from anywhere else aren't ours.

	React.useEffect(() => {
		function handleMessage(event: MessageEvent) {
			const iframes = container.current?.querySelectorAll('iframe');
			const newest = iframes?.[iframes.length - 1];

			if (!newest || !event.source || event.source !== newest.contentWindow) {
				return;
			}

			const storage = parsePreviewStorageMessage(event.data);

			if (storage) {
				latestOnStorageChange.current?.(storage);
			}
		}

		window.addEventListener('message', handleMessage);
		return () => window.removeEventListener('message', handleMessage);
	}, []);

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
		<div className="live-preview-frames" ref={container}>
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
