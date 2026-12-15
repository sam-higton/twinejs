import {IconHelp} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {Tab, TabList, TabPanel, Tabs} from 'react-tabs';
import {IconButton} from '../control/icon-button';
import {SaveIndicator} from '../remote-storage';
import {BackButton} from './back-button';
import './route-toolbar.css';

export interface RouteToolbarProps {
	/**
	 * Position of the tab that's selected to begin with. If it's omitted, or
	 * there's no such tab, it's the first one.
	 */
	defaultTabIndex?: number;
	helpUrl?: string;
	/**
	 * Called with the position of a tab when the user selects it.
	 */
	onSelectTab?: (index: number) => void;
	pinnedControls?: React.ReactNode;
	tabs: Record<string, React.ReactNode>;
}

export const RouteToolbar: React.FC<RouteToolbarProps> = props => {
	const {
		defaultTabIndex,
		helpUrl = 'https://twinery.org/2guide',
		onSelectTab,
		pinnedControls,
		tabs
	} = props;
	const {t} = useTranslation();
	const defaultIndex =
		defaultTabIndex !== undefined &&
		Number.isInteger(defaultTabIndex) &&
		defaultTabIndex >= 0 &&
		defaultTabIndex < Object.keys(tabs).length
			? defaultTabIndex
			: 0;

	return (
		<div className="route-toolbar">
			<Tabs
				defaultIndex={defaultIndex}
				onSelect={index => onSelectTab?.(index)}
				selectedTabClassName="selected"
			>
				<div className="route-toolbar-top">
					<BackButton />
					<TabList className="route-toolbar-tablist">
						{Object.keys(tabs).map(tabName => (
							<Tab className="route-toolbar-tab" key={tabName}>
								{tabName}
							</Tab>
						))}
					</TabList>
					<div className="route-toolbar-pinned-controls">
						<SaveIndicator />
						{pinnedControls}
						<IconButton
							icon={<IconHelp />}
							label={t('common.help')}
							onClick={() => window.open(helpUrl, '_blank')}
						/>
					</div>
				</div>
				<div>
					{Object.entries(tabs).map(([tabName, tabContent]) => (
						<TabPanel key={tabName}>{tabContent}</TabPanel>
					))}
				</div>
			</Tabs>
		</div>
	);
};
