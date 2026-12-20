import {act, fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {checkConnection} from '../../../store/persistence/remote/client';
import {offlineStore} from '../../../store/persistence/remote/offline-store';
import {openLogin, reloadApp} from '../../../store/persistence/remote/session';
import {
	flushSaves,
	retrySaves,
	SaveStatus,
	useSaveStatus
} from '../../../store/persistence/remote/save-status';
import {isRemoteStorage} from '../../../util/storage-mode';
import {SaveIndicator} from '../save-indicator';

jest.mock('../../../store/persistence/remote/client');
jest.mock('../../../store/persistence/remote/offline-store');
jest.mock('../../../store/persistence/remote/save-status');
jest.mock('../../../store/persistence/remote/session');
jest.mock('../../../util/storage-mode');

describe('<SaveIndicator>', () => {
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const checkConnectionMock = checkConnection as jest.Mock;
	const flushSavesMock = flushSaves as jest.Mock;
	const offlineStoreMock = offlineStore as jest.Mock;
	const openLoginMock = openLogin as jest.Mock;
	const reloadAppMock = reloadApp as jest.Mock;
	const retrySavesMock = retrySaves as jest.Mock;
	const useSaveStatusMock = useSaveStatus as jest.Mock;

	async function renderComponent(status?: Partial<SaveStatus>) {
		useSaveStatusMock.mockReturnValue({
			conflicts: [],
			connected: true,
			state: 'idle',
			updateAvailable: false,
			...status
		});

		const result = render(<SaveIndicator />);

		// Let any card that opens position itself.

		await act(async () => Promise.resolve());
		return result;
	}

	beforeEach(() => {
		isRemoteStorageMock.mockReturnValue(true);
		flushSavesMock.mockResolvedValue(undefined);
		offlineStoreMock.mockReturnValue({persistent: () => true});
	});

	it("renders nothing if the app doesn't keep its data in online storage", async () => {
		isRemoteStorageMock.mockReturnValue(false);

		const {container} = await renderComponent();

		expect(container).toBeEmptyDOMElement();
		expect(useSaveStatusMock).not.toHaveBeenCalled();
	});

	it.each([['idle'], ['saved']])(
		'shows that everything is saved when the state is %s',
		async state => {
			await renderComponent({state} as any);
			expect(screen.getByRole('status')).toHaveTextContent(
				'components.saveIndicator.saved'
			);
			expect(screen.queryByRole('button')).not.toBeInTheDocument();
		}
	);

	it('shows that saving is in progress', async () => {
		await renderComponent({state: 'saving'});
		expect(screen.getByRole('status')).toHaveTextContent(
			'components.saveIndicator.saving'
		);
		expect(screen.queryByRole('button')).not.toBeInTheDocument();
	});

	it('shows a button that tries again when saving has failed', async () => {
		await renderComponent({state: 'failed'});
		expect(retrySavesMock).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole('button', {name: 'components.saveIndicator.failed'})
		);
		expect(retrySavesMock).toHaveBeenCalledTimes(1);
		expect(openLoginMock).not.toHaveBeenCalled();
	});

	describe('without a connection', () => {
		it.each([['idle'], ['saved']])(
			'says so, with a button that looks for one, when the state is %s',
			async state => {
				await renderComponent({state, connected: false} as any);
				fireEvent.click(
					screen.getByRole('button', {name: 'components.saveIndicator.offline'})
				);
				expect(checkConnectionMock).toHaveBeenCalledTimes(1);
				expect(
					screen.queryByText('components.saveIndicator.saved')
				).not.toBeInTheDocument();
			}
		);

		it('says that changes are being kept on this device when some are waiting', async () => {
			await renderComponent({state: 'offline', connected: false});
			fireEvent.click(
				screen.getByRole('button', {
					name: 'components.saveIndicator.offlineChanges'
				})
			);
			expect(checkConnectionMock).toHaveBeenCalledTimes(1);
			expect(retrySavesMock).not.toHaveBeenCalled();
		});

		it("warns to keep the tab open if the browser isn't keeping an offline copy", async () => {
			offlineStoreMock.mockReturnValue({persistent: () => false});
			await renderComponent({state: 'offline', connected: false});
			expect(
				screen.getByRole('button', {
					name: 'components.saveIndicator.offlineUnsaved'
				})
			).toBeInTheDocument();
			expect(
				screen.queryByText('components.saveIndicator.offlineChanges')
			).not.toBeInTheDocument();
		});

		it('is accessible', async () => {
			const {container} = await renderComponent({
				state: 'offline',
				connected: false
			});

			expect(await axe(container)).toHaveNoViolations();
		});
	});

	describe('when online storage has something newer', () => {
		it('shows a button that saves what it can, then loads the app again', async () => {
			await renderComponent({state: 'saved', updateAvailable: true});
			fireEvent.click(
				screen.getByRole('button', {
					name: 'components.saveIndicator.updateAvailable'
				})
			);
			expect(flushSavesMock).toHaveBeenCalledTimes(1);
			await act(async () => Promise.resolve());
			expect(reloadAppMock).toHaveBeenCalledTimes(1);
		});

		it.each([['saving'], ['failed'], ['offline'], ['signedOut']])(
			"doesn't offer that while the state is %s, since there are changes here to deal with first",
			async state => {
				await renderComponent({state, updateAvailable: true} as any);
				expect(
					screen.queryByText('components.saveIndicator.updateAvailable')
				).not.toBeInTheDocument();
			}
		);
	});

	it('shows a button that opens the sign in page when the user is signed out', async () => {
		await renderComponent({state: 'signedOut'});
		expect(openLoginMock).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getByRole('button', {name: 'components.saveIndicator.signedOut'})
		);
		expect(openLoginMock).toHaveBeenCalledTimes(1);
	});

	describe('when there are conflicts', () => {
		let conflicts: SaveStatus['conflicts'];

		beforeEach(() => {
			conflicts = [
				{
					id: 'mock-id-1',
					keepMine: jest.fn(),
					loadTheirs: jest.fn(),
					name: 'mock-name-1'
				},
				{
					id: 'mock-id-2',
					keepMine: jest.fn(),
					loadTheirs: jest.fn(),
					name: 'mock-name-2'
				}
			];
		});

		it('shows a choice for each one without being asked', async () => {
			await renderComponent({conflicts, state: 'conflict'});
			expect(
				screen.getByRole('button', {name: 'components.saveIndicator.conflict'})
			).toBeInTheDocument();
			expect(
				screen.getAllByText('components.saveIndicator.conflictDetail').length
			).toBe(2);
			expect(
				screen.getAllByRole('button', {
					name: 'components.saveIndicator.keepMine'
				}).length
			).toBe(2);
			expect(
				screen.getAllByRole('button', {
					name: 'components.saveIndicator.loadTheirs'
				}).length
			).toBe(2);
		});

		it("keeps the user's version of a story when that button is clicked", async () => {
			await renderComponent({conflicts, state: 'conflict'});
			fireEvent.click(
				screen.getAllByRole('button', {
					name: 'components.saveIndicator.keepMine'
				})[1]
			);
			expect(conflicts[1].keepMine).toHaveBeenCalledTimes(1);
			expect(conflicts[0].keepMine).not.toHaveBeenCalled();
			expect(conflicts[0].loadTheirs).not.toHaveBeenCalled();
			expect(conflicts[1].loadTheirs).not.toHaveBeenCalled();
		});

		it('loads the other version of a story when that button is clicked', async () => {
			await renderComponent({conflicts, state: 'conflict'});
			fireEvent.click(
				screen.getAllByRole('button', {
					name: 'components.saveIndicator.loadTheirs'
				})[0]
			);
			expect(conflicts[0].loadTheirs).toHaveBeenCalledTimes(1);
			expect(conflicts[0].keepMine).not.toHaveBeenCalled();
			expect(conflicts[1].keepMine).not.toHaveBeenCalled();
			expect(conflicts[1].loadTheirs).not.toHaveBeenCalled();
		});

		it('can be put aside and brought back', async () => {
			await renderComponent({conflicts, state: 'conflict'});

			const button = screen.getByRole('button', {
				name: 'components.saveIndicator.conflict'
			});

			fireEvent.click(button);
			await act(async () => Promise.resolve());
			expect(
				screen.queryByText('components.saveIndicator.conflictDetail')
			).not.toBeInTheDocument();
			fireEvent.click(button);
			await act(async () => Promise.resolve());
			expect(
				screen.getAllByText('components.saveIndicator.conflictDetail').length
			).toBe(2);
		});
	});

	it.each([['idle'], ['saving'], ['saved'], ['failed'], ['signedOut']])(
		'is accessible when the state is %s',
		async state => {
			const {container} = await renderComponent({state} as any);

			expect(await axe(container)).toHaveNoViolations();
		}
	);

	it('is accessible when there are conflicts', async () => {
		const {container} = await renderComponent({
			conflicts: [
				{
					id: 'mock-id',
					keepMine: jest.fn(),
					loadTheirs: jest.fn(),
					name: 'mock-name'
				}
			],
			state: 'conflict'
		});

		expect(await axe(container)).toHaveNoViolations();
	});
});
