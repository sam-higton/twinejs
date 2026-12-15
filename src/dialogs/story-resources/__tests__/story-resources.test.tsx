import {act, fireEvent, render, screen, within} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {
	ResourceTooLargeError,
	StoryResource
} from '../../../store/persistence/remote/resources';
import {Story} from '../../../store/stories';
import {
	useStoryResources,
	UseStoryResourcesProps
} from '../../../store/use-story-resources';
import {FakeStateProvider, fakeStory} from '../../../test-util';
import {copyText} from '../../../util/copy-text';
import {isFloatingDialog} from '../../context';
import {
	StoryResourcesDialog,
	StoryResourcesDialogProps
} from '../story-resources';

jest.mock('../../../store/use-story-resources');
jest.mock('../../../util/copy-text');

function resource(
	name: string,
	kind: StoryResource['kind'] = 'image'
): StoryResource {
	return {kind, name, url: `https://mock-site/resources/MOCK/${name}`};
}

describe('<StoryResourcesDialog>', () => {
	const copyTextMock = copyText as jest.Mock;
	const useStoryResourcesMock = useStoryResources as jest.Mock;
	let hook: UseStoryResourcesProps;
	let story: Story;

	beforeEach(() => {
		story = fakeStory();
		hook = {
			dismissProblems: jest.fn(),
			problems: [],
			reload: jest.fn(),
			remove: jest.fn().mockResolvedValue(undefined),
			resources: [],
			upload: jest.fn().mockResolvedValue(undefined),
			uploading: 0
		};
		useStoryResourcesMock.mockImplementation(() => hook);
		copyTextMock.mockResolvedValue(undefined);
	});

	afterEach(() => jest.useRealTimers());

	function renderComponent(
		props?: Partial<StoryResourcesDialogProps>,
		stories: Story[] = [story]
	) {
		const onClose = jest.fn();

		return {
			onClose,
			...render(
				<FakeStateProvider stories={stories}>
					<StoryResourcesDialog
						collapsed={false}
						onChangeCollapsed={jest.fn()}
						onChangeHighlighted={jest.fn()}
						onChangeMaximized={jest.fn()}
						onChangeProps={jest.fn()}
						onClose={onClose}
						storyId={story.id}
						{...props}
					/>
				</FakeStateProvider>
			)
		};
	}

	function dropZone() {
		return screen.getByTestId('story-resources-drop-zone');
	}

	function dragData(files: File[], types = ['Files']) {
		return {dataTransfer: {files, types, dropEffect: 'none'}};
	}

	const files = [
		new File(['a'], 'a.png', {type: 'image/png'}),
		new File(['b'], 'b.js', {type: 'text/javascript'})
	];

	it('is a floating dialog', () => {
		expect(StoryResourcesDialog.floating).toBe(true);
		expect(isFloatingDialog({component: StoryResourcesDialog})).toBe(true);
	});

	it('displays a window titled with the story', () => {
		renderComponent();
		expect(
			screen.getByRole('dialog', {name: 'dialogs.storyResources.title'})
		).toBeInTheDocument();
	});

	it("shows the resources of the story's IFID", () => {
		renderComponent();
		expect(useStoryResourcesMock.mock.calls[0][0].ifid).toBe(story.ifid);
	});

	it('closes itself if the story no longer exists', () => {
		const {onClose} = renderComponent({}, []);

		expect(onClose).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
	});

	it('calls the onClose prop when the close button is clicked', () => {
		const {onClose} = renderComponent();

		fireEvent.click(screen.getByRole('button', {name: 'common.close'}));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	describe('the list', () => {
		it('says so while resources are loading', () => {
			hook.resources = undefined;
			renderComponent();
			expect(
				screen.getByText('dialogs.storyResources.loading')
			).toBeInTheDocument();
			expect(screen.queryByRole('list')).not.toBeInTheDocument();
		});

		it("says so if there aren't any", () => {
			renderComponent();
			expect(
				screen.getByText('dialogs.storyResources.none')
			).toBeInTheDocument();
		});

		it('shows the error, and a way to try again, if loading failed', () => {
			hook.resources = undefined;
			hook.loadError = new Error('mock-error');
			renderComponent();
			expect(
				screen.getByText('dialogs.storyResources.loadFailed')
			).toBeInTheDocument();
			expect(hook.reload).not.toHaveBeenCalled();
			fireEvent.click(
				screen.getByRole('button', {name: 'dialogs.storyResources.tryAgain'})
			);
			expect(hook.reload).toHaveBeenCalledTimes(1);
		});

		it('shows the name and address of each resource', () => {
			hook.resources = [resource('a.png'), resource('b.js', 'script')];
			renderComponent();

			const items = screen.getAllByRole('listitem');

			expect(items.length).toBe(2);
			expect(within(items[0]).getByText('a.png')).toBeInTheDocument();
			expect(
				within(items[0]).getByText(hook.resources[0].url)
			).toBeInTheDocument();
			expect(within(items[1]).getByText('b.js')).toBeInTheDocument();
		});

		it('shows a picture of images only', () => {
			hook.resources = [
				resource('a.png'),
				resource('b.js', 'script'),
				resource('c.css', 'style'),
				resource('d.mp3', 'audio'),
				resource('e.bin', 'other')
			];
			renderComponent();

			const images = document.querySelectorAll('.story-resource img');

			expect(images.length).toBe(1);
			expect(images[0]).toHaveAttribute('src', hook.resources[0].url);
			expect(images[0]).toHaveAttribute('alt', '');
			expect(
				document.querySelectorAll('.story-resource-thumbnail svg').length
			).toBe(4);
		});
	});

	describe('clicking a resource', () => {
		beforeEach(() => {
			hook.resources = [resource('a.png'), resource('b.png')];
		});

		it('copies its address and says so for a while', async () => {
			jest.useFakeTimers();
			renderComponent();
			fireEvent.click(
				screen.getByRole('button', {name: /a\.png/, hidden: false})
			);
			await act(async () => {});
			expect(copyTextMock.mock.calls).toEqual([[hook.resources![0].url]]);

			const items = screen.getAllByRole('listitem');

			expect(
				within(items[0]).getByText('dialogs.storyResources.copied')
			).toBeInTheDocument();
			expect(
				within(items[1]).queryByText('dialogs.storyResources.copied')
			).not.toBeInTheDocument();
			act(() => {
				jest.advanceTimersByTime(2000);
			});
			expect(
				screen.queryByText('dialogs.storyResources.copied')
			).not.toBeInTheDocument();
			expect(
				within(items[0]).getByText(hook.resources![0].url)
			).toBeInTheDocument();
		});

		it('shows the address to copy by hand if it could not be copied', async () => {
			copyTextMock.mockRejectedValue(new Error('mock-error'));
			renderComponent();
			fireEvent.click(document.querySelectorAll('.story-resource')[1]);
			expect(
				await screen.findByText('dialogs.storyResources.copyFailed')
			).toBeInTheDocument();
			expect(
				screen.queryByText('dialogs.storyResources.copied')
			).not.toBeInTheDocument();
		});
	});

	describe('deleting a resource', () => {
		beforeEach(() => {
			hook.resources = [resource('a.png'), resource('b.png')];
		});

		it('asks first', () => {
			renderComponent();
			fireEvent.click(
				screen.getAllByRole('button', {
					name: 'dialogs.storyResources.delete'
				})[1]
			);
			expect(hook.remove).not.toHaveBeenCalled();
			expect(
				screen.getByText('dialogs.storyResources.deletePrompt')
			).toBeInTheDocument();
			fireEvent.click(screen.getByRole('button', {name: 'common.cancel'}));
			expect(hook.remove).not.toHaveBeenCalled();
		});

		it('deletes it once confirmed', () => {
			renderComponent();
			fireEvent.click(
				screen.getAllByRole('button', {
					name: 'dialogs.storyResources.delete'
				})[1]
			);
			fireEvent.click(screen.getByRole('button', {name: 'common.delete'}));
			expect((hook.remove as jest.Mock).mock.calls).toEqual([['b.png']]);
		});

		it("doesn't copy its address", () => {
			renderComponent();
			fireEvent.click(
				screen.getAllByRole('button', {
					name: 'dialogs.storyResources.delete'
				})[0]
			);
			expect(copyTextMock).not.toHaveBeenCalled();
		});
	});

	describe('uploading', () => {
		it('uploads files dropped on the window', () => {
			renderComponent();
			fireEvent.drop(dropZone(), dragData(files));
			expect((hook.upload as jest.Mock).mock.calls).toEqual([[files]]);
		});

		it('uploads files chosen with the upload button', () => {
			renderComponent();

			const input = screen.getByLabelText('dialogs.storyResources.upload', {
				selector: 'input'
			}) as HTMLInputElement;
			const clickSpy = jest.spyOn(input, 'click');

			fireEvent.click(
				screen.getByRole('button', {name: 'dialogs.storyResources.upload'})
			);
			expect(clickSpy).toHaveBeenCalledTimes(1);
			expect(input).toHaveAttribute('type', 'file');
			expect(input.multiple).toBe(true);
			fireEvent.change(input, {target: {files}});
			expect((hook.upload as jest.Mock).mock.calls).toEqual([[files]]);
		});

		it('ignores things dropped on it that are not files', () => {
			renderComponent();
			fireEvent.drop(dropZone(), dragData([], ['text/plain']));
			expect(hook.upload).not.toHaveBeenCalled();
		});

		it('shows where to drop while files are dragged over it, including over what it contains', () => {
			hook.resources = [resource('a.png')];
			renderComponent();
			expect(
				screen.queryByText('dialogs.storyResources.dropHere')
			).not.toBeInTheDocument();
			fireEvent.dragEnter(dropZone(), dragData(files));
			expect(dropZone()).toHaveClass('drop-target');
			expect(
				screen.getByText('dialogs.storyResources.dropHere')
			).toBeInTheDocument();

			// Moving onto a child enters it before leaving the parent.

			fireEvent.dragEnter(screen.getByRole('list'), dragData(files));
			fireEvent.dragLeave(dropZone(), dragData(files));
			expect(dropZone()).toHaveClass('drop-target');
			fireEvent.dragLeave(screen.getByRole('list'), dragData(files));
			expect(dropZone()).not.toHaveClass('drop-target');
			expect(
				screen.queryByText('dialogs.storyResources.dropHere')
			).not.toBeInTheDocument();
		});

		it('stops showing where to drop once files are dropped', () => {
			renderComponent();
			fireEvent.dragEnter(dropZone(), dragData(files));
			fireEvent.drop(dropZone(), dragData(files));
			expect(dropZone()).not.toHaveClass('drop-target');
		});

		it("doesn't react to other things being dragged over it", () => {
			renderComponent();
			fireEvent.dragEnter(dropZone(), dragData([], ['text/plain']));
			expect(dropZone()).not.toHaveClass('drop-target');
		});

		it('accepts files being dragged over it, and nothing else', () => {
			renderComponent();

			const dragOver = (types: string[]) => {
				const event = new Event('dragover', {bubbles: true, cancelable: true});

				Object.assign(event, dragData([], types));
				dropZone().dispatchEvent(event);
				return event.defaultPrevented;
			};

			expect(dragOver(['Files'])).toBe(true);
			expect(dragOver(['text/plain'])).toBe(false);
		});

		it('says how many files are being uploaded', () => {
			hook.uploading = 3;
			renderComponent();
			expect(
				screen.getByText('dialogs.storyResources.uploading')
			).toBeInTheDocument();
		});

		it("doesn't say anything about uploading when nothing is", () => {
			renderComponent();
			expect(
				screen.queryByText('dialogs.storyResources.uploading')
			).not.toBeInTheDocument();
		});

		it('shows what went wrong, and forgets it when dismissed', () => {
			hook.problems = [
				{error: new Error('mock-error'), name: 'a.png'},
				{error: new ResourceTooLargeError('b.png', 1), name: 'b.png'}
			];
			renderComponent();
			expect(
				screen.getByText('dialogs.storyResources.problem')
			).toBeInTheDocument();
			expect(
				screen.getByText('dialogs.storyResources.tooLarge')
			).toBeInTheDocument();

			const problems = document.querySelector(
				'.story-resources-problems'
			)!.parentElement!;

			fireEvent.click(
				within(problems).getByRole('button', {name: 'common.close'})
			);
			expect(hook.dismissProblems).toHaveBeenCalledTimes(1);
		});
	});

	describe('while open', () => {
		function dropOnPage(types: string[]) {
			const event = new Event('drop', {bubbles: true, cancelable: true});

			Object.assign(event, dragData([], types));
			document.body.dispatchEvent(event);
			return event.defaultPrevented;
		}

		it('stops a file dropped elsewhere on the page from replacing the app', () => {
			renderComponent();
			expect(dropOnPage(['Files'])).toBe(true);
			expect(hook.upload).not.toHaveBeenCalled();
		});

		it("doesn't interfere with other things being dropped", () => {
			renderComponent();
			expect(dropOnPage(['text/plain'])).toBe(false);
		});

		it('stops doing that once closed', () => {
			const {unmount} = renderComponent();

			unmount();
			expect(dropOnPage(['Files'])).toBe(false);
		});
	});

	it('is accessible', async () => {
		hook.resources = [resource('a.png'), resource('b.js', 'script')];
		hook.uploading = 1;

		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
