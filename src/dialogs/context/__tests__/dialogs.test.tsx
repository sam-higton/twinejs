import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {PrefsState} from '../../../store/prefs';
import {FakeStateProvider} from '../../../test-util';
import {Dialogs} from '../dialogs';
import {DialogsContext, DialogsContextProps} from '../dialogs-context';
import {FloatingDialogComponent} from '../floating-dialogs';

const MockComponent: React.FC<{
	collapsed?: boolean;
	highlighted?: boolean;
	maximized?: boolean;
}> = ({children, collapsed, highlighted, maximized}) => (
	<div
		data-testid="mock-component"
		data-collapsed={collapsed}
		data-highlighted={highlighted}
		data-maximized={maximized}
	>
		{children}
	</div>
);

const MockFloatingComponent: React.FC<{
	collapsed?: boolean;
	highlighted?: boolean;
	maximized?: boolean;
	onClose?: () => void;
}> &
	FloatingDialogComponent = ({
	children,
	collapsed,
	highlighted,
	maximized,
	onClose
}) => (
	<div
		data-testid="mock-floating-component"
		data-collapsed={collapsed}
		data-highlighted={highlighted}
		data-maximized={maximized}
	>
		{children}
		<button onClick={onClose}>mock-floating-close</button>
	</div>
);

MockFloatingComponent.floating = true;

