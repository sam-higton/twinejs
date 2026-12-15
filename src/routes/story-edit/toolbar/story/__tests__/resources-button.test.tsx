import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {
	DialogsContext,
	DialogsContextProps,
	LivePreviewDialog,
	StoryResourcesDialog
} from '../../../../../dialogs';
import {Story} from '../../../../../store/stories';
import {fakeStory} from '../../../../../test-util';
import {ResourcesButton} from '../resources-button';

describe('<ResourcesButton>', () => {
	let story: Story;

	beforeEach(() => {
		story = fakeStory();
	});

	function renderComponent(dialogs: DialogsContextProps['dialogs'] = []) {
		const dispatch = jest.fn();

		return {
			dispatch,
			...render(
				<DialogsContext.Provider value={{dialogs, dispatch}}>
					<ResourcesButton story={story} />
				</DialogsContext.Provider>
			)
		};
	}

	function dialog(
		component: React.ComponentType<any>,
		storyId: string
	): DialogsContextProps['dialogs'][number] {
		return {
			component,
			collapsed: false,
			highlighted: false,
			maximized: false,
			props: {storyId}
		};
	}

	function getButton() {
		return screen.getByRole('button', {
			name: 'routes.storyEdit.toolbar.resources'
		});
	}

	it("opens the story's resources when clicked", () => {
		const {dispatch} = renderComponent();

		expect(getButton()).toHaveAttribute('aria-pressed', 'false');
		fireEvent.click(getButton());
		expect(dispatch.mock.calls).toEqual([
			[
				{
					type: 'addDialog',
					component: StoryResourcesDialog,
					props: {storyId: story.id}
				}
			]
		]);
	});

	it("is pressed, and closes the story's resources when clicked, if they're open", () => {
		const {dispatch} = renderComponent([
			dialog(LivePreviewDialog, story.id),
			dialog(StoryResourcesDialog, story.id)
		]);

		expect(getButton()).toHaveAttribute('aria-pressed', 'true');
		fireEvent.click(getButton());
		expect(dispatch.mock.calls).toEqual([[{type: 'removeDialog', index: 1}]]);
	});

	it("isn't pressed if only another story's resources, or another window of this story, are open", () => {
		renderComponent([
			dialog(StoryResourcesDialog, 'other-story'),
			dialog(LivePreviewDialog, story.id)
		]);
		expect(getButton()).toHaveAttribute('aria-pressed', 'false');
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
