import {IconRefresh, IconTarget, IconTool} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {WindowCard, WindowLayer} from '../../components/container/window-card';
import {IconButton} from '../../components/control/icon-button';
import {ErrorMessage} from '../../components/error';
import {setPref, usePrefsContext} from '../../store/prefs';
import {storyWithId, useStoriesContext} from '../../store/stories';
import {useLivePreview} from '../../store/use-live-preview';
import {
	canMoveSugarCubeOn,
	emptyPreviewStorage,
	moveHarloweSession,
	moveSugarCubeOn,
	PreviewStorage,
	resumeHarloweSessionInDebugMode,
	withPreviewStorage
} from '../../util/preview';
import {FloatingDialogComponent, useDialogsContext} from '../context';
import {DialogComponentProps} from '../dialogs.types';
import {PassageEditStack} from '../passage-edit';
import {LivePreviewFrames} from './live-preview-frames';
import './live-preview.css';

/**
 * The ID that the live preview's window is remembered by.
 */
export const livePreviewWindowStateId = 'live-preview';

export interface LivePreviewDialogProps extends DialogComponentProps {
	storyId: string;
}

const InnerLivePreviewDialog: React.FC<LivePreviewDialogProps> = props => {
	const {onClose, storyId} = props;
	const {dialogs} = useDialogsContext();
	const {dispatch: prefsDispatch, prefs} = usePrefsContext();
	const {stories} = useStoriesContext();
	const story = storyWithId(stories, storyId);
	const [followPassage, setFollowPassage] = React.useState(true);
	const [restarts, setRestarts] = React.useState(0);
	const {t} = useTranslation();

	// The passage being edited is the first one in the story's editor stack, if
	// it's open.

	const editedPassageId: string | undefined = dialogs.find(
		dialog =>
			dialog.component === PassageEditStack && dialog.props?.storyId === storyId
	)?.props?.passageIds?.[0];
	const startId = followPassage ? editedPassageId : undefined;
	const {error, html} = useLivePreview(story, {
		startId,
		testTools: prefs.livePreviewTestTools
	});

	// Story formats keep track of where the player is, and what's happened so
	// far, in browser storage, so that reloading the page doesn't lose it. The
	// preview reloads every time the story is edited, so we hold on to what the
	// story has stored and give it to each new version of the preview. That
	// way, variables keep their values while the story is worked on.

	const storage = React.useRef<PreviewStorage>(emptyPreviewStorage());
	const [frame, setFrame] = React.useState<{html: string; key: number}>();

	// What the effect below needs to know about, but shouldn't run because of.
	// It should only run when there's something new to show.

	const latest = React.useRef({startId, story});
	const previousStartId = React.useRef<string>();

	latest.current = {startId, story};

	React.useEffect(() => {
		if (html === undefined) {
			return;
		}

		const {startId, story} = latest.current;
		const startPassage = story.passages.find(({id}) => id === startId);
		let frameHtml = html;

		if (/^harlowe$/i.test(story.storyFormat)) {
			// A story that's resuming ignores where it's been told to start. If
			// we've asked for a particular passage, move the story on to it.

			if (startPassage) {
				storage.current = moveHarloweSession(
					storage.current,
					startPassage.name
				);
			}

			frameHtml = resumeHarloweSessionInDebugMode(frameHtml);
		} else if (
			canMoveSugarCubeOn(story.storyFormat, story.storyFormatVersion)
		) {
			// The same goes for SugarCube, but it's the story itself that moves
			// on, once it's resumed.

			if (startPassage) {
				frameHtml = moveSugarCubeOn(frameHtml, startPassage.name);
			}
		} else if (startId !== previousStartId.current) {
			// We don't know how to do that with other story formats, so the story
			// has to start over when the passage it starts at changes.

			storage.current = emptyPreviewStorage();
		}

		previousStartId.current = startId;
		setFrame(frame => ({
			html: withPreviewStorage(frameHtml, storage.current),
			key: (frame?.key ?? -1) + 1
		}));
	}, [html, restarts]);

	function handleRestart() {
		storage.current = emptyPreviewStorage();
		setRestarts(value => value + 1);
	}

	return (
		<WindowLayer className="live-preview-dialog">
			<WindowCard
				className="live-preview-window"
				defaultMode="left"
				defaultRect={bounds => ({
					height: bounds.height,
					left: 0,
					top: 0,
					width: Math.min(520, bounds.width)
				})}
				headerControls={
					<>
						<IconButton
							icon={<IconTarget />}
							iconOnly
							label={t('dialogs.livePreview.followPassage')}
							onClick={() => setFollowPassage(value => !value)}
							selectable
							selected={followPassage}
							tooltipPosition="bottom"
						/>
						<IconButton
							icon={<IconTool />}
							iconOnly
							label={t('dialogs.livePreview.testTools')}
							onClick={() =>
								prefsDispatch(
									setPref('livePreviewTestTools', !prefs.livePreviewTestTools)
								)
							}
							selectable
							selected={prefs.livePreviewTestTools}
							tooltipPosition="bottom"
						/>
						<IconButton
							disabled={!html || !!error}
							icon={<IconRefresh />}
							iconOnly
							label={t('dialogs.livePreview.restart')}
							onClick={handleRestart}
							tooltipPosition="bottom"
						/>
					</>
				}
				headerLabel={t('dialogs.livePreview.title', {storyName: story.name})}
				onClose={onClose}
				stateId={livePreviewWindowStateId}
			>
				{error ? (
					<ErrorMessage>{error.message}</ErrorMessage>
				) : (
					frame !== undefined && (
						<LivePreviewFrames
							html={frame.html}
							onStorageChange={value => (storage.current = value)}
							reloadKey={frame.key}
							title={t('dialogs.livePreview.frameTitle', {
								storyName: story.name
							})}
						/>
					)
				)}
			</WindowCard>
		</WindowLayer>
	);
};

/**
 * Shows a playable version of a story in a window, which updates as the story
 * is edited.
 */
export const LivePreviewDialog: React.FC<LivePreviewDialogProps> &
	FloatingDialogComponent = props => {
	const {stories} = useStoriesContext();

	// If the story has been deleted, close ourselves.

	if (!stories.some(story => story.id === props.storyId)) {
		props.onClose();
		return null;
	}

	return <InnerLivePreviewDialog {...props} />;
};

LivePreviewDialog.floating = true;
