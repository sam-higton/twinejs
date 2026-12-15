import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {RouteToolbar} from '../../../components/route-toolbar';
import {AppActions, BuildActions} from '../../../route-actions';
import {Story} from '../../../store/stories';
import {Point} from '../../../util/geometry';
import {PassageActions} from './passage/passage-actions';
import {StoryActions} from './story/story-actions';
import {UndoRedoButtons} from './undo-redo-buttons';
import {ZoomButtons} from './zoom-buttons';

export interface StoryEditToolbarProps {
	/**
	 * Position of the tab that's selected to begin with.
	 */
	defaultTabIndex?: number;
	getCenter: () => Point;
	onOpenFuzzyFinder: () => void;
	/**
	 * Called with the position of a tab when the user selects it.
	 */
	onSelectTab?: (index: number) => void;
	story: Story;
}

export const StoryEditToolbar: React.FC<StoryEditToolbarProps> = props => {
	const {defaultTabIndex, getCenter, onOpenFuzzyFinder, onSelectTab, story} =
		props;
	const {t} = useTranslation();

	return (
		<RouteToolbar
			defaultTabIndex={defaultTabIndex}
			onSelectTab={onSelectTab}
			pinnedControls={
				<>
					<ZoomButtons story={story} />
					<UndoRedoButtons />
				</>
			}
			tabs={{
				[t('common.passage')]: (
					<PassageActions
						getCenter={getCenter}
						onOpenFuzzyFinder={onOpenFuzzyFinder}
						story={story}
					/>
				),
				[t('common.story')]: <StoryActions story={story} />,
				[t('common.build')]: <BuildActions story={story} />,
				[t('common.appName')]: <AppActions />
			}}
		/>
	);
};
