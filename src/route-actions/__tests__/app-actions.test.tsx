import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {createMemoryHistory, MemoryHistory} from 'history';
import {axe} from 'jest-axe';
import * as React from 'react';
import {Router} from 'react-router-dom';
import {FakeStateProvider, FakeStateProviderProps} from '../../test-util';
import {signOut} from '../../store/persistence/remote/session';
import {isRemoteStorage} from '../../util/storage-mode';
import {AppActions} from '../app-actions';

jest.mock('../../store/persistence/remote/session');
jest.mock('../../util/storage-mode');

describe('<AppActions>', () => {
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const signOutMock = signOut as jest.Mock;

	beforeEach(() => {
		isRemoteStorageMock.mockReturnValue(false);
		signOutMock.mockResolvedValue(undefined);
	});

	function renderComponent(
		contexts?: FakeStateProviderProps,
		history?: MemoryHistory
	) {
		return render(
			<Router history={history ?? createMemoryHistory()}>
				<FakeStateProvider {...contexts}>
					<AppActions />
				</FakeStateProvider>
			</Router>
		);
	}

	it('displays a button that shows the preferences dialog', () => {
		renderComponent();
		expect(
			screen.queryByText('dialogs.appPrefs.title')
		).not.toBeInTheDocument();
		fireEvent.click(screen.getByText('routeActions.app.preferences'));
		expect(screen.getByText('dialogs.appPrefs.title')).toBeInTheDocument();
	});

	it('displays a button that shows the about dialog', () => {
		renderComponent();
		expect(
			screen.queryByText('dialogs.aboutTwine.title')
		).not.toBeInTheDocument();
		fireEvent.click(screen.getByText('routeActions.app.aboutApp'));
		expect(screen.getByText('dialogs.aboutTwine.title')).toBeInTheDocument();
	});

	it('displays a button that shows the story formats dialog', () => {
		renderComponent();
		expect(
			screen.queryByText('dialogs.storyFormats.title')
		).not.toBeInTheDocument();
		fireEvent.click(screen.getByText('routeActions.app.storyFormats'));
		expect(screen.getByText('dialogs.storyFormats.title')).toBeInTheDocument();
	});

	it('displays a button that allows users to report bugs', () => {
		const openSpy = jest
			.spyOn(window, 'open')
			.mockReturnValue(undefined as any);

		renderComponent();
		expect(openSpy).not.toHaveBeenCalled();
		fireEvent.click(screen.getByText('routeActions.app.reportBug'));
		expect(openSpy.mock.calls).toEqual([
			['https://twinery.org/2bugs', '_blank']
		]);
	});

	it("doesn't display a sign out button by default", () => {
		renderComponent();
		expect(
			screen.queryByText('routeActions.app.signOut')
		).not.toBeInTheDocument();
	});

	describe('when the app keeps its data in online storage', () => {
		beforeEach(() => isRemoteStorageMock.mockReturnValue(true));

		it('displays a button that signs the user out', () => {
			renderComponent();
			expect(signOutMock).not.toHaveBeenCalled();
			fireEvent.click(screen.getByText('routeActions.app.signOut'));
			expect(signOutMock).toHaveBeenCalledTimes(1);
		});

		it("asks the user to confirm signing out if some changes couldn't be saved", () => {
			const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(false);

			renderComponent();
			fireEvent.click(screen.getByText('routeActions.app.signOut'));

			// signOut() decides whether the question is needed.

			expect(confirmSpy).not.toHaveBeenCalled();
			expect(signOutMock.mock.calls[0][0]()).toBe(false);
			expect(confirmSpy.mock.calls).toEqual([
				['routeActions.app.signOutUnsaved']
			]);
			confirmSpy.mockReturnValue(true);
			expect(signOutMock.mock.calls[0][0]()).toBe(true);
		});

		it('tells the user if signing out fails', async () => {
			const alertSpy = jest.spyOn(window, 'alert').mockReturnValue();

			signOutMock.mockRejectedValue(new Error('mock-error'));
			renderComponent();
			fireEvent.click(screen.getByText('routeActions.app.signOut'));
			await waitFor(() =>
				expect(alertSpy.mock.calls).toEqual([
					['routeActions.app.signOutFailed']
				])
			);
		});

		it('is accessible', async () => {
			const {container} = renderComponent();

			expect(await axe(container)).toHaveNoViolations();
		});
	});

	it('is accessible', async () => {
		const {container} = renderComponent();

		expect(await axe(container)).toHaveNoViolations();
	});
});
