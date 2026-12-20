import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Story} from '../../../store/stories';
import {useLivePreview} from '../../../store/use-live-preview';
import {PrefsState, usePrefsContext} from '../../../store/prefs';
import {fakePrefs, FakeStateProvider, fakeStory} from '../../../test-util';
import {PreviewStorage} from '../../../util/preview';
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
		const tree = (currentDialogs: Dialog[]) => (
			<FakeStateProvider
				prefs={fakePrefs({livePreviewTestTools: false, ...prefs})}
				stories={stories}
			>
				<PrefInspector />
				<DialogsContext.Provider
					value={{dialogs: currentDialogs, dispatch: jest.fn()}}
				>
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
		);
		const result = render(tree(dialogs));

		return {
			...result,
			onClose,
			// Renders again, optionally with different dialogs open.
			rerenderWith: (newDialogs: Dialog[] = dialogs) =>
				result.rerender(tree(newDialogs))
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

	describe('what the story keeps in browser storage', () => {
		// HTML that the storage can be added to, as useLivePreview() returns.

		const htmlFor = (body: string) =>
			`<html><head><script data-twine-preview></script></head>${body}</html>`;
		const session = (storage: PreviewStorage) =>
			JSON.parse(storage.sessionStorage['Saved Session']);

		function getFrames() {
			return screen.getByTestId('mock-live-preview-frames');
		}

		// The storage that the preview is being told to start with, if any.

		function storageGiven(): PreviewStorage | undefined {
			const match = /window\.twinePreviewStorage=(.*?);<\/script>/s.exec(
				getFrames().dataset.html!
			);

			return match ? JSON.parse(match[1]) : undefined;
		}

		// Simulates the story in the preview changing what it's stored.

		function storeInPreview(storage: PreviewStorage) {
			fireEvent(
				getFrames(),
				new CustomEvent('mock-storage-change', {detail: storage})
			);
		}

		// Simulates the story being edited, so that there's new HTML to show.

		function changeHtml(html: string, rerender: () => void) {
			useLivePreviewMock.mockReturnValue({html});
			rerender();
		}

		beforeEach(() => {
			story.storyFormat = 'Mock Format';
			useLivePreviewMock.mockReturnValue({html: htmlFor('first')});
		});

		it("doesn't add anything to the preview at first", () => {
			renderComponent();
			expect(getFrames().dataset.html).toBe(htmlFor('first'));
		});

		it("doesn't reload the preview when the story stores something", () => {
			renderComponent();

			const {html, reloadKey} = getFrames().dataset;

			storeInPreview({localStorage: {}, sessionStorage: {a: '1'}});
			expect(getFrames().dataset.html).toBe(html);
			expect(getFrames().dataset.reloadKey).toBe(reloadKey);
		});

		it('gives what the story stored to the next version of the preview', () => {
			const {rerenderWith} = renderComponent();
			const {reloadKey} = getFrames().dataset;
			const storage = {localStorage: {a: '1'}, sessionStorage: {b: '2'}};

			storeInPreview(storage);
			changeHtml(htmlFor('second'), rerenderWith);
			expect(storageGiven()).toEqual(storage);
			expect(getFrames().dataset.html).toContain('second');
			expect(getFrames().dataset.html).not.toContain('first');
			expect(getFrames().dataset.reloadKey).not.toBe(reloadKey);
		});

		it('uses the most recent thing the story stored', () => {
			const {rerenderWith} = renderComponent();

			storeInPreview({localStorage: {}, sessionStorage: {a: '1'}});
			storeInPreview({localStorage: {}, sessionStorage: {a: '2'}});
			changeHtml(htmlFor('second'), rerenderWith);
			storeInPreview({localStorage: {}, sessionStorage: {a: '3'}});
			changeHtml(htmlFor('third'), rerenderWith);
			expect(storageGiven()).toEqual({
				localStorage: {},
				sessionStorage: {a: '3'}
			});
		});

		it('keeps giving it to later versions if the story stores nothing else', () => {
			const {rerenderWith} = renderComponent();
			const storage = {localStorage: {}, sessionStorage: {a: '1'}};

			storeInPreview(storage);
			changeHtml(htmlFor('second'), rerenderWith);
			changeHtml(htmlFor('third'), rerenderWith);
			expect(storageGiven()).toEqual(storage);
		});

		it("doesn't reload the preview if the HTML hasn't changed", () => {
			const {rerenderWith} = renderComponent();
			const {html, reloadKey} = getFrames().dataset;

			storeInPreview({localStorage: {}, sessionStorage: {a: '1'}});
			rerenderWith();
			expect(getFrames().dataset.html).toBe(html);
			expect(getFrames().dataset.reloadKey).toBe(reloadKey);
		});

		describe('when the restart button is clicked', () => {
			function restart() {
				fireEvent.click(
					screen.getByRole('button', {name: 'dialogs.livePreview.restart'})
				);
			}

			it('reloads the preview without what the story stored', () => {
				const {rerenderWith} = renderComponent();

				storeInPreview({localStorage: {a: '1'}, sessionStorage: {b: '2'}});
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).not.toBeUndefined();

				const {reloadKey} = getFrames().dataset;

				restart();
				expect(storageGiven()).toBeUndefined();
				expect(getFrames().dataset.html).toBe(htmlFor('second'));
				expect(getFrames().dataset.reloadKey).not.toBe(reloadKey);
			});

			it("doesn't bring it back in later versions of the preview", () => {
				const {rerenderWith} = renderComponent();

				storeInPreview({localStorage: {}, sessionStorage: {a: '1'}});
				restart();
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toBeUndefined();
			});

			it('keeps what the story stores afterward', () => {
				const {rerenderWith} = renderComponent();
				const storage = {localStorage: {}, sessionStorage: {a: 'new'}};

				storeInPreview({localStorage: {}, sessionStorage: {a: 'old'}});
				restart();
				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
			});
		});

		describe("with a story format whose storage isn't understood", () => {
			const storage = {localStorage: {a: '1'}, sessionStorage: {b: '2'}};

			it('keeps what the story stored while the same passage is being edited', () => {
				const dialogs = [fakeEditStack(story.id, [story.passages[1].id])];
				const {rerenderWith} = renderComponent({}, dialogs);

				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
			});

			it('starts the story over when a different passage is edited', () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(storage);
				changeHtml(htmlFor('second'), () =>
					rerenderWith([fakeEditStack(story.id, [story.passages[2].id])])
				);
				expect(storageGiven()).toBeUndefined();
				changeHtml(htmlFor('third'), () =>
					rerenderWith([fakeEditStack(story.id, [story.passages[2].id])])
				);
				expect(storageGiven()).toBeUndefined();
			});

			it('starts the story over when it stops starting at the passage being edited', () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(storage);
				fireEvent.click(
					screen.getByRole('button', {
						name: 'dialogs.livePreview.followPassage'
					})
				);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toBeUndefined();
			});

			it("doesn't change how the format resumes its session", () => {
				const code = '!Utils.options.debug&&State.hasSessionStorage&&';

				useLivePreviewMock.mockReturnValue({html: htmlFor(code)});
				renderComponent();
				expect(getFrames().dataset.html).toBe(htmlFor(code));
			});
		});

		describe.each(['Harlowe', 'harlowe'])('with a story in %s', format => {
			const storageAt = (...turns: unknown[]) => ({
				localStorage: {kept: 'local'},
				sessionStorage: {
					'Saved Session': JSON.stringify(turns),
					kept: 'session'
				}
			});

			beforeEach(() => {
				story.storyFormat = format;
				story.passages[0].name = 'first passage';
				story.passages[1].name = 'second passage';
				story.passages[2].name = 'third passage';
			});

			it('keeps the session as it is while the passage it is at is being edited', () => {
				const storage = storageAt('first passage', 'second passage');
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
			});

			it('moves the session to a different passage when it starts being edited, keeping everything else', () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(
					storageAt('first passage', {
						passage: 'second passage',
						variables: {gold: '7'}
					})
				);
				changeHtml(htmlFor('second'), () =>
					rerenderWith([fakeEditStack(story.id, [story.passages[2].id])])
				);

				const given = storageGiven()!;

				expect(session(given)).toEqual([
					'first passage',
					{passage: 'second passage', variables: {gold: '7'}},
					'third passage'
				]);
				expect(given.localStorage).toEqual({kept: 'local'});
				expect(given.sessionStorage.kept).toBe('session');
			});

			it("moves the session only once if the story doesn't store anything afterward", () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[2].id])
				]);

				storeInPreview(storageAt('first passage'));
				changeHtml(htmlFor('second'), rerenderWith);
				changeHtml(htmlFor('third'), rerenderWith);
				expect(session(storageGiven()!)).toEqual([
					'first passage',
					'third passage'
				]);
			});

			it('leaves the session where it is if no passage is being edited', () => {
				const storage = storageAt('first passage', 'second passage');
				const {rerenderWith} = renderComponent();

				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
			});

			it("leaves the session where it is if the preview isn't starting at the passage being edited", () => {
				const storage = storageAt('first passage', 'second passage');
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[2].id])
				]);

				fireEvent.click(
					screen.getByRole('button', {
						name: 'dialogs.livePreview.followPassage'
					})
				);
				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
			});

			it("doesn't start a session if the story hasn't stored one", () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[2].id])
				]);

				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toBeUndefined();
			});

			it('lets the story resume its session when test tools are showing', () => {
				const before =
					'(r=!Utils.options.debug&&State.hasSessionStorage&&sessionStorage.getItem("Saved Session"))';
				const after =
					'(r=State.hasSessionStorage&&sessionStorage.getItem("Saved Session"))';

				useLivePreviewMock.mockReturnValue({html: htmlFor(before)});
				renderComponent();
				expect(getFrames().dataset.html).toBe(htmlFor(after));
			});
		});

		describe.each(['SugarCube', 'sugarcube'])('with a story in %s', format => {
			const storage = {
				localStorage: {kept: 'local'},
				sessionStorage: {'mock-story.state': 'mock-session'}
			};

			// The name of the passage the preview is being told to move on to, if
			// any.

			function movedOnTo(): string | undefined {
				const match =
					/<script data-twine-preview-start>.*?var name = (.*?);\n.*?<\/script>/s.exec(
						getFrames().dataset.html!
					);

				return match ? JSON.parse(match[1]) : undefined;
			}

			beforeEach(() => {
				story.storyFormat = format;
				story.storyFormatVersion = '2.37.3';
				story.passages[0].name = 'first passage';
				story.passages[1].name = 'second passage';
				story.passages[2].name = 'third passage';
			});

			it('has the story move on to the passage being edited', () => {
				renderComponent({}, [fakeEditStack(story.id, [story.passages[1].id])]);
				expect(movedOnTo()).toBe('second passage');
			});

			it('keeps what the story stored when a different passage starts being edited, and has it move on to that one', () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(storage);
				changeHtml(htmlFor('second'), () =>
					rerenderWith([fakeEditStack(story.id, [story.passages[2].id])])
				);
				expect(storageGiven()).toEqual(storage);
				expect(movedOnTo()).toBe('third passage');
			});

			it('keeps what the story stored, and leaves it where it is, if no passage is being edited', () => {
				const {rerenderWith} = renderComponent();

				storeInPreview(storage);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
				expect(movedOnTo()).toBeUndefined();
			});

			it('keeps what the story stored, and leaves it where it is, when it stops starting at the passage being edited', () => {
				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[2].id])
				]);

				storeInPreview(storage);
				fireEvent.click(
					screen.getByRole('button', {
						name: 'dialogs.livePreview.followPassage'
					})
				);
				changeHtml(htmlFor('second'), rerenderWith);
				expect(storageGiven()).toEqual(storage);
				expect(movedOnTo()).toBeUndefined();
			});

			it('still starts over when the restart button is clicked', () => {
				renderComponent({}, [fakeEditStack(story.id, [story.passages[1].id])]);
				storeInPreview(storage);
				fireEvent.click(
					screen.getByRole('button', {name: 'dialogs.livePreview.restart'})
				);
				expect(storageGiven()).toBeUndefined();
				expect(movedOnTo()).toBe('second passage');
			});

			it("starts the story over instead with a version of SugarCube that can't be moved on", () => {
				story.storyFormatVersion = '1.0.35';

				const {rerenderWith} = renderComponent({}, [
					fakeEditStack(story.id, [story.passages[1].id])
				]);

				storeInPreview(storage);
				changeHtml(htmlFor('second'), () =>
					rerenderWith([fakeEditStack(story.id, [story.passages[2].id])])
				);
				expect(storageGiven()).toBeUndefined();
				expect(movedOnTo()).toBeUndefined();
			});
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
