import {IconPaperclip} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {IconButton} from '../../../../components/control/icon-button';
import {StoryResourcesDialog, useDialogsContext} from '../../../../dialogs';
import {Story} from '../../../../store/stories';

export interface ResourcesButtonProps {
	story: Story;
}

/**
 * Shows or hides the window listing a story's resources.
 */
export const ResourcesButton: React.FC<ResourcesButtonProps> = props => {
	const {story} = props;
	const {dialogs, dispatch} = useDialogsContext();
	const {t} = useTranslation();
	const dialogIndex = dialogs.findIndex(
		dialog =>
			dialog.component === StoryResourcesDialog &&
			dialog.props?.storyId === story.id
	);

	function handleClick() {
		if (dialogIndex !== -1) {
			dispatch({type: 'removeDialog', index: dialogIndex});
		} else {
			dispatch({
				type: 'addDialog',
				component: StoryResourcesDialog,
				props: {storyId: story.id}
			});
		}
	}

	return (
		<IconButton
			icon={<IconPaperclip />}
			label={t('routes.storyEdit.toolbar.resources')}
			onClick={handleClick}
			selectable
			selected={dialogIndex !== -1}
		/>
	);
};
