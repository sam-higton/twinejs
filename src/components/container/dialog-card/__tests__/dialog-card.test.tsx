import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {DialogCard, DialogCardProps} from '../dialog-card';

describe('<DialogCard>', () => {
	function renderComponent(props?: Partial<DialogCardProps>) {
		return render(
			<DialogCard
				collapsed={false}
				headerLabel="mock-header-label"
				maximizable={true}
				maximized={false}
				onChangeCollapsed={jest.fn()}
				onChangeHighlighted={jest.fn()}
				onChangeMaximized={jest.fn()}
				onClose={jest.fn()}
				{...props}
			>
				<div data-testid="dialog-card-children" />
			</DialogCard>
		);
	}

	it('displays the header label', () => {
		renderComponent();
		expect(screen.getByText('mock-header-label')).toBeInTheDocument();
	});

	it('uses the header display label instead of label when provided', () => {
		renderComponent({
			headerDisplayLabel: <div data-testid="mock-header-display-label" />
		});
		expect(screen.getByTestId('mock-header-display-label')).toBeInTheDocument();
		expect(screen.queryByText('mock-header-label')).not.toBeInTheDocument();
	});

	it('shows a maximize button when the maximized prop is true', () => {
		renderComponent({maximizable: true});
		expect(screen.getByLabelText('common.maximize')).toBeInTheDocument();
	});

	it('hides the maximize button when the maximized prop is false', () => {
		renderComponent({maximizable: false});
		expect(screen.queryByLabelText('common.maximize')).not.toBeInTheDocument();
	});

	it('adds a CSS class when highlighted', () => {
		renderComponent({highlighted: true});
		expect(
			document.querySelector('.dialog-card')?.classList.contains('highlighted')
		).toBe(true);
	});

	it("doesn't add a CSS class when unhighlighted", () => {
		renderComponent({highlighted: false});
		expect(
			document.querySelector('.dialog-card')?.classList.contains('highlighted')
		).toBe(false);
	});

	it('adds a CSS class when maximized', () => {
		renderComponent({maximized: true});
		expect(
			document.querySelector('.dialog-card')?.classList.contains('maximized')
		).toBe(true);
	});

	it("doesn't add a CSS class when unmaximized", () => {
		renderComponent({maximized: false});
		expect(
			document.querySelector('.dialog-card')?.classList.contains('maximized')
		).toBe(false);
	});

	it('calls the onChangeMaximized prop with true when the maximize button is clicked', () => {
		const onChangeMaximized = jest.fn();

		renderComponent({onChangeMaximized});
		expect(onChangeMaximized).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.maximize'));
		expect(onChangeMaximized.mock.calls).toEqual([[true]]);
	});

	it('calls the onChangeMaximized prop with false when the unmaximize button is clicked', () => {
		const onChangeMaximized = jest.fn();

		renderComponent({maximized: true, onChangeMaximized});
		expect(onChangeMaximized).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.unmaximize'));
		expect(onChangeMaximized.mock.calls).toEqual([[false]]);
	});

	it('calls the onChangeCollapsed prop when the collapse button is clicked when uncollapsed', () => {
		const onChangeCollapsed = jest.fn();

		renderComponent({onChangeCollapsed});
		expect(onChangeCollapsed).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.collapse'));
		expect(onChangeCollapsed.mock.calls).toEqual([[true]]);
	});

	it('calls the onChangeCollapsed prop when the collpase button is clicked when collapsed', () => {
		const onChangeCollapsed = jest.fn();

		renderComponent({onChangeCollapsed, collapsed: true});
		expect(onChangeCollapsed).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.expand'));
		expect(onChangeCollapsed.mock.calls).toEqual([[false]]);
	});


	it('calls the onClose prop when the close button is clicked', () => {
		const onClose = jest.fn();

		renderComponent({onClose});
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getByLabelText('common.close'));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('calls the onClose prop when the Escape key is pressed', () => {
		const onClose = jest.fn();

		renderComponent({onClose});
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(screen.getByTestId('dialog-card-children'), {
			key: 'Escape',
			code: 'Escape',
			keyCode: 27,
			charCode: 27
		});
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('displays its children when expanded', () => {
		renderComponent({collapsed: false});
		expect(screen.getByTestId('dialog-card-children')).toBeInTheDocument();
	});

	it('does not display children when collapsed', () => {
		renderComponent({collapsed: true});
		expect(
			screen.queryByTestId('dialog-card-children')
		).not.toBeInTheDocument();
	});

	it('shows an error message if its children throw an error', () => {
		jest.spyOn(console, 'error').mockReturnValue();

		const BadComponent = () => {
			throw new Error();
		};

		render(
			<DialogCard
				collapsed={false}
				headerLabel="mock-header-label"
				onChangeCollapsed={jest.fn()}
				onChangeHighlighted={jest.fn()}
				onChangeMaximized={jest.fn()}
				onClose={jest.fn()}
			>
				<BadComponent />
			</DialogCard>
		);
		expect(screen.getByText('mock-header-label')).toBeInTheDocument();
		expect(screen.getByLabelText('common.close')).toBeInTheDocument();
		expect(
			screen.getByText('components.dialogCard.contentsCrashed')
		).toBeInTheDocument();
	});

	describe('layering', () => {
		function renderCard(props?: Partial<DialogCardProps>) {
			return (
				<DialogCard
					collapsed={false}
					headerLabel="mock-header-label"
					onChangeCollapsed={jest.fn()}
					onChangeHighlighted={jest.fn()}
					onChangeMaximized={jest.fn()}
					onClose={jest.fn()}
					{...props}
				/>
			);
		}

		function zIndex(name: string) {
			return parseInt(screen.getByRole('dialog', {name}).style.zIndex);
		}

		it('has a z-index', () => {
			renderComponent();
			expect(zIndex('mock-header-label')).not.toBeNaN();
		});

		it('keeps the same z-index when rerendered', () => {
			const {rerender} = render(renderCard());
			const before = zIndex('mock-header-label');

			rerender(renderCard({collapsed: true}));
			expect(zIndex('mock-header-label')).toBe(before);
		});

		it('is created in front of existing cards', () => {
			render(renderCard({headerLabel: 'first'}));
			render(renderCard({headerLabel: 'second'}));
			expect(zIndex('second')).toBeGreaterThan(zIndex('first'));
		});

		it('moves in front of other cards when a pointer is pressed inside it', () => {
			render(renderCard({headerLabel: 'first'}));
			render(renderCard({headerLabel: 'second'}));
			fireEvent.pointerDown(screen.getByText('first'));
			expect(zIndex('first')).toBeGreaterThan(zIndex('second'));

			// ... and the other card can be brought back.

			fireEvent.pointerDown(screen.getByText('second'));
			expect(zIndex('second')).toBeGreaterThan(zIndex('first'));
		});

		it("doesn't change z-index when a pointer is pressed inside it if it's already in front", () => {
			render(renderCard({headerLabel: 'first'}));
			render(renderCard({headerLabel: 'second'}));

			const before = zIndex('second');

			fireEvent.pointerDown(screen.getByText('second'));
			expect(zIndex('second')).toBe(before);
		});

		it('moves in front of other cards when it becomes highlighted', () => {
			const {rerender} = render(renderCard({headerLabel: 'first'}));

			render(renderCard({headerLabel: 'second'}));
			expect(zIndex('first')).toBeLessThan(zIndex('second'));
			rerender(renderCard({headerLabel: 'first', highlighted: true}));
			expect(zIndex('first')).toBeGreaterThan(zIndex('second'));
		});

		it("doesn't move behind other cards when it stops being highlighted", () => {
			const {rerender} = render(
				renderCard({headerLabel: 'first', highlighted: true})
			);

			render(renderCard({headerLabel: 'second'}));
			rerender(renderCard({headerLabel: 'first', highlighted: true}));

			// The card was highlighted on creation, before the second existed, so
			// it's behind. Toggling highlight should raise it once.

			rerender(renderCard({headerLabel: 'first', highlighted: false}));
			rerender(renderCard({headerLabel: 'first', highlighted: true}));

			const raised = zIndex('first');

			expect(raised).toBeGreaterThan(zIndex('second'));
			rerender(renderCard({headerLabel: 'first', highlighted: false}));
			expect(zIndex('first')).toBe(raised);
		});
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
