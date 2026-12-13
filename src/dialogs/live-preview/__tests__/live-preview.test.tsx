import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Story} from '../../../store/stories';
import {useLivePreview} from '../../../store/use-live-preview';
import {PrefsState, usePrefsContext} from '../../../store/prefs';
import {fakePrefs, FakeStateProvider, fakeStory} from '../../../test-util';
import {DialogsContext, isFloatingDialog} from '../../context';
import {Dialog} from '../../dialogs.types';
import {PassageEditStack} from '../../passage-edit';
import {LivePreviewDialog, LivePreviewDialogProps} from '../live-preview';

jest.mock('../live-preview-frames');
jest.mock('../../../store/use-live-preview');

describe('<LivePreviewDialog>', () => {
	const useLivePreviewMock = useLivePreview as jest.Mock;
	let story: Story;

	// Shows the value of a preference, so tests can see it change.

	const PrefInspector: React.FC = () => {
		const {prefs} = usePrefsContext();

		return (
			<div data-testid="pref-inspector">{`${prefs.livePreviewTestTools}`}</div>
		);
	};

	function renderComponent(
		props?: Partial<LivePreviewDialogProps>,
		dialogs: Dialog[] = [],
		stories: Story[] = [story],
		prefs: Partial<PrefsState> = {}
	) {
		const onClose = jest.fn();

		return {
			onClose,
			...render(
				<FakeStateProvider
					prefs={fakePrefs({livePreviewTestTools: false, ...prefs})}
					stories={stories}
				>
					<PrefInspector />
					<DialogsContext.Provider value={{dialogs, dispatch: jest.fn()}}>
						<LivePreviewDialog
							collapsed={false}
							onChangeCollapsed={jest.fn()}
							onChangeHighlighted={jest.fn()}
							onChangeMaximized={jest.fn()}
							onChangeProps={jest.fn()}
							onClose={onClose}
							storyId={story.id}
							{...props}
						/>
					</DialogsContext.Provider>
				</FakeStateProvider>
			)
		};
	}

	function fakeEditStack(storyId: string, passageIds: string[]): Dialog {
		return {
			collapsed: false,
			component: PassageEditStack,
			highlighted: false,
			maximized: false,
			props: {passageIds, storyId}
		};
	}

	// The options most recently passed to useLivePreview().

	function lastPreviewOptions() {
		return useLivePreviewMock.mock.calls[
			useLivePreviewMock.mock.calls.length - 1
		][1];
	}

	beforeEach(() => {
		story = fakeStory(3);
		useLivePreviewMock.mockReturnValue({html: 'mock-html'});
	});

	it('is a floating dialog', () => {
		expect(LivePreviewDialog.floating).toBe(true);
		expect(isFloatingDialog({component: LivePreviewDialog})).toBe(true);
	});

	it('displays a window titled with the story', () => {
		renderComponent();
		expect(
			screen.getByRole('dialog', {name: 'dialogs.livePreview.title'})
		).toBeInTheDocument();
		expect(
			screen.getByRole('heading', {name: /dialogs\.livePreview\.title/})
		).toBeInTheDocument();
	});

	it('previews the story with the ID in props', () => {
		const otherStory = fakeStory();

		renderComponent({}, [], [otherStory, story]);
		expect(useLivePreviewMock.mock.calls[0][0]).toBe(story);
	});

	it('displays the HTML returned by useLivePreview()', () => {
		useLivePreviewMock.mockReturnValue({html: 'mock-html'});
		renderComponent();

		const frames = screen.getByTestId('mock-live-preview-frames');

		expect(frames.dataset.html).toBe('mock-html');
		expect(frames.dataset.title).toBe('dialogs.livePreview.frameTitle');
	});

	it("doesn't display a preview until HTML is available", () => {
		useLivePreviewMock.mockReturnValue({});
		renderComponent();
		expect(
			screen.queryByTestId('mock-live-preview-frames')
		).not.toBeInTheDocument();
	});

	it('displays the error returned by useLivePreview() instead of a preview', () => {
		useLivePreviewMock.mockReturnValue({
			error: new Error('mock-error-message'),
			html: 'mock-html'
		});
		renderComponent();
		expect(screen.getByText('mock-error-message')).toBeInTheDocument();
		expect(
			screen.queryByTestId('mock-live-preview-frames')
		).not.toBeInTheDocument();
	});

	describe('the button to start at the passage being edited', () => {
		it('is on by default', () => {
			renderComponent();
			expect(
				screen.getByRole('button', {name: 'dialogs.livePreview.followPassage'})
			).toHaveAttribute('aria-pressed', 'true');
		});

		it("starts the preview at the first passage in the story's passage editors when on", () => {
			renderComponent({}, [
				fakeEditStack(story.id, [story.passages[2].id, story.passages[0].id])
			]);
			expect(lastPreviewOptions().startId).toBe(story.passages[2].id);
		});

		it("doesn't set where the preview starts if no passages are being edited", () => {
			renderComponent();
			expect(lastPreviewOptions().startId).toBeUndefined();
		});

		it('ignores passage editors for other stories', () => {
			const otherStory = fakeStory(1);

			renderComponent(
				{},
				[fakeEditStack(otherStory.id, [otherStory.passages[0].id])],
				[story, otherStory]
			);
			expect(lastPreviewOptions().startId).toBeUndefined();
		});

		it("doesn't set where the preview starts when toggled off", () => {
			renderComponent({}, [fakeEditStack(story.id, [story.passages[2].id])]);

			const button = screen.getByRole('button', {
				name: 'dialogs.livePreview.followPassage'
			});

			fireEvent.click(button);
			expect(button).toHaveAttribute('aria-pressed', 'false');
			expect(lastPreviewOptions().startId).toBeUndefined();
		});

		it('sets where the preview starts again when toggled back on', () => {
			renderComponent({}, [fakeEditStack(story.id, [story.passages[2].id])]);

			const button = screen.getByRole('button', {
				name: 'dialogs.livePreview.followPassage'
			});

			fireEvent.click(button);
			fireEvent.click(button);
			expect(button).toHaveAttribute('aria-pressed', 'true');
			expect(lastPreviewOptions().startId).toBe(story.passages[2].id);
		});
	});

	describe('the button to show test tools', () => {
		function getButton() {
			return screen.getByRole('button', {
				name: 'dialogs.livePreview.testTools'
			});
		}

		it("is off, and doesn't ask for test tools, if the preference is off", () => {
			renderComponent();
			expect(getButton()).toHaveAttribute('aria-pressed', 'false');
			expect(lastPreviewOptions().testTools).toBe(false);
		});

		it('is on, and asks for test tools, if the preference is on', () => {
			renderComponent({}, [], [story], {livePreviewTestTools: true});
			expect(getButton()).toHaveAttribute('aria-pressed', 'true');
			expect(lastPreviewOptions().testTools).toBe(true);
		});

		it('turns the preference on when clicked while off', () => {
			renderComponent();
			fireEvent.click(getButton());
			expect(screen.getByTestId('pref-inspector')).toHaveTextContent('true');
			expect(getButton()).toHaveAttribute('aria-pressed', 'true');
			expect(lastPreviewOptions().testTools).toBe(true);
		});

		it('turns the preference off when clicked while on', () => {
			renderComponent({}, [], [story], {livePreviewTestTools: true});
			fireEvent.click(getButton());
			expect(screen.getByTestId('pref-inspector')).toHaveTextContent('false');
			expect(getButton()).toHaveAttribute('aria-pressed', 'false');
			expect(lastPreviewOptions().testTools).toBe(false);
		});

		it("doesn't change where the preview starts", () => {
			renderComponent({}, [fakeEditStack(story.id, [story.passages[2].id])]);
			fireEvent.click(getButton());
			expect(lastPreviewOptions().startId).toBe(story.passages[2].id);
		});
	});

	describe('the restart button', () => {
		it('reloads the preview', () => {
			renderComponent();

			const oldKey = screen.getByTestId('mock-live-preview-frames').dataset
				.reloadKey;

			fireEvent.click(
				screen.getByRole('button', {name: 'dialogs.livePreview.restart'})
			);
			expect(
				screen.getByTestId('mock-live-preview-frames').dataset.reloadKey
			).not.toBe(oldKey);
			expect(screen.getByTestId('mock-live-preview-frames').dataset.html).toBe(
				'mock-html'
			);
		});

		it("is disabled if there isn't HTML to preview yet", () => {
			useLivePreviewMock.mockReturnValue({});
			renderComponent();
			expect(
				screen.getByRole('button', {name: 'dialogs.livePreview.restart'})
			).toBeDisabled();
		});

		it('is disabled if there is an error', () => {
			useLivePreviewMock.mockReturnValue({
				error: new Error(),
				html: 'mock-html'
			});
			renderComponent();
			expect(
				screen.getByRole('button', {name: 'dialogs.livePreview.restart'})
			).toBeDisabled();
		});
	});

	it('calls the onClose prop when the close button is clicked', () => {
		const {onClose} = renderComponent();

		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', {name: 'common.close'}));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("renders nothing and calls the onClose prop if the story doesn't exist", () => {
		const {onClose} = renderComponent({storyId: 'nonexistent'});

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
		expect(useLivePreviewMock).not.toHaveBeenCalled();
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
