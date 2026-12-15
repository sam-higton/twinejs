import {
	IconBroadcast,
	IconCheck,
	IconCopy,
	IconEyeglass,
	IconFileText,
	IconPlayerPlay,
	IconTool,
	IconWorldOff,
	IconWorldUpload,
	IconX
} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next/';
import {ButtonBar} from '../components/container/button-bar';
import {CardContent} from '../components/container/card';
import {CardButton} from '../components/control/card-button';
import {IconButton} from '../components/control/icon-button';
import {IconFileTwee} from '../components/image/icon';
import {LivePreviewDialog, useDialogsContext} from '../dialogs';
import {storyFileName} from '../electron/shared';
import {
	AddressInUseError,
	SitePublication
} from '../store/persistence/remote/site-publishing';
import {Story} from '../store/stories';
import {usePublishing} from '../store/use-publishing';
import {useSitePublishing} from '../store/use-site-publishing';
import {useStoryLaunch} from '../store/use-story-launch';
import {copyText} from '../util/copy-text';
import {saveHtml, saveTwee} from '../util/save-file';
import {storyToTwee} from '../util/twee';

export interface BuildActionsProps {
	story?: Story;
}

export const BuildActions: React.FC<BuildActionsProps> = ({story}) => {
	const {publishStory} = usePublishing();
	const [playError, setPlayError] = React.useState<Error>();
	const [proofError, setProofError] = React.useState<Error>();
	const [publishError, setPublishError] = React.useState<Error>();
	const [testError, setTestError] = React.useState<Error>();
	const [siteError, setSiteError] = React.useState<Error>();
	const [siteResult, setSiteResult] = React.useState<SitePublication>();
	const [siteCopied, setSiteCopied] = React.useState(false);
	const [unpublishError, setUnpublishError] = React.useState<Error>();
	const sitePublishing = useSitePublishing(story);
	const {playStory, proofStory, testStory} = useStoryLaunch();
	const {dialogs, dispatch: dialogsDispatch} = useDialogsContext();
	const {t} = useTranslation();
	const livePreviewIndex = dialogs.findIndex(
		dialog =>
			dialog.component === LivePreviewDialog &&
			dialog.props?.storyId === story?.id
	);

	function resetErrors() {
		setPlayError(undefined);
		setProofError(undefined);
		setPublishError(undefined);
		setTestError(undefined);
		setSiteError(undefined);
		setSiteResult(undefined);
		setSiteCopied(false);
		setUnpublishError(undefined);
	}

	async function handlePlay() {
		if (!story) {
			throw new Error('No story provided to publish');
		}

		resetErrors();

		try {
			await playStory(story.id);
		} catch (error) {
			setPlayError(error as Error);
		}
	}

	async function handleProof() {
		if (!story) {
			throw new Error('No story provided to publish');
		}

		resetErrors();

		try {
			await proofStory(story.id);
		} catch (error) {
			setProofError(error as Error);
		}
	}

	async function handlePublishFile() {
		if (!story) {
			throw new Error('No story provided to publish');
		}

		resetErrors();

		try {
			saveHtml(await publishStory(story.id), storyFileName(story));
		} catch (error) {
			setPublishError(error as Error);
		}
	}

	async function handlePublishSite() {
		if (!story) {
			throw new Error('No story provided to publish');
		}

		resetErrors();

		try {
			setSiteResult(await sitePublishing.publish(await publishStory(story.id)));
		} catch (error) {
			setSiteError(error as Error);
		}
	}

	async function handleUnpublish() {
		resetErrors();

		try {
			await sitePublishing.unpublish();
		} catch (error) {
			setUnpublishError(error as Error);
		}
	}

	async function handleCopySiteAddress() {
		if (!siteResult) {
			return;
		}

		try {
			await copyText(siteResult.url);
			setSiteCopied(true);
		} catch (error) {
			// The address is on screen as a link, which can be copied by hand.
		}
	}

	async function handleTest() {
		if (!story) {
			throw new Error('No story provided to publish');
		}

		resetErrors();

		try {
			await testStory(story.id);
		} catch (error) {
			setTestError(error as Error);
		}
	}

	function handleToggleLivePreview() {
		if (!story) {
			throw new Error('No story provided to preview');
		}

		if (livePreviewIndex !== -1) {
			dialogsDispatch({type: 'removeDialog', index: livePreviewIndex});
		} else {
			dialogsDispatch({
				type: 'addDialog',
				component: LivePreviewDialog,
				props: {storyId: story.id}
			});
		}
	}

	function siteErrorMessage(error: Error) {
		return error instanceof AddressInUseError
			? t('routeActions.build.addressInUse', {address: error.address})
			: error.message;
	}

	function handleExportAsTwee() {
		if (!story) {
			throw new Error('No story provided to export');
		}

		saveTwee(storyToTwee(story), storyFileName(story, '.twee'));
	}

	return (
		<ButtonBar>
			<CardButton
				ariaLabel={testError?.message ?? ''}
				disabled={!story}
				icon={<IconTool />}
				label={t('routeActions.build.test')}
				onChangeOpen={() => setTestError(undefined)}
				onClick={handleTest}
				open={!!testError}
			>
				<CardContent>
					<p>{testError?.message}</p>
					<IconButton
						icon={<IconX />}
						label={t('common.close')}
						onClick={() => setTestError(undefined)}
						variant="primary"
					/>
				</CardContent>
			</CardButton>
			<CardButton
				ariaLabel={playError?.message ?? ''}
				disabled={!story}
				icon={<IconPlayerPlay />}
				label={t('routeActions.build.play')}
				onChangeOpen={() => setPlayError(undefined)}
				onClick={handlePlay}
				open={!!playError}
			>
				<CardContent>
					<p>{playError?.message}</p>
					<IconButton
						icon={<IconX />}
						label={t('common.close')}
						onClick={() => setPlayError(undefined)}
						variant="primary"
					/>
				</CardContent>
			</CardButton>
			<IconButton
				disabled={!story}
				icon={<IconBroadcast />}
				label={t('routeActions.build.livePreview')}
				onClick={handleToggleLivePreview}
				selectable
				selected={livePreviewIndex !== -1}
			/>
			<CardButton
				ariaLabel={proofError?.message ?? ''}
				disabled={!story}
				icon={<IconEyeglass />}
				label={t('routeActions.build.proof')}
				onChangeOpen={() => setProofError(undefined)}
				onClick={handleProof}
				open={!!proofError}
			>
				<CardContent>
					<p>{proofError?.message}</p>
					<IconButton
						icon={<IconX />}
						label={t('common.close')}
						onClick={() => setProofError(undefined)}
						variant="primary"
					/>
				</CardContent>
			</CardButton>
			<CardButton
				ariaLabel={publishError?.message ?? ''}
				disabled={!story}
				icon={<IconFileText />}
				label={t('routeActions.build.publishToFile')}
				onChangeOpen={() => setPublishError(undefined)}
				onClick={handlePublishFile}
				open={!!publishError}
			>
				<CardContent>
					<p>{publishError?.message}</p>
					<IconButton
						icon={<IconX />}
						label={t('common.close')}
						onClick={() => setPublishError(undefined)}
						variant="primary"
					/>
				</CardContent>
			</CardButton>
			<IconButton
				disabled={!story}
				icon={<IconFileTwee />}
				label={t('routeActions.build.exportAsTwee')}
				onClick={handleExportAsTwee}
			/>
			{sitePublishing.available && (
				<>
					<CardButton
						ariaLabel={
							siteError
								? siteErrorMessage(siteError)
								: t('routeActions.build.publishedToSite')
						}
						disabled={!story || sitePublishing.busy}
						icon={<IconWorldUpload />}
						label={t('routeActions.build.publishToSite')}
						onChangeOpen={() => {
							setSiteError(undefined);
							setSiteResult(undefined);
						}}
						onClick={handlePublishSite}
						open={!!siteError || !!siteResult}
					>
						<CardContent>
							{siteError && <p>{siteErrorMessage(siteError)}</p>}
							{siteResult && (
								<>
									<p>{t('routeActions.build.publishedToSite')}</p>
									<p>
										<a
											href={siteResult.url}
											rel="noopener noreferrer"
											target="_blank"
										>
											{siteResult.url}
										</a>
									</p>
								</>
							)}
							<ButtonBar>
								{siteResult && (
									<IconButton
										icon={siteCopied ? <IconCheck /> : <IconCopy />}
										label={
											siteCopied
												? t('routeActions.build.addressCopied')
												: t('routeActions.build.copyAddress')
										}
										onClick={handleCopySiteAddress}
										variant="primary"
									/>
								)}
								<IconButton
									icon={<IconX />}
									label={t('common.close')}
									onClick={() => {
										setSiteError(undefined);
										setSiteResult(undefined);
									}}
									variant={siteResult ? 'secondary' : 'primary'}
								/>
							</ButtonBar>
						</CardContent>
					</CardButton>
					<CardButton
						ariaLabel={unpublishError?.message ?? ''}
						disabled={
							!story || sitePublishing.busy || !sitePublishing.publication
						}
						icon={<IconWorldOff />}
						label={t('routeActions.build.unpublish')}
						onChangeOpen={() => setUnpublishError(undefined)}
						onClick={handleUnpublish}
						open={!!unpublishError}
					>
						<CardContent>
							<p>{unpublishError?.message}</p>
							<IconButton
								icon={<IconX />}
								label={t('common.close')}
								onClick={() => setUnpublishError(undefined)}
								variant="primary"
							/>
						</CardContent>
					</CardButton>
				</>
			)}
		</ButtonBar>
	);
};
