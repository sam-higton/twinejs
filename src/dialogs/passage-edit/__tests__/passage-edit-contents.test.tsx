import {fireEvent, render, screen, within} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {useStoriesContext} from '../../../store/stories';
import {
	fakeLoadedStoryFormat,
	FakeStateProvider,
	FakeStateProviderProps,
	fakeStory,
	fakeUnloadedStoryFormat,
	StoryInspector
} from '../../../test-util';
import {
	PassageEditContents,
	PassageEditContentsProps
} from '../passage-edit-contents';

// The mock passage text never offers an editor to work with. This adds to it
// so that it offers this one, when it's set.

let mockEditor: {focus: jest.Mock; refresh: jest.Mock} | undefined;

jest.mock('../passage-toolbar');
jest.mock('../passage-text', () => {
	const mockReact = jest.requireActual('react');
	const {PassageText} = jest.requireActual('../__mocks__/passage-text');

	return {
		PassageText: (props: any) => {
			const {onEditorChange} = props;

			mockReact.useEffect(() => {
				if (mockEditor) {
					onEditorChange(mockEditor);
				}
			}, [onEditorChange]);

			return mockReact.createElement(PassageText, props);
		}
	};
});
jest.mock('../story-format-toolbar');

const TestPassageEditContents: React.FC<
	Partial<PassageEditContentsProps>
> = props => {
	const {stories} = useStoriesContext();

	return (
		<div data-testid="passage-edit-contents">
			<PassageEditContents
				passageId={stories[0].passages[0].id}
				storyId={stories[0].id}
				{...props}
			/>
		</div>
	);
};

