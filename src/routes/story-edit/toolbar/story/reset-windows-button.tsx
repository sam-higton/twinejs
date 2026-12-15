import {IconLayoutBoard} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {IconButton} from '../../../../components/control/icon-button';
import {WindowStateContext} from '../../../../components/container/window-card';

/**
 * Puts every window back where it first appears and forgets where they'd
 * been moved to. This is for when windows have ended up somewhere awkward,
 * like after moving to a smaller screen. It does nothing if windows aren't
 * being remembered.
 */
export const ResetWindowsButton: React.FC = () => {
	const windows = React.useContext(WindowStateContext);
	const {t} = useTranslation();

	return (
		<IconButton
			disabled={!windows}
			icon={<IconLayoutBoard />}
			label={t('routes.storyEdit.toolbar.resetWindows')}
			onClick={() => windows?.reset()}
		/>
	);
};