describe('<Dialogs>', () => {
	function renderComponent(
		context?: Partial<DialogsContextProps>,
		prefsContext?: Partial<PrefsState>
	) {
		return render(
			<FakeStateProvider prefs={prefsContext}>
				<DialogsContext.Provider
					value={{dialogs: [], dispatch: jest.fn(), ...context}}
				>
					<Dialogs />
				</DialogsContext.Provider>
			</FakeStateProvider>
		);
	}

	describe('when the list of dialogs changes', () => {
		// A component that remembers how many times it's been clicked, so we can
		// tell whether it's been rebuilt.

		const MockStatefulComponent: React.FC<{name: string}> = ({name}) => {
			const [count, setCount] = React.useState(0);

			return (
				<button onClick={() => setCount(count => count + 1)}>
					{name}: {count}
				</button>
			);
		};

		const OtherMockStatefulComponent: React.FC<{name: string}> = props => (
			<MockStatefulComponent {...props} />
		);

		function dialog(
			component: React.ComponentType<any>,
			props: Record<string, any>
		) {
			return {
				component,
				props,
				collapsed: false,
				highlighted: false,
				maximized: false
			};
		}

		function renderDialogs(dialogs: DialogsContextProps['dialogs']) {
			return (
				<FakeStateProvider>
					<DialogsContext.Provider value={{dialogs, dispatch: jest.fn()}}>
						<Dialogs />
					</DialogsContext.Provider>
				</FakeStateProvider>
			);
		}

		it("keeps a dialog's state when one before it closes", () => {
			const first = dialog(MockStatefulComponent, {name: 'first'});
			const second = dialog(OtherMockStatefulComponent, {name: 'second'});
			const {rerender} = render(renderDialogs([first, second]));

			fireEvent.click(screen.getByText('second: 0'));
			expect(screen.getByText('second: 1')).toBeInTheDocument();
			rerender(renderDialogs([second]));
			expect(screen.getByText('second: 1')).toBeInTheDocument();
		});

		it("keeps a dialog's state when one of the same kind before it closes", () => {
			const first = dialog(MockStatefulComponent, {name: 'first'});
			const second = dialog(MockStatefulComponent, {name: 'second'});
			const {rerender} = render(renderDialogs([first, second]));

			fireEvent.click(screen.getByText('second: 0'));
			rerender(renderDialogs([second]));
			expect(screen.getByText('second: 1')).toBeInTheDocument();
		});

		it("keeps a dialog's state when its props change", () => {
			const first = dialog(MockStatefulComponent, {name: 'first'});
			const second = dialog(OtherMockStatefulComponent, {name: 'second'});
			const {rerender} = render(renderDialogs([first, second]));

			fireEvent.click(screen.getByText('second: 0'));
			rerender(
				renderDialogs([
					first,
					dialog(OtherMockStatefulComponent, {name: 'renamed'})
				])
			);
			expect(screen.getByText('renamed: 1')).toBeInTheDocument();
		});

		it('gives a new dialog fresh state, even if it takes the place of a closed one', () => {
			const first = dialog(MockStatefulComponent, {name: 'first'});
			const {rerender} = render(renderDialogs([first]));

			fireEvent.click(screen.getByText('first: 0'));
			rerender(
				renderDialogs([dialog(OtherMockStatefulComponent, {name: 'second'})])
			);
			expect(screen.getByText('second: 0')).toBeInTheDocument();
		});
	});

	it('renders all dialogs in context', () => {
		renderComponent({
			dialogs: [
				{
					collapsed: false,
					component: MockComponent,
					highlighted: false,
					maximized: false,
					props: {children: 'mock child 1'}
				},
				{
					collapsed: false,
					component: MockComponent,
					highlighted: false,
					maximized: false,
					props: {children: 'mock child 2'}
				}
			]
		});

		expect(screen.getByText('mock child 1')).toBeInTheDocument();
		expect(screen.getByText('mock child 2')).toBeInTheDocument();
	});

	it('sets the collapsed prop on the dialog component', () => {
		renderComponent({
			dialogs: [
				{
					collapsed: true,
					component: MockComponent,
					highlighted: false,
					maximized: false,
					props: {children: 'mock child 1'}
				}
			]
		});

		expect(screen.getByTestId('mock-component').dataset.collapsed).toBe('true');
	});

	it('sets the highlighted prop on the dialog component', () => {
		renderComponent({
			dialogs: [
				{
					collapsed: true,
					component: MockComponent,
					highlighted: true,
					maximized: false,
					props: {children: 'mock child 1'}
				}
			]
		});

		expect(screen.getByTestId('mock-component').dataset.highlighted).toBe(
			'true'
		);
	});

	it('sets the maximized prop on the dialog component', () => {
		renderComponent({
			dialogs: [
				{
					collapsed: true,
					component: MockComponent,
					highlighted: false,
					maximized: true,
					props: {children: 'mock child 1'}
				}
			]
		});

		expect(screen.getByTestId('mock-component').dataset.maximized).toBe('true');
	});

	it('wraps a maximized dialog in a container that fills the page if it is the only dialog', () => {
		renderComponent({
			dialogs: [
				{
					collapsed: false,
					component: MockComponent,
					highlighted: false,
					maximized: true,
					props: {children: 'mock child 1'}
				}
			]
		});

		const wrapper = screen.getByTestId('mock-component').parentElement!;

		expect(wrapper).toHaveClass('maximized');
		expect(wrapper.style.marginRight).toBe('0px');
	});

	it('leaves room beside a maximized dialog if there are other docked dialogs', () => {
		renderComponent(
			{
				dialogs: [
					{
						collapsed: false,
						component: MockComponent,
						highlighted: false,
						maximized: true,
						props: {children: 'mock child 1'}
					},
					{
						collapsed: false,
						component: MockComponent,
						highlighted: false,
						maximized: false,
						props: {children: 'mock child 2'}
					}
				]
			},
			{dialogWidth: 600}
		);

		const wrapper = screen.getByText('mock child 1').parentElement!;

		expect(wrapper).toHaveClass('maximized');
		expect(wrapper.style.marginRight).not.toBe('0px');
		expect(screen.getByText('mock child 2').parentElement).not.toHaveClass(
			'maximized'
		);
	});

	describe('when a dialog component is floating', () => {
		it('renders it', () => {
			renderComponent({
				dialogs: [
					{
						collapsed: false,
						component: MockFloatingComponent,
						highlighted: false,
						maximized: false,
						props: {children: 'mock floating child'}
					}
				]
			});

			expect(screen.getByText('mock floating child')).toBeInTheDocument();
			expect(screen.getByTestId('mock-floating-component')).toBeInTheDocument();
		});

		it('renders it directly inside the dialogs container alongside docked dialogs', () => {
			renderComponent({
				dialogs: [
					{
						collapsed: false,
						component: MockComponent,
						highlighted: false,
						maximized: false,
						props: {children: 'mock child 1'}
					},
					{
						collapsed: false,
						component: MockFloatingComponent,
						highlighted: false,
						maximized: false,
						props: {children: 'mock floating child'}
					}
				]
			});

			// eslint-disable-next-line testing-library/no-node-access
			const container = document.querySelector('.dialogs');

			expect(container).toBeInTheDocument();
			expect(screen.getByTestId('mock-component').parentElement).toBe(
				container
			);
			expect(screen.getByTestId('mock-floating-component').parentElement).toBe(
				container
			);
		});

		it("doesn't wrap it in a maximized container even if its maximized state is true", () => {
			renderComponent({
				dialogs: [
					{
						collapsed: false,
						component: MockFloatingComponent,
						highlighted: false,
						maximized: true,
						props: {children: 'mock floating child'}
					}
				]
			});

			// eslint-disable-next-line testing-library/no-node-access
			expect(document.querySelector('.maximized')).not.toBeInTheDocument();
			expect(
				screen.getByTestId('mock-floating-component').parentElement
			).toHaveClass('dialogs');
		});

		it('passes it management props', () => {
			const dispatch = jest.fn();

			renderComponent({
				dispatch,
				dialogs: [
					{
						collapsed: false,
						component: MockComponent,
						highlighted: false,
						maximized: false,
						props: {children: 'mock child 1'}
					},
					{
						collapsed: true,
						component: MockFloatingComponent,
						highlighted: true,
						maximized: false,
						props: {children: 'mock floating child'}
					}
				]
			});

			const floating = screen.getByTestId('mock-floating-component');

			expect(floating.dataset.collapsed).toBe('true');
			expect(floating.dataset.highlighted).toBe('true');
			expect(floating.dataset.maximized).toBe('false');
			expect(dispatch).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('mock-floating-close'));
			expect(dispatch.mock.calls).toEqual([[{type: 'removeDialog', index: 1}]]);
		});

		it("doesn't leave room for it beside a maximized docked dialog", () => {
			renderComponent(
				{
					dialogs: [
						{
							collapsed: false,
							component: MockComponent,
							highlighted: false,
							maximized: true,
							props: {children: 'mock child 1'}
						},
						{
							collapsed: false,
							component: MockFloatingComponent,
							highlighted: false,
							maximized: false,
							props: {children: 'mock floating child'}
						}
					]
				},
				{dialogWidth: 600}
			);

			const wrapper = screen.getByTestId('mock-component').parentElement!;

			expect(wrapper).toHaveClass('maximized');
			expect(wrapper.style.marginRight).toBe('0px');
		});
	});

	// Using screen.debug() doesn't seem to show the padding-left style. Maybe a
	// gap in jsdom?

	it.skip('renders unmaximized dialogs at the width given by the dialogsWidth pref', () => {
		const dialogWidth = Math.random() * 1000;

		renderComponent(undefined, {dialogWidth});
		expect(
			document.querySelector<HTMLDivElement>('.dialogs')?.style.paddingLeft
		).toBe(`${dialogWidth}px`);
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
