import {
	IconCheck,
	IconFile,
	IconFileCode,
	IconMusic,
	IconRefresh,
	IconTrash,
	IconUpload,
	IconX
} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {WindowCard, WindowLayer} from '../../components/container/window-card';
import {ConfirmButton} from '../../components/control/confirm-button';
import {IconButton} from '../../components/control/icon-button';
import {ErrorMessage} from '../../components/error';
import {
	ResourceTooLargeError,
	StoryResource
} from '../../store/persistence/remote/resources';
import {storyWithId, useStoriesContext} from '../../store/stories';
import {useStoryResources} from '../../store/use-story-resources';
import {copyText} from '../../util/copy-text';
import {FloatingDialogComponent} from '../context';
import {DialogComponentProps} from '../dialogs.types';
import './story-resources.css';

/**
 * The ID that the resources window is remembered by.
 */
export const storyResourcesWindowStateId = 'story-resources';

export interface StoryResourcesDialogProps extends DialogComponentProps {
	storyId: string;
}

// How long a resource shows that its address was just copied.

const copiedTime = 2000;

function hasFiles(event: {dataTransfer: DataTransfer | null}) {
	return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

const ResourceThumbnail: React.FC<{resource: StoryResource}> = ({resource}) => {
	switch (resource.kind) {
		case 'image':
			return <img alt="" loading="lazy" src={resource.url} />;
		case 'audio':
			return <IconMusic />;
		case 'script':
		case 'style':
			return <IconFileCode />;
		default:
			return <IconFile />;
	}
};

const InnerStoryResourcesDialog: React.FC<
	StoryResourcesDialogProps
> = props => {
	const {onClose, storyId} = props;
	const {stories} = useStoriesContext();
	const story = storyWithId(stories, storyId);
	const {
		dismissProblems,
		loadError,
		problems,
		reload,
		remove,
		resources,
		upload,
		uploading
	} = useStoryResources(story);
	const [copied, setCopied] = React.useState<string>();
	const [copyError, setCopyError] = React.useState<string>();
	const [dragDepth, setDragDepth] = React.useState(0);
	const fileInput = React.useRef<HTMLInputElement>(null);
	const {t} = useTranslation();

	// If a file is dropped just outside this window, the browser would normally
	// leave the app to show the file instead. Someone aiming for this window
	// doesn't want that.

	React.useEffect(() => {
		const ignore = (event: DragEvent) => {
			if (hasFiles(event)) {
				event.preventDefault();
			}
		};

		window.addEventListener('dragover', ignore);
		window.addEventListener('drop', ignore);
		return () => {
			window.removeEventListener('dragover', ignore);
			window.removeEventListener('drop', ignore);
		};
	}, []);

	React.useEffect(() => {
		if (copied === undefined) {
			return;
		}

		const timeout = window.setTimeout(() => setCopied(undefined), copiedTime);

		return () => window.clearTimeout(timeout);
	}, [copied]);

	async function handleCopy(resource: StoryResource) {
		try {
			await copyText(resource.url);
			setCopyError(undefined);
			setCopied(resource.name);
		} catch (error) {
			setCopied(undefined);
			setCopyError(resource.url);
		}
	}

	function handleDragEnter(event: React.DragEvent) {
		if (hasFiles(event.nativeEvent)) {
			event.preventDefault();
			setDragDepth(value => value + 1);
		}
	}

	function handleDragOver(event: React.DragEvent) {
		if (hasFiles(event.nativeEvent)) {
			event.preventDefault();
			event.dataTransfer.dropEffect = 'copy';
		}
	}

	function handleDragLeave(event: React.DragEvent) {
		if (hasFiles(event.nativeEvent)) {
			setDragDepth(value => Math.max(value - 1, 0));
		}
	}

	function handleDrop(event: React.DragEvent) {
		if (!hasFiles(event.nativeEvent)) {
			return;
		}

		event.preventDefault();
		setDragDepth(0);
		upload(Array.from(event.dataTransfer.files));
	}

	function handleChooseFiles(event: React.ChangeEvent<HTMLInputElement>) {
		upload(Array.from(event.target.files ?? []));

		// So that choosing the same file again later counts as a change.

		event.target.value = '';
	}

	function problemMessage({error, name}: {error: Error; name: string}) {
		if (error instanceof ResourceTooLargeError) {
			return t('dialogs.storyResources.tooLarge', {name});
		}

		return t('dialogs.storyResources.problem', {
			name,
			message: error.message
		});
	}

	return (
		<WindowLayer className="story-resources-dialog">
			<WindowCard
				className="story-resources-window"
				defaultMode="floating"
				defaultRect={bounds => {
					const width = Math.min(440, bounds.width);
					const height = Math.min(520, bounds.height);

					return {
						height,
						width,
						left: Math.max(Math.round((bounds.width - width) / 2), 0),
						top: Math.max(bounds.height - height - 20, 0)
					};
				}}
				headerControls={
					<IconButton
						icon={<IconUpload />}
						iconOnly
						label={t('dialogs.storyResources.upload')}
						onClick={() => fileInput.current?.click()}
						tooltipPosition="bottom"
					/>
				}
				headerLabel={t('dialogs.storyResources.title', {
					storyName: story.name
				})}
				onClose={onClose}
				stateId={storyResourcesWindowStateId}
			>
				<div
					className={classNames('story-resources', {
						'drop-target': dragDepth > 0
					})}
					data-testid="story-resources-drop-zone"
					onDragEnter={handleDragEnter}
					onDragLeave={handleDragLeave}
					onDragOver={handleDragOver}
					onDrop={handleDrop}
				>
					<input
						aria-label={t('dialogs.storyResources.upload')}
						className="story-resources-file-input"
						multiple
						onChange={handleChooseFiles}
						ref={fileInput}
						tabIndex={-1}
						type="file"
					/>
					<p className="story-resources-explanation">
						{t('dialogs.storyResources.explanation')}
					</p>
					<div aria-live="polite" className="story-resources-status">
						{uploading > 0 && (
							<p>{t('dialogs.storyResources.uploading', {count: uploading})}</p>
						)}
						{copyError !== undefined && (
							<p>{t('dialogs.storyResources.copyFailed', {url: copyError})}</p>
						)}
					</div>
					{problems.length > 0 && (
						<ErrorMessage>
							<ul className="story-resources-problems">
								{problems.map((problem, index) => (
									<li key={index}>{problemMessage(problem)}</li>
								))}
							</ul>
							<IconButton
								icon={<IconX />}
								label={t('common.close')}
								onClick={dismissProblems}
							/>
						</ErrorMessage>
					)}
					{loadError ? (
						<ErrorMessage>
							<p>
								{t('dialogs.storyResources.loadFailed', {
									message: loadError.message
								})}
							</p>
							<IconButton
								icon={<IconRefresh />}
								label={t('dialogs.storyResources.tryAgain')}
								onClick={reload}
							/>
						</ErrorMessage>
					) : resources === undefined ? (
						<p className="story-resources-empty">
							{t('dialogs.storyResources.loading')}
						</p>
					) : resources.length === 0 ? (
						<p className="story-resources-empty">
							{t('dialogs.storyResources.none')}
						</p>
					) : (
						<ul className="story-resources-list">
							{resources.map(resource => (
								<li key={resource.name}>
									<button
										className="story-resource"
										onClick={() => handleCopy(resource)}
										title={t('dialogs.storyResources.copy', {
											name: resource.name
										})}
										type="button"
									>
										<span className="story-resource-thumbnail">
											<ResourceThumbnail resource={resource} />
										</span>
										<span className="story-resource-details">
											<span className="story-resource-name">
												{resource.name}
											</span>
											<span className="story-resource-status">
												{copied === resource.name ? (
													<>
														<IconCheck />
														{t('dialogs.storyResources.copied')}
													</>
												) : (
													resource.url
												)}
											</span>
										</span>
									</button>
									<ConfirmButton
										confirmIcon={<IconTrash />}
										confirmLabel={t('common.delete')}
										confirmVariant="danger"
										icon={<IconTrash />}
										iconOnly
										label={t('dialogs.storyResources.delete', {
											name: resource.name
										})}
										onConfirm={() => remove(resource.name)}
										prompt={t('dialogs.storyResources.deletePrompt', {
											name: resource.name
										})}
									/>
								</li>
							))}
						</ul>
					)}
					{dragDepth > 0 && (
						<div className="story-resources-drop-message">
							<IconUpload />
							{t('dialogs.storyResources.dropHere')}
						</div>
					)}
				</div>
			</WindowCard>
		</WindowLayer>
	);
};

/**
 * Shows the files--images, scripts and so on--that have been uploaded for a
 * story to use, and lets more be added. This only works in a copy of the app
 * that uses online storage.
 */
export const StoryResourcesDialog: React.FC<StoryResourcesDialogProps> &
	FloatingDialogComponent = props => {
	const {stories} = useStoriesContext();

	// If the story has been deleted, close ourselves.

	if (!stories.some(story => story.id === props.storyId)) {
		props.onClose();
		return null;
	}

	return <InnerStoryResourcesDialog {...props} />;
};

StoryResourcesDialog.floating = true;
