import {render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {WindowLayer, WindowLayerProps} from '../window-layer';

describe('<WindowLayer>', () => {
	function renderComponent(props?: Partial<WindowLayerProps>) {
		return render(
			<WindowLayer {...props}>
				<div data-testid="window-layer-children" />
			</WindowLayer>
		);
	}

	it('renders its children', () => {
		renderComponent();
		expect(screen.getByTestId('window-layer-children')).toBeInTheDocument();
	});

	it('has the window-layer CSS class', () => {
		renderComponent();
		expect(
			screen.getByTestId('window-layer-children').parentElement
		).toHaveClass('window-layer');
	});

	it('adds the className prop to its CSS classes', () => {
		renderComponent({className: 'mock-class'});

		const layer = screen.getByTestId('window-layer-children').parentElement;

		expect(layer).toHaveClass('window-layer');
		expect(layer).toHaveClass('mock-class');
	});

	it('forwards a ref to its element', () => {
		const ref = React.createRef<HTMLDivElement>();

		render(
			<WindowLayer className="mock-class" ref={ref}>
				<div data-testid="window-layer-children" />
			</WindowLayer>
		);
		expect(ref.current).toBeInstanceOf(HTMLDivElement);
		expect(ref.current).toBe(
			screen.getByTestId('window-layer-children').parentElement
		);
		expect(ref.current).toHaveClass('window-layer');
	});

	it('forwards a callback ref, and clears it when removed', () => {
		const ref = jest.fn();
		const {unmount} = render(<WindowLayer ref={ref} />);

		expect(ref.mock.calls).toEqual([[expect.any(HTMLDivElement)]]);
		expect(ref.mock.calls[0][0]).toHaveClass('window-layer');
		unmount();
		expect(ref).toHaveBeenLastCalledWith(null);
	});

	it('renders without children', () => {
		const ref = React.createRef<HTMLDivElement>();

		render(<WindowLayer ref={ref} />);
		expect(ref.current).toBeEmptyDOMElement();
	});

	it('has a display name', () => {
		// Forwarding a ref would otherwise leave it anonymous in dev tools.

		expect(WindowLayer.displayName).toBe('WindowLayer');
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
