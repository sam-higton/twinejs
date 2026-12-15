import {act, fireEvent, render, screen} from '@testing-library/react';
import {createMemoryHistory} from 'history';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Router} from 'react-router-dom';
import {useStoriesContext} from '../../../../store/stories';
import {FakeStateProvider} from '../../../../test-util';
import {StoryEditToolbar, StoryEditToolbarProps} from '../story-edit-toolbar';

const TestStoryEditToolbar = (
	props: Pick<StoryEditToolbarProps, 'defaultTabIndex' | 'onSelectTab'>
) => {
	const {stories} = useStoriesContext();

	return (
		<StoryEditToolbar
			getCenter={() => ({left: 0, top: 0})}
			story={stories[0]}
			onOpenFuzzyFinder={jest.fn()}
			{...props}
		/>
	);
};

describe('<StoryEditToolbar>', () => {
	async function renderComponent(
		props?: Pick<StoryEditToolbarProps, 'defaultTabIndex' | 'onSelectTab'>
	) {
		const result = render(
			<Router history={createMemoryHistory()}>
				<FakeStateProvider>
					<TestStoryEditToolbar {...props} />
				</FakeStateProvider>
			</Router>
		);

		await act(() => Promise.resolve());
		return result;
	}

	it('displays a Passage tab', async () => {
		await renderComponent();
		expect(screen.getByText('common.passage')).toBeInTheDocument();
	});

	it('displays a Story tab', async () => {
		await renderComponent();
		expect(screen.getByText('common.story')).toBeInTheDocument();
	});

	it('displays a Build tab', async () => {
		await renderComponent();
		expect(screen.getByText('common.build')).toBeInTheDocument();
	});

	it('displays an app tab', async () => {
		await renderComponent();
		expect(screen.getByText('common.appName')).toBeInTheDocument();
	});

	it('displays undo/redo buttons', async () => {
		await renderComponent();
		expect(screen.getByText('common.undo')).toBeInTheDocument();
	});

	it('displays zoom buttons', async () => {
		await renderComponent();
		expect(
			screen.getByText('routes.storyEdit.zoomButtons.legend')
		).toBeInTheDocument();
	});

	it('selects the first tab to begin with', async () => {
		await renderComponent();
		expect(screen.getByRole('tab', {selected: true})).toHaveTextContent(
			'common.passage'
		);
	});

	it('selects the tab at the defaultTabIndex prop to begin with', async () => {
		await renderComponent({defaultTabIndex: 2});
		expect(screen.getByRole('tab', {selected: true})).toHaveTextContent(
			'common.build'
		);
	});

	it('calls the onSelectTab prop when a tab is selected', async () => {
		const onSelectTab = jest.fn();

		await renderComponent({onSelectTab});
		fireEvent.click(screen.getByRole('tab', {name: 'common.story'}));
		expect(onSelectTab.mock.calls).toEqual([[1]]);
	});

	it('is accessible', async () => {
		const {container} = await renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
