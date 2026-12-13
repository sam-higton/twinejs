import {IconRefresh, IconTarget, IconTool} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {WindowCard, WindowLayer} from '../../components/container/window-card';
import {IconButton} from '../../components/control/icon-button';
import {ErrorMessage} from '../../components/error';
import {setPref, usePrefsContext} from '../../store/prefs';
import {storyWithId, useStoriesContext} from '../../store/stories';
import {useLivePreview} from '../../store/use-live-preview';
import {FloatingDialogComponent, useDialogsContext} from '../context';
import {DialogComponentProps} from '../dialogs.types';
import {PassageEditStack} from '../passage-edit';
import {LivePreviewFrames} from './live-preview-frames';
import './live-preview.css';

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
	const [reloadKey, setReloadKey] = React.useState(0);
	const {t} = useTranslation();

	// The passage being edited is the first one in the story's editor stack, if
	// it's open.

	const editedPassageId: string | undefined = dialogs.find(
		dialog =>
			dialog.component === PassageEditStack && dialog.props?.storyId === storyId
	)?.props?.passageIds?.[0];
	const {error, html} = useLivePreview(story, {
		startId: followPassage ? editedPassageId : undefined,
		testTools: prefs.livePreviewTestTools
	});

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
							onClick={() => setReloadKey(value => value + 1)}
							tooltipPosition="bottom"
						/>
					</>
				}
				headerLabel={t('dialogs.livePreview.title', {storyName: story.name})}
				onClose={onClose}
			>
				{error ? (
					<ErrorMessage>{error.message}</ErrorMessage>
				) : (
					html !== undefined && (
						<LivePreviewFrames
							html={html}
							reloadKey={reloadKey}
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
