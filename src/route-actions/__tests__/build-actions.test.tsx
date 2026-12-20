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
			checked: true,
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

		function siteButton() {
			return screen.getByRole('button', {
				name: 'routeActions.build.publishToSite'
			});
		}

		function button(name: string) {
			return screen.getByRole('button', {name: `routeActions.build.${name}`});
		}

		/**
		 * Renders the component with the card about publishing to the site open.
		 */
		function renderOpen() {
			const result = renderComponent({story});

			fireEvent.click(siteButton());
			return result;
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
		});

		it('is about the story being edited', () => {
			renderComponent({story});
			expect(useSitePublishingMock.mock.calls[0][0]).toBe(story);
		});

		it('disables the button when not given a story', () => {
			renderComponent({story: undefined});
			expect(siteButton()).toBeDisabled();
		});

		it("doesn't publish anything just by opening the card", () => {
			renderOpen();
			expect(sitePublishing.publish).not.toHaveBeenCalled();
			expect(publishStory).not.toHaveBeenCalled();
		});

		describe("when the story isn't published", () => {
			it('says so', () => {
				renderOpen();
				expect(
					screen.getByText('routeActions.build.notPublishedToSite')
				).toBeInTheDocument();
				expect(screen.queryByRole('link')).not.toBeInTheDocument();
			});

			it("doesn't say so until that's known", () => {
				sitePublishing.checked = false;
				renderOpen();
				expect(
					screen.queryByText('routeActions.build.notPublishedToSite')
				).not.toBeInTheDocument();
			});

			it('offers to publish it, but not to copy its address or take it down', () => {
				renderOpen();
				expect(button('publishNow')).toBeEnabled();
				expect(
					screen.queryByText('routeActions.build.copyAddress')
				).not.toBeInTheDocument();
				expect(
					screen.queryByText('routeActions.build.unpublish')
				).not.toBeInTheDocument();
			});

			it('publishes the story as it is now when asked', async () => {
				renderOpen();
				fireEvent.click(button('publishNow'));
				await act(async () => {});
				expect(publishStory.mock.calls).toEqual([[story.id]]);
				expect((sitePublishing.publish as jest.Mock).mock.calls).toEqual([
					['mock-html']
				]);
			});
		});

		describe('when the story is published', () => {
			beforeEach(() => (sitePublishing.publication = publication));

			it('shows a link to it without publishing again', () => {
				renderOpen();

				const link = screen.getByRole('link', {name: publication.url});

				expect(
					screen.getByText('routeActions.build.publishedToSite')
				).toBeInTheDocument();
				expect(link).toHaveAttribute('href', publication.url);
				expect(link).toHaveAttribute('target', '_blank');
				expect(link).toHaveAttribute('rel', 'noopener noreferrer');
				expect(sitePublishing.publish).not.toHaveBeenCalled();
			});

			it('offers to publish it again', async () => {
				renderOpen();
				fireEvent.click(button('publishAgain'));
				await act(async () => {});
				expect((sitePublishing.publish as jest.Mock).mock.calls).toEqual([
					['mock-html']
				]);
			});

			it('copies the address when asked, and says so', async () => {
				renderOpen();
				fireEvent.click(button('copyAddress'));
				expect(
					await screen.findByRole('button', {
						name: 'routeActions.build.addressCopied'
					})
				).toBeInTheDocument();
				expect(copyTextMock.mock.calls).toEqual([[publication.url]]);
			});

			it("doesn't say the address was copied if it couldn't be", async () => {
				copyTextMock.mockRejectedValue(new Error('mock-error'));
				renderOpen();
				fireEvent.click(button('copyAddress'));
				await act(async () => {});
				expect(
					screen.queryByText('routeActions.build.addressCopied')
				).not.toBeInTheDocument();
				expect(screen.getByRole('link', {name: publication.url})).toBeVisible();
			});

			it('takes the story down when asked', async () => {
				renderOpen();
				fireEvent.click(button('unpublish'));
				await act(async () => {});
				expect(sitePublishing.unpublish).toHaveBeenCalledTimes(1);
				expect(sitePublishing.publish).not.toHaveBeenCalled();
			});

			it('displays the error if taking it down fails', async () => {
				(sitePublishing.unpublish as jest.Mock).mockRejectedValue(
					new Error('mock-unpublish-error')
				);
				renderOpen();
				fireEvent.click(button('unpublish'));
				expect(
					await screen.findByText('mock-unpublish-error')
				).toBeInTheDocument();
			});

			it("doesn't allow publishing or taking down while busy", () => {
				sitePublishing.busy = true;
				renderOpen();
				expect(button('publishAgain')).toBeDisabled();
				expect(button('unpublish')).toBeDisabled();
			});
		});

		it('closes the card when asked', async () => {
			sitePublishing.publication = publication;
			renderOpen();
			fireEvent.click(screen.getByRole('button', {name: 'common.close'}));
			await waitFor(() =>
				expect(
					screen.queryByText('routeActions.build.publishedToSite')
				).not.toBeInTheDocument()
			);
		});

		it('displays the error if the story could not be built', async () => {
			publishStory.mockRejectedValue(new Error('mock-build-error'));
			renderOpen();
			fireEvent.click(button('publishNow'));
			expect(await screen.findByText('mock-build-error')).toBeInTheDocument();
			expect(sitePublishing.publish).not.toHaveBeenCalled();
		});

		it('displays the error if publishing fails', async () => {
			(sitePublishing.publish as jest.Mock).mockRejectedValue(
				new Error('mock-site-error')
			);
			renderOpen();
			fireEvent.click(button('publishNow'));
			expect(await screen.findByText('mock-site-error')).toBeInTheDocument();
		});

		it('explains if another story is already published at the same address', async () => {
			(sitePublishing.publish as jest.Mock).mockRejectedValue(
				new AddressInUseError('mock-story')
			);
			renderOpen();
			fireEvent.click(button('publishNow'));
			expect(
				await screen.findByText('routeActions.build.addressInUse')
			).toBeInTheDocument();
		});

		it('is accessible', async () => {
			sitePublishing.publication = publication;

			const {container} = renderOpen();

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
