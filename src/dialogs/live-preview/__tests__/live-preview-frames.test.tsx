import {fireEvent, render} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {previewStorageMessageType} from '../../../util/preview';
import {
	LivePreviewFrames,
	LivePreviewFramesProps
} from '../live-preview-frames';

describe('<LivePreviewFrames>', () => {
	function renderComponent(props?: Partial<LivePreviewFramesProps>) {
		const allProps: LivePreviewFramesProps = {
			html: '<p>mock-html</p>',
			title: 'mock-title',
			...props
		};
		const result = render(<LivePreviewFrames {...allProps} />);

		return {
			...result,
			frames: () => Array.from(result.container.querySelectorAll('iframe')),
			rerenderWith: (newProps: Partial<LivePreviewFramesProps>) =>
				result.rerender(<LivePreviewFrames {...allProps} {...newProps} />)
		};
	}

	it('renders a frame containing the HTML', () => {
		const {frames} = renderComponent({html: '<p>mock-html</p>'});

		expect(frames().length).toBe(1);
		expect(frames()[0].getAttribute('srcdoc')).toBe('<p>mock-html</p>');
	});

	it('gives the frame the title', () => {
		const {frames} = renderComponent({title: 'mock-title'});

		expect(frames()[0].getAttribute('title')).toBe('mock-title');
	});

	it('sandboxes the frame so that it can run scripts, but not as the same origin as the app', () => {
		const {frames} = renderComponent();
		const sandbox = frames()[0].getAttribute('sandbox')!.split(/\s+/);

		expect(sandbox).toContain('allow-scripts');
		expect(sandbox).not.toContain('allow-same-origin');
		expect(sandbox).not.toContain('allow-top-navigation');
		expect(sandbox).not.toContain('allow-popups-to-escape-sandbox');
	});

	it('hides the frame until it loads', () => {
		const {frames} = renderComponent();

		expect(frames()[0]).toHaveClass('loading');
		expect(frames()[0]).toHaveAttribute('aria-hidden', 'true');
		fireEvent.load(frames()[0]);
		expect(frames().length).toBe(1);
		expect(frames()[0]).not.toHaveClass('loading');
		expect(frames()[0]).toHaveAttribute('aria-hidden', 'false');
	});

	it("doesn't reload when rerendered with the same props", () => {
		const {frames, rerenderWith} = renderComponent();
		const frame = frames()[0];

		fireEvent.load(frame);
		rerenderWith({});
		expect(frames()).toEqual([frame]);
	});

	describe('when the HTML changes', () => {
		it('keeps showing the existing frame while a new one loads', () => {
			const {frames, rerenderWith} = renderComponent({html: 'mock-old'});
			const oldFrame = frames()[0];

			fireEvent.load(oldFrame);
			rerenderWith({html: 'mock-new'});
			expect(frames().length).toBe(2);
			expect(frames()[0]).toBe(oldFrame);
			expect(frames()[0].getAttribute('srcdoc')).toBe('mock-old');
			expect(frames()[0]).not.toHaveClass('loading');
			expect(frames()[0]).toHaveAttribute('aria-hidden', 'false');
			expect(frames()[1].getAttribute('srcdoc')).toBe('mock-new');
			expect(frames()[1]).toHaveClass('loading');
			expect(frames()[1]).toHaveAttribute('aria-hidden', 'true');
		});

		it('replaces the existing frame once the new one loads', () => {
			const {frames, rerenderWith} = renderComponent({html: 'mock-old'});

			fireEvent.load(frames()[0]);
			rerenderWith({html: 'mock-new'});

			const newFrame = frames()[1];

			fireEvent.load(newFrame);
			expect(frames()).toEqual([newFrame]);
			expect(newFrame.getAttribute('srcdoc')).toBe('mock-new');
			expect(newFrame).not.toHaveClass('loading');
			expect(newFrame).toHaveAttribute('aria-hidden', 'false');
		});

		it('discards a frame that was still loading', () => {
			const {frames, rerenderWith} = renderComponent({html: 'mock-old'});
			const oldFrame = frames()[0];

			fireEvent.load(oldFrame);
			rerenderWith({html: 'mock-new-1'});
			rerenderWith({html: 'mock-new-2'});
			expect(frames().length).toBe(2);
			expect(frames()[0]).toBe(oldFrame);
			expect(frames()[1].getAttribute('srcdoc')).toBe('mock-new-2');
			fireEvent.load(frames()[1]);
			expect(frames().length).toBe(1);
			expect(frames()[0].getAttribute('srcdoc')).toBe('mock-new-2');
		});

		it('discards the first frame if it never loaded', () => {
			const {frames, rerenderWith} = renderComponent({html: 'mock-old'});

			rerenderWith({html: 'mock-new'});
			expect(frames().length).toBe(1);
			expect(frames()[0].getAttribute('srcdoc')).toBe('mock-new');
		});
	});

	describe('when the reloadKey prop changes', () => {
		it('loads the same HTML in a new frame', () => {
			const {frames, rerenderWith} = renderComponent({
				html: 'mock-html',
				reloadKey: 0
			});
			const oldFrame = frames()[0];

			fireEvent.load(oldFrame);
			rerenderWith({reloadKey: 1});
			expect(frames().length).toBe(2);
			expect(frames()[0]).toBe(oldFrame);
			expect(frames()[1].getAttribute('srcdoc')).toBe('mock-html');
			expect(frames()[1]).toHaveClass('loading');

			const newFrame = frames()[1];

			fireEvent.load(newFrame);
			expect(frames()).toEqual([newFrame]);
		});
	});

	describe('when the story changes what it has in storage', () => {
		const storage = {localStorage: {a: '1'}, sessionStorage: {b: '2'}};

		// Dispatches a message as though a window had posted it to ours.

		function post(source: Window | null, data: unknown = message(storage)) {
			const event = new MessageEvent('message', {data});

			Object.defineProperty(event, 'source', {value: source});
			fireEvent(window, event);
		}

		function message(value: unknown) {
			return {type: previewStorageMessageType, storage: JSON.stringify(value)};
		}

		it('calls the onStorageChange prop with the storage', () => {
			const onStorageChange = jest.fn();
			const {frames} = renderComponent({onStorageChange});

			post(frames()[0].contentWindow);
			expect(onStorageChange.mock.calls).toEqual([[storage]]);
		});

		it('listens to a frame that is still loading', () => {
			const onStorageChange = jest.fn();
			const {frames} = renderComponent({onStorageChange});

			expect(frames()[0]).toHaveClass('loading');
			post(frames()[0].contentWindow);
			expect(onStorageChange).toHaveBeenCalledTimes(1);
		});

		it('only listens to the newest frame while one is replacing another', () => {
			const onStorageChange = jest.fn();
			const {frames, rerenderWith} = renderComponent({onStorageChange});

			fireEvent.load(frames()[0]);
			rerenderWith({html: '<p>changed</p>', onStorageChange});
			expect(frames().length).toBe(2);
			post(frames()[0].contentWindow);
			expect(onStorageChange).not.toHaveBeenCalled();
			post(frames()[1].contentWindow);
			expect(onStorageChange).toHaveBeenCalledTimes(1);
		});

		it('ignores messages from other windows', () => {
			const onStorageChange = jest.fn();

			renderComponent({onStorageChange});

			const other = document.createElement('iframe');

			document.body.appendChild(other);

			try {
				post(other.contentWindow);
				post(window);
				post(null);
			} finally {
				other.remove();
			}

			expect(onStorageChange).not.toHaveBeenCalled();
		});

		it.each([
			['a message about something else', {type: 'other'}],
			['a string', 'twine-preview-storage'],
			['nothing', null],
			[
				'storage that is not usable',
				{type: previewStorageMessageType, storage: '{bad'}
			]
		])('ignores %s from the frame', (_, data) => {
			const onStorageChange = jest.fn();
			const {frames} = renderComponent({onStorageChange});

			post(frames()[0].contentWindow, data);
			expect(onStorageChange).not.toHaveBeenCalled();
		});

		it('calls the most recent onStorageChange prop', () => {
			const first = jest.fn();
			const second = jest.fn();
			const {frames, rerenderWith} = renderComponent({onStorageChange: first});

			rerenderWith({onStorageChange: second});
			post(frames()[0].contentWindow);
			expect(first).not.toHaveBeenCalled();
			expect(second).toHaveBeenCalledTimes(1);
		});

		it("doesn't reload the preview", () => {
			const {frames} = renderComponent({onStorageChange: jest.fn()});
			const frame = frames()[0];

			post(frame.contentWindow);
			expect(frames()).toEqual([frame]);
		});

		it("doesn't throw an error if the onStorageChange prop isn't set", () => {
			const {frames} = renderComponent();

			expect(() => post(frames()[0].contentWindow)).not.toThrow();
		});

		it('stops listening when unmounted', () => {
			const onStorageChange = jest.fn();
			const {frames, unmount} = renderComponent({onStorageChange});
			const source = frames()[0].contentWindow;

			unmount();
			post(source);
			expect(onStorageChange).not.toHaveBeenCalled();
		});
	});

	it('is accessible', async () => {
		const {container, frames} = renderComponent();

		fireEvent.load(frames()[0]);
		expect(await axe(container)).toHaveNoViolations();
	});
});
