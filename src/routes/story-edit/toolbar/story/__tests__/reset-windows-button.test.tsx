import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {
	createWindowStateStore,
	WindowStateContext,
	WindowStateStore
} from '../../../../../components/container/window-card';
import {ResetWindowsButton} from '../reset-windows-button';

describe('<ResetWindowsButton>', () => {
	function renderComponent(store?: WindowStateStore) {
		return render(
			<WindowStateContext.Provider value={store}>
				<ResetWindowsButton />
			</WindowStateContext.Provider>
		);
	}

	function getButton() {
		return screen.getByRole('button', {
			name: 'routes.storyEdit.toolbar.resetWindows'
		});
	}

	it('resets windows when clicked', () => {
		const store = createWindowStateStore({
			'mock-id': {
				mode: 'left',
				rect: {height: 300, left: 10, top: 20, width: 400}
			}
		});
		const onReset = jest.fn();

		store.onReset(onReset);
		renderComponent(store);
		expect(onReset).not.toHaveBeenCalled();
		fireEvent.click(getButton());
		expect(onReset).toHaveBeenCalledTimes(1);
		expect(store.all()).toEqual({});
	});

	it("is disabled if windows aren't being remembered", () => {
		renderComponent();
		expect(getButton()).toBeDisabled();
	});

	it('is accessible', async () => {
		const {container} = renderComponent(createWindowStateStore());

		expect(await axe(container)).toHaveNoViolations();
	});
});
