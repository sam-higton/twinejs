import * as React from 'react';
import {getAppInfo} from '../util/app-info';
import {addPreviewSupport, storyForPreview} from '../util/preview';
import {publishStoryWithFormat} from '../util/publish';
import {Story} from './stories';
import {
	formatWithNameAndVersion,
	loadFormatProperties,
	useStoryFormatsContext
} from './story-formats';

export interface UseLivePreviewOptions {
	/**
	 * How long to wait after a change, in milliseconds, before publishing again.
	 * This is so that a burst of changes only causes one update.
	 */
	delay?: number;
	/**
	 * ID of the passage to start the story at. If omitted, or if the passage
	 * doesn't exist in the story, the story's own start passage is used.
	 */
	startId?: string;
	/**
	 * Ask the story format to show its test tools, the way testing a story
	 * does? What these are, if anything, is up to the story format.
	 */
	testTools?: boolean;
}

export interface UseLivePreviewResult {
	/**
	 * Set if the story couldn't be published. If this is set while `html` is
	 * too, then `html` is out of date.
	 */
	error?: Error;
	/**
	 * HTML of the most recent successful publish of the story. This is undefined
	 * until the first one finishes.
	 */
	html?: string;
}

/**
 * Publishes a story for previewing inside the app, and keeps doing so as the
 * story changes. The HTML returned only changes when the story would play
 * differently--changes that only affect how it looks in the editor are
 * ignored.
 */
export function useLivePreview(
	story: Story,
	{delay = 200, startId, testTools = false}: UseLivePreviewOptions = {}
): UseLivePreviewResult {
	const {dispatch, formats} = useStoryFormatsContext();
	const [result, setResult] = React.useState<UseLivePreviewResult>({});

	// Only wait if we've previously published something. The first preview
	// should appear as soon as it can.

	const published = React.useRef(false);

	React.useEffect(() => {
		let cancelled = false;

		async function publish() {
			try {
				const format = formatWithNameAndVersion(
					formats,
					story.storyFormat,
					story.storyFormatVersion
				);
				const properties = await loadFormatProperties(format)(dispatch);

				if (!properties) {
					throw new Error(`Couldn't load story format properties`);
				}

				const html = addPreviewSupport(
					publishStoryWithFormat(
						storyForPreview(story),
						properties.source,
						getAppInfo(),
						{
							formatOptions: testTools ? 'debug' : undefined,
							startId: story.passages.some(passage => passage.id === startId)
								? startId
								: undefined
						}
					)
				);

				if (!cancelled) {
					published.current = true;
					setResult(current =>
						current.html === html && !current.error ? current : {html}
					);
				}
			} catch (error) {
				if (!cancelled) {
					setResult(current => ({error: error as Error, html: current.html}));
				}
			}
		}

		const timeout = window.setTimeout(publish, published.current ? delay : 0);

		return () => {
			cancelled = true;
			window.clearTimeout(timeout);
		};
	}, [delay, dispatch, formats, startId, story, testTools]);

	return result;
}
