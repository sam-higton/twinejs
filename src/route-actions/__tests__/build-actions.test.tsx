import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {
	DialogsContext,
	DialogsContextProps,
	LivePreviewDialog
} from '../../dialogs';
import {storyFileName} from '../../electron/shared';
import {Story} from '../../store/stories';
import {AddressInUseError} from '../../store/persistence/remote/site-publishing';
import {usePublishing} from '../../store/use-publishing';
import {
	useSitePublishing,
	UseSitePublishingProps
} from '../../store/use-site-publishing';
import {useStoryLaunch} from '../../store/use-story-launch';
import {fakeStory} from '../../test-util';
import {copyText} from '../../util/copy-text';
import {saveTwee} from '../../util/save-file';
import {storyToTwee} from '../../util/twee';
import {BuildActions, BuildActionsProps} from '../build-actions';

jest.mock('../../store/use-publishing');
jest.mock('../../store/use-site-publishing');
jest.mock('../../store/use-story-launch');
jest.mock('../../util/copy-text');
jest.mock('../../util/save-file');

describe('<BuildActions>', () => {
	const saveTweeMock = saveTwee as jest.Mock;
	const usePublishingMock = usePublishing as jest.Mock;
	const useStoryLaunchMock = useStoryLaunch as jest.Mock;
	const copyTextMock = copyText as jest.Mock;
	const useSitePublishingMock = useSitePublishing as jest.Mock;
	let sitePublishing: UseSitePublishingProps;

	beforeEach(() => {
		// By default, as in a copy of the app that keeps stories in the browser.

		sitePublishing = {
			available: false,
			busy: false,
			publish: jest.fn(),
			unpublish: jest.fn()
		};
		useSitePublishingMock.mockImplementation(() => sitePublishing);
	});

	function renderComponent(
		props?: Partial<BuildActionsProps>,
		dialogsContext?: Partial<DialogsContextProps>
	) {
		return render(
			<DialogsContext.Provider
				value={{dialogs: [], dispatch: jest.fn(), ...dialogsContext}}
			>
				<BuildActions story={fakeStory()} {...props} />
			</DialogsContext.Provider>
		);
	}

	describe('when not given a story prop', () => {
		beforeEach(() => {
			usePublishingMock.mockReturnValue({});
			useStoryLaunchMock.mockReturnValue({});
			renderComponent({story: undefined});
		});

		it('disables the test button', () =>
			expect(screen.getByText('routeActions.build.test')).toBeDisabled());

		it('disables the play button', () =>
			expect(screen.getByText('routeActions.build.play')).toBeDisabled());

		it('disables the live preview button', () =>
			expect(
				screen.getByText('routeActions.build.livePreview')
			).toBeDisabled());

		it('disables the proof button', () =>
			expect(screen.getByText('routeActions.build.proof')).toBeDisabled());

		it('disables the publish to story button', () =>
			expect(
				screen.getByText('routeActions.build.publishToFile')
			).toBeDisabled());

		it('disables the export to Twee button', () =>
			expect(
				screen.getByText('routeActions.build.exportAsTwee')
			).toBeDisabled());
	});

	describe('when given a story prop', () => {
		let playStory: jest.SpyInstance;
		let proofStory: jest.SpyInstance;
		let publishStory: jest.SpyInstance;
		let testStory: jest.SpyInstance;
		let story: Story;

		beforeEach(() => {
			playStory = jest.fn();
			proofStory = jest.fn();
			publishStory = jest.fn();
			testStory = jest.fn();
			usePublishingMock.mockReturnValue({publishStory});
			useStoryLaunchMock.mockReturnValue({playStory, proofStory, testStory});
			story = fakeStory();
			renderComponent({story});
		});

		it('displays a button to test the story', () => {
			expect(testStory).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.build.test'));
			expect(testStory.mock.calls).toEqual([[story.id]]);
		});

		it('displays the error if testing fails', async () => {
			testStory.mockRejectedValue(new Error('mock-test-error'));
			fireEvent.click(screen.getByText('routeActions.build.test'));
			expect(await screen.findByText('mock-test-error')).toBeInTheDocument();
		});

		it('displays a button to play the story', () => {
			expect(playStory).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.build.play'));
			expect(playStory.mock.calls).toEqual([[story.id]]);
		});

		it('displays the error if playing fails', async () => {
			playStory.mockRejectedValue(new Error('mock-play-error'));
			fireEvent.click(screen.getByText('routeActions.build.play'));
			expect(await screen.findByText('mock-play-error')).toBeInTheDocument();
		});

		it('displays a button to proof the story', () => {
			expect(proofStory).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.build.proof'));
			expect(proofStory.mock.calls).toEqual([[story.id]]);
		});

		it('displays the error if proofing fails', async () => {
			proofStory.mockRejectedValue(new Error('mock-proof-error'));
			fireEvent.click(screen.getByText('routeActions.build.proof'));
			expect(await screen.findByText('mock-proof-error')).toBeInTheDocument();
		});

		it('displays a button to publish the story to a file', () => {
			expect(publishStory).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.build.publishToFile'));
			expect(publishStory.mock.calls).toEqual([[story.id]]);
		});

		it('displays the error if publishing fails', async () => {
			publishStory.mockRejectedValue(new Error('mock-publish-error'));
			fireEvent.click(screen.getByText('routeActions.build.publishToFile'));
			expect(await screen.findByText('mock-publish-error')).toBeInTheDocument();
		});

		it('displays a button to export the story as Twee', () => {
			expect(saveTweeMock).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.build.exportAsTwee'));
			expect(saveTweeMock.mock.calls).toEqual([
				[storyToTwee(story), storyFileName(story, '.twee')]
			]);
		});
	});

	describe('the live preview button', () => {
		let story: Story;

		function fakeLivePreviewDialog(storyId: string) {
			return {
				collapsed: false,
				component: LivePreviewDialog,
				highlighted: false,
				maximized: false,
				props: {storyId}
			};
		}

		beforeEach(() => {
			usePublishingMock.mockReturnValue({});
			useStoryLaunchMock.mockReturnValue({});
			story = fakeStory();
		});

		describe('when a live preview of the story is not open', () => {
			it('is not pressed', () => {
				renderComponent({story});
				expect(
					screen.getByRole('button', {name: 'routeActions.build.livePreview'})
				).toHaveAttribute('aria-pressed', 'false');
			});

			it('is not pressed if a live preview of another story is open', () => {
				renderComponent(
					{story},
					{dialogs: [fakeLivePreviewDialog('other-story-id')]}
				);
				expect(
					screen.getByRole('button', {name: 'routeActions.build.livePreview'})
				).toHaveAttribute('aria-pressed', 'false');
			});

			it('opens a live preview of the story when clicked', () => {
				const dispatch = jest.fn();

				renderComponent({story}, {dispatch});
				expect(dispatch).not.toHaveBeenCalled();
				fireEvent.click(screen.getByText('routeActions.build.livePreview'));
				expect(dispatch.mock.calls).toEqual([
					[
						{
							type: 'addDialog',
							component: LivePreviewDialog,
							props: {storyId: story.id}
						}
					]
				]);
			});
		});

		describe('when a live preview of the story is open', () => {
			let dispatch: jest.Mock;

			beforeEach(() => {
				dispatch = jest.fn();
				renderComponent(
					{story},
					{
						dispatch,
						dialogs: [
							fakeLivePreviewDialog('other-story-id'),
							fakeLivePreviewDialog(story.id)
						]
					}
				);
			});

			it('is pressed', () =>
				expect(
					screen.getByRole('button', {name: 'routeActions.build.livePreview'})
				).toHaveAttribute('aria-pressed', 'true'));

			it('closes the live preview when clicked', () => {
				expect(dispatch).not.toHaveBeenCalled();
				fireEvent.click(screen.getByText('routeActions.build.livePreview'));
				expect(dispatch.mock.calls).toEqual([
					[{type: 'removeDialog', index: 1}]
				]);
			});
		});
	});

	describe('publishing to the site', () => {
		const publication = {
			address: 'mock-story',
			url: 'https://mock-site/published/mock-story'
		};
		let publishStory: jest.Mock;
		let story: Story;

		function publishButton() {
			return screen.getByRole('button', {
				name: 'routeActions.build.publishToSite'
			});
		}

		function unpublishButton() {
			return screen.getByRole('button', {
				name: 'routeActions.build.unpublish'
			});
		}

		beforeEach(() => {
			publishStory = jest.fn().mockResolvedValue('mock-html');
			usePublishingMock.mockReturnValue({publishStory});
			useStoryLaunchMock.mockReturnValue({});
			story = fakeStory();
			sitePublishing.available = true;
			(sitePublishing.publish as jest.Mock).mockResolvedValue(publication);
			(sitePublishing.unpublish as jest.Mock).mockResolvedValue(undefined);
			copyTextMock.mockResolvedValue(undefined);
		});

		it("isn't offered in a copy of the app that keeps stories in the browser", () => {
			sitePublishing.available = false;
			renderComponent({story});
			expect(
				screen.queryByText('routeActions.build.publishToSite')
			).not.toBeInTheDocument();
			expect(
				screen.queryByText('routeActions.build.unpublish')
			).not.toBeInTheDocument();
		});

		it('is about the story being edited', () => {
			renderComponent({story});
			expect(useSitePublishingMock.mock.calls[0][0]).toBe(story);
		});

		it('disables both buttons when not given a story', () => {
			sitePublishing.publication = publication;
			renderComponent({story: undefined});
			expect(publishButton()).toBeDisabled();
			expect(unpublishButton()).toBeDisabled();
		});

		it('publishes the story as it is now when the button is clicked', async () => {
			renderComponent({story});
			fireEvent.click(publishButton());
			await screen.findByText('routeActions.build.publishedToSite');
			expect(publishStory.mock.calls).toEqual([[story.id]]);
			expect((sitePublishing.publish as jest.Mock).mock.calls).toEqual([
				['mock-html']
			]);
		});

		it('shows a link to where the story was published', async () => {
			renderComponent({story});
			fireEvent.click(publishButton());

			const link = await screen.findByRole('link', {name: publication.url});

			expect(link).toHaveAttribute('href', publication.url);
			expect(link).toHaveAttribute('target', '_blank');
			expect(link).toHaveAttribute('rel', 'noopener noreferrer');
		});

		it('copies the address when asked, and says so', async () => {
			renderComponent({story});
			fireEvent.click(publishButton());
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'routeActions.build.copyAddress'
				})
			);
			expect(
				await screen.findByRole('button', {
					name: 'routeActions.build.addressCopied'
				})
			).toBeInTheDocument();
			expect(copyTextMock.mock.calls).toEqual([[publication.url]]);
		});

		it("doesn't say the address was copied if it couldn't be", async () => {
			copyTextMock.mockRejectedValue(new Error('mock-error'));
			renderComponent({story});
			fireEvent.click(publishButton());
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'routeActions.build.copyAddress'
				})
			);
			await act(async () => {});
			expect(
				screen.queryByText('routeActions.build.addressCopied')
			).not.toBeInTheDocument();
			expect(screen.getByRole('link', {name: publication.url})).toBeVisible();
		});

		it('stops showing where the story was published when closed', async () => {
			renderComponent({story});
			fireEvent.click(publishButton());
			await screen.findByText('routeActions.build.publishedToSite');
			fireEvent.click(screen.getByRole('button', {name: 'common.close'}));
			await waitFor(() =>
				expect(
					screen.queryByText('routeActions.build.publishedToSite')
				).not.toBeInTheDocument()
			);
		});

		it('displays the error if the story could not be built', async () => {
			publishStory.mockRejectedValue(new Error('mock-build-error'));
			renderComponent({story});
			fireEvent.click(publishButton());
			expect(await screen.findByText('mock-build-error')).toBeInTheDocument();
			expect(sitePublishing.publish).not.toHaveBeenCalled();
			expect(
				screen.queryByText('routeActions.build.publishedToSite')
			).not.toBeInTheDocument();
		});

		it('displays the error if publishing fails', async () => {
			(sitePublishing.publish as jest.Mock).mockRejectedValue(
				new Error('mock-site-error')
			);
			renderComponent({story});
			fireEvent.click(publishButton());
			expect(await screen.findByText('mock-site-error')).toBeInTheDocument();
			expect(
				screen.queryByText('routeActions.build.copyAddress')
			).not.toBeInTheDocument();
		});

		it('explains if another story is already published at the same address', async () => {
			(sitePublishing.publish as jest.Mock).mockRejectedValue(
				new AddressInUseError('mock-story')
			);
			renderComponent({story});
			fireEvent.click(publishButton());
			expect(
				await screen.findByText('routeActions.build.addressInUse')
			).toBeInTheDocument();
		});

		it('disables both buttons while busy', () => {
			sitePublishing.busy = true;
			sitePublishing.publication = publication;
			renderComponent({story});
			expect(publishButton()).toBeDisabled();
			expect(unpublishButton()).toBeDisabled();
		});

		it("disables the unpublish button if the story isn't published", () => {
			renderComponent({story});
			expect(publishButton()).toBeEnabled();
			expect(unpublishButton()).toBeDisabled();
		});

		it('takes the story down when the unpublish button is clicked', async () => {
			sitePublishing.publication = publication;
			renderComponent({story});
			expect(unpublishButton()).toBeEnabled();
			fireEvent.click(unpublishButton());
			await act(async () => {});
			expect(sitePublishing.unpublish).toHaveBeenCalledTimes(1);
			expect(sitePublishing.publish).not.toHaveBeenCalled();
		});

		it('displays the error if unpublishing fails', async () => {
			sitePublishing.publication = publication;
			(sitePublishing.unpublish as jest.Mock).mockRejectedValue(
				new Error('mock-unpublish-error')
			);
			renderComponent({story});
			fireEvent.click(unpublishButton());
			expect(
				await screen.findByText('mock-unpublish-error')
			).toBeInTheDocument();
		});

		it('is accessible', async () => {
			sitePublishing.publication = publication;

			const {container} = renderComponent({story});

			expect(await axe(container)).toHaveNoViolations();
		});
	});

	it('is accessible', async () => {
		usePublishingMock.mockReturnValue({});
		useStoryLaunchMock.mockReturnValue({});

		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
