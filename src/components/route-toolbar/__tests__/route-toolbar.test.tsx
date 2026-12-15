import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {isRemoteStorage} from '../../../util/storage-mode';
import {RouteToolbar, RouteToolbarProps} from '../route-toolbar';

jest.mock('../back-button');
jest.mock('../../../util/storage-mode');

describe('<RouteToolbar>', () => {
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;

	beforeEach(() => isRemoteStorageMock.mockReturnValue(false));

	function renderComponent(props?: Partial<RouteToolbarProps>) {
		return render(
			<RouteToolbar
				tabs={{'test-tab': <div>test tab content</div>}}
				{...props}
			/>
		);
	}

	it('displays a back button', () => {
		renderComponent();
		expect(screen.getByTestId('mock-back-button')).toBeInTheDocument();
	});

	it('displays tabs defined by the tabs prop', () => {
		renderComponent({
			tabs: {
				'mock-tab-1': <div data-testid="mock-tab-content-1" />,
				'mock-tab-2': <div data-testid="mock-tab-content-2" />
			}
		});

		expect(screen.getAllByRole('tab').length).toBe(2);
		expect(screen.getByTestId('mock-tab-content-1')).toBeInTheDocument();
		expect(screen.queryByTestId('mock-tab-content-2')).not.toBeInTheDocument();
		fireEvent.click(screen.getByText('mock-tab-2'));
		expect(screen.queryByTestId('mock-tab-content-1')).not.toBeInTheDocument();
		expect(screen.getByTestId('mock-tab-content-2')).toBeInTheDocument();
	});

	describe('when given a default tab', () => {
		const tabs = {
			'mock-tab-1': <div data-testid="mock-tab-content-1" />,
			'mock-tab-2': <div data-testid="mock-tab-content-2" />
		};

		it('selects that tab to begin with', () => {
			renderComponent({tabs, defaultTabIndex: 1});
			expect(screen.getByTestId('mock-tab-content-2')).toBeInTheDocument();
			expect(
				screen.queryByTestId('mock-tab-content-1')
			).not.toBeInTheDocument();
		});

		it.each([
			['is past the last tab', 2],
			['is negative', -1],
			['is not a whole number', 0.5]
		])('selects the first tab if it %s', (_, defaultTabIndex) => {
			renderComponent({tabs, defaultTabIndex});
			expect(screen.getByTestId('mock-tab-content-1')).toBeInTheDocument();
		});
	});

	it('calls the onSelectTab prop when a tab is selected', () => {
		const onSelectTab = jest.fn();

		renderComponent({
			onSelectTab,
			tabs: {
				'mock-tab-1': <div data-testid="mock-tab-content-1" />,
				'mock-tab-2': <div data-testid="mock-tab-content-2" />
			}
		});
		expect(onSelectTab).not.toHaveBeenCalled();
		fireEvent.click(screen.getByText('mock-tab-2'));
		expect(onSelectTab.mock.calls).toEqual([[1]]);
	});

	it('displays a help button that opens the URL given in helpUrl prop in a new tab', () => {
		const openSpy = jest
			.spyOn(window, 'open')
			.mockReturnValue(undefined as any);

		renderComponent({helpUrl: 'mock-help-url'});
		expect(openSpy).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole('button', {name: 'common.help'}));
		expect(openSpy.mock.calls).toEqual([['mock-help-url', '_blank']]);
	});

	it('displays pinned controls', () => {
		renderComponent({pinnedControls: <div data-testid="pinned-control" />});
		expect(screen.getByTestId('pinned-control')).toBeInTheDocument();
	});

	it("doesn't display whether changes are saved by default", () => {
		renderComponent();
		expect(screen.queryByRole('status')).not.toBeInTheDocument();
	});

	it('displays whether changes are saved when the app keeps its data in online storage', () => {
		isRemoteStorageMock.mockReturnValue(true);
		renderComponent();
		expect(screen.getByRole('status')).toHaveTextContent(
			'components.saveIndicator.saved'
		);
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
