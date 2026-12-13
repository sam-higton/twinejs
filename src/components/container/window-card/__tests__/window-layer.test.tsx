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

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
