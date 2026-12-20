import {
	IconAlertTriangle,
	IconCloud,
	IconCloudDownload,
	IconCloudOff,
	IconCloudUpload,
	IconRefresh
} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {checkConnection} from '../../store/persistence/remote/client';
import {offlineStore} from '../../store/persistence/remote/offline-store';
import {
	flushSaves,
	retrySaves,
	useSaveStatus
} from '../../store/persistence/remote/save-status';
import {openLogin, reloadApp} from '../../store/persistence/remote/session';
import {isRemoteStorage} from '../../util/storage-mode';
import {ButtonBar} from '../container/button-bar';
import {CardContent} from '../container/card';
import {CardButton} from '../control/card-button';
import {IconButton} from '../control/icon-button';
import './save-indicator.css';

const InnerSaveIndicator: React.FC = () => {
	const {conflicts, connected, state, updateAvailable} = useSaveStatus();
	const [conflictsOpen, setConflictsOpen] = React.useState(false);
	const {t} = useTranslation();

	// Show conflicts as soon as there are any, since nothing in conflict is
	// being saved until the user decides what to do.

	React.useEffect(() => setConflictsOpen(state === 'conflict'), [state]);

	let content: React.ReactNode;

	switch (state) {
		case 'idle':
		case 'saved':
			if (!connected) {
				// Everything's saved, but we can't reach online storage. The user
				// should know that changes they make now will wait.

				content = (
					<IconButton
						icon={<IconCloudOff />}
						label={t('components.saveIndicator.offline')}
						onClick={checkConnection}
					/>
				);
			} else if (updateAvailable) {
				content = (
					<IconButton
						icon={<IconRefresh />}
						label={t('components.saveIndicator.updateAvailable')}
						onClick={() => flushSaves().then(reloadApp, reloadApp)}
						variant="primary"
					/>
				);
			} else {
				content = (
					<span className="save-indicator-status">
						<IconCloud aria-hidden />
						{t('components.saveIndicator.saved')}
					</span>
				);
			}
			break;

		case 'offline':
			// Changes are waiting for a connection. They're safe in the offline
			// copy in the meantime, if the browser lets us keep one.

			content = offlineStore().persistent() ? (
				<IconButton
					icon={<IconCloudOff />}
					label={t('components.saveIndicator.offlineChanges')}
					onClick={checkConnection}
				/>
			) : (
				<IconButton
					icon={<IconCloudOff />}
					label={t('components.saveIndicator.offlineUnsaved')}
					onClick={checkConnection}
					variant="danger"
				/>
			);
			break;

		case 'saving':
			content = (
				<span className="save-indicator-status">
					<IconCloudUpload aria-hidden />
					{t('components.saveIndicator.saving')}
				</span>
			);
			break;

		case 'failed':
			content = (
				<IconButton
					icon={<IconAlertTriangle />}
					label={t('components.saveIndicator.failed')}
					onClick={retrySaves}
					variant="danger"
				/>
			);
			break;

		case 'signedOut':
			content = (
				<IconButton
					icon={<IconCloudOff />}
					label={t('components.saveIndicator.signedOut')}
					onClick={openLogin}
					variant="danger"
				/>
			);
			break;

		case 'conflict':
			content = (
				<CardButton
					ariaLabel={t('components.saveIndicator.conflict')}
					icon={<IconAlertTriangle />}
					label={t('components.saveIndicator.conflict')}
					onChangeOpen={setConflictsOpen}
					open={conflictsOpen}
					variant="danger"
				>
					{conflicts.map(conflict => (
						<CardContent key={conflict.id}>
							<p>
								{t('components.saveIndicator.conflictDetail', {
									name: conflict.name
								})}
							</p>
							<ButtonBar>
								<IconButton
									icon={<IconCloudUpload />}
									label={t('components.saveIndicator.keepMine')}
									onClick={conflict.keepMine}
									variant="primary"
								/>
								<IconButton
									icon={<IconCloudDownload />}
									label={t('components.saveIndicator.loadTheirs')}
									onClick={conflict.loadTheirs}
									variant="danger"
								/>
							</ButtonBar>
						</CardContent>
					))}
				</CardButton>
			);
			break;
	}

	return (
		<div className="save-indicator" role="status">
			{content}
		</div>
	);
};

/**
 * Shows whether changes have been saved to online storage, and lets the user
 * deal with it if they can't be. This renders nothing unless the app keeps
 * its data in online storage.
 */
export const SaveIndicator: React.FC = () =>
	isRemoteStorage() ? <InnerSaveIndicator /> : null;