describe('<PassageEditContents>', () => {
	function renderComponent(
		context?: FakeStateProviderProps,
		props?: Partial<PassageEditContentsProps>
	) {
		return render(
			<FakeStateProvider {...context}>
				<TestPassageEditContents {...props} />
				<StoryInspector />
			</FakeStateProvider>
		);
	}

	afterEach(() => {
		mockEditor = undefined;
	});

	describe('when the passage exists in state', () => {
		describe('when no errors have occurred', () => {
			it('displays a passage text editor', async () => {
				const story = fakeStory(1);
				const format = fakeUnloadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({stories: [story], storyFormats: [format]});
				expect(
					screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
				).toBeInTheDocument();
			});

			it('updates the passage text when the user edits it', () => {
				const story = fakeStory(1);
				const format = fakeUnloadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({stories: [story], storyFormats: [format]});
				fireEvent.click(
					within(
						screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
					).getByText('onChange')
				);
				expect(
					screen.getByTestId(`passage-${story.passages[0].id}`)
				).toHaveTextContent('mock-changed-text');
			});

			it('does not disable story format extensions', () => {
				const story = fakeStory(1);
				const format = fakeLoadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({stories: [story], storyFormats: [format]});
				expect(
					screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
						.dataset.storyFormatExtensionsDisabled
				).toBe('false');
			});

			it('displays the format toolbar when CodeMirror is enabled', () => {
				const story = fakeStory(1);
				const format = fakeLoadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({
					prefs: {useCodeMirror: true},
					stories: [story],
					storyFormats: [format]
				});
				expect(
					screen.getByTestId(`mock-story-format-toolbar-${format.id}`)
				).toBeInTheDocument();
			});

			it("doesn't display the format toolbar when CodeMirror is enabled", () => {
				const story = fakeStory(1);
				const format = fakeLoadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({
					prefs: {useCodeMirror: false},
					stories: [story],
					storyFormats: [format]
				});
				expect(
					screen.queryByTestId(`mock-story-format-toolbar-${format.id}`)
				).not.toBeInTheDocument();
			});

			it('is accessible', async () => {
				const {container} = renderComponent();

				expect(await axe(container)).toHaveNoViolations();
			});
		});

		describe('the first time an error occurs', () => {
			it('disables story format extensions in the editor', () => {
				jest.spyOn(console, 'error').mockReturnValue();

				const story = fakeStory(1);
				const format = fakeLoadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({stories: [story], storyFormats: [format]});
				fireEvent.click(screen.getByText('throw error'));
				expect(
					screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
						.dataset.storyFormatExtensionsDisabled
				).toBe('true');
			});
		});

		describe('when an error occurs twice', () => {
			it('displays only an error message', () => {
				jest.spyOn(console, 'error').mockReturnValue();

				const story = fakeStory(1);
				const format = fakeLoadedStoryFormat({
					name: story.storyFormat,
					version: story.storyFormatVersion
				});

				renderComponent({stories: [story], storyFormats: [format]});
				fireEvent.click(screen.getByText('throw error'));
				fireEvent.click(screen.getByText('throw error'));
				expect(
					screen.getByText('dialogs.passageEdit.editorCrashed')
				).toBeInTheDocument();
				expect(
					screen.queryByTestId(`mock-passage-text-${story.passages[0].id}`)
				).not.toBeInTheDocument();
				expect(
					screen.queryByTestId(`mock-passage-toolbar-${story.passages[0].id}`)
				).not.toBeInTheDocument();
				expect(
					screen.queryByTestId(`mock-story-format-toolbar-${format.id}`)
				).not.toBeInTheDocument();
			});
		});
	});

	describe('the visible prop', () => {
		// The editor is kept around while it's hidden, e.g. in a tab that isn't
		// selected.

		function renderWithEditor(visible?: boolean, hasEditor = true) {
			const story = fakeStory(1);
			const format = fakeLoadedStoryFormat({
				name: story.storyFormat,
				version: story.storyFormatVersion
			});
			const editor = {focus: jest.fn(), refresh: jest.fn()};
			const tree = (visible?: boolean) => (
				<FakeStateProvider stories={[story]} storyFormats={[format]}>
					<TestPassageEditContents visible={visible} />
				</FakeStateProvider>
			);

			if (hasEditor) {
				mockEditor = editor;
			}

			const {rerender} = render(tree(visible));

			return {
				editor,
				story,
				setVisible: (visible?: boolean) => rerender(tree(visible))
			};
		}

		it("doesn't refresh or focus the editor when first rendered", () => {
			const {editor} = renderWithEditor();

			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
		});

		it("doesn't refresh or focus the editor when first rendered visible", () => {
			const {editor} = renderWithEditor(true);

			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
		});

		it("doesn't refresh or focus the editor when first rendered hidden", () => {
			const {editor} = renderWithEditor(false);

			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
		});

		it('still renders the editor when hidden', () => {
			const {story} = renderWithEditor(false);

			expect(
				screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
			).toBeInTheDocument();
		});

		it('refreshes, then focuses, the editor when it goes from hidden to visible', () => {
			const {editor, setVisible} = renderWithEditor(false);

			setVisible(true);
			expect(editor.refresh).toHaveBeenCalledTimes(1);
			expect(editor.focus).toHaveBeenCalledTimes(1);
			expect(editor.refresh.mock.invocationCallOrder[0]).toBeLessThan(
				editor.focus.mock.invocationCallOrder[0]
			);
		});

		it('does the same when the prop is removed after being false', () => {
			const {editor, setVisible} = renderWithEditor(false);

			setVisible(undefined);
			expect(editor.refresh).toHaveBeenCalledTimes(1);
			expect(editor.focus).toHaveBeenCalledTimes(1);
		});

		it("refreshes the editor, but leaves the focus alone, if it's on a tab", () => {
			const tab = document.createElement('div');

			tab.setAttribute('role', 'tab');
			tab.tabIndex = 0;
			document.body.appendChild(tab);

			try {
				const {editor, setVisible} = renderWithEditor(false);

				tab.focus();
				setVisible(true);
				expect(editor.refresh).toHaveBeenCalledTimes(1);
				expect(editor.focus).not.toHaveBeenCalled();
			} finally {
				tab.remove();
			}
		});

		it("doesn't refresh or focus the editor when it goes from visible to hidden", () => {
			const {editor, setVisible} = renderWithEditor(true);

			setVisible(false);
			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
		});

		it("doesn't refresh or focus the editor when rendered again without the prop changing", () => {
			const {editor, setVisible} = renderWithEditor(true);

			setVisible(true);
			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
			setVisible(false);
			setVisible(false);
			expect(editor.refresh).not.toHaveBeenCalled();
			expect(editor.focus).not.toHaveBeenCalled();
		});

		it("only refreshes and focuses the editor once when it's shown, even if rendered again", () => {
			const {editor, setVisible} = renderWithEditor(false);

			setVisible(true);
			setVisible(true);
			expect(editor.refresh).toHaveBeenCalledTimes(1);
			expect(editor.focus).toHaveBeenCalledTimes(1);
		});

		it('refreshes and focuses the editor every time it goes from hidden to visible', () => {
			const {editor, setVisible} = renderWithEditor(true);

			setVisible(false);
			setVisible(true);
			setVisible(false);
			setVisible(true);
			expect(editor.refresh).toHaveBeenCalledTimes(2);
			expect(editor.focus).toHaveBeenCalledTimes(2);
		});

		it("doesn't throw an error if there is no editor when it goes from hidden to visible", () => {
			const {editor, setVisible, story} = renderWithEditor(false, false);

			expect(() => setVisible(true)).not.toThrow();
			expect(editor.refresh).not.toHaveBeenCalled();
			expect(
				screen.getByTestId(`mock-passage-text-${story.passages[0].id}`)
			).toBeInTheDocument();
		});
	});

	describe('when the passage does not exist in state', () => {
		it('throws an error', () => {
			const errorSpy = jest.spyOn(console, 'error').mockReturnValue();

			const story = fakeStory(1);

			expect(() =>
				renderComponent({stories: [story]}, {passageId: 'nonexistent'})
			).toThrow();
			errorSpy.mockReset();
		});
	});
});
