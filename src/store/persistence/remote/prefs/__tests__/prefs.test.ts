import {fakePrefs} from '../../../../../test-util';
import {SignedOutError} from '../../client';
import {goToLogin} from '../../navigation';
import {load} from '../load';
import {prefsFile} from '../prefs-file';
import {saveMiddleware} from '../save-middleware';

jest.mock('../../navigation');
jest.mock('../prefs-file', () => ({
	prefsFile: {load: jest.fn(), save: jest.fn()}
}));

describe('prefs remote storage', () => {
	const goToLoginMock = goToLogin as jest.Mock;
	const loadMock = prefsFile.load as jest.Mock;
	const saveMock = prefsFile.save as jest.Mock;

	describe('load()', () => {
		it('resolves to the preferences stored', async () => {
			loadMock.mockResolvedValue({appTheme: 'dark', dialogWidth: 700});
			expect(await load()).toEqual({appTheme: 'dark', dialogWidth: 700});
		});

		it('ignores keys that are not preferences', async () => {
			loadMock.mockResolvedValue({appTheme: 'dark', mockUnknown: true});
			expect(await load()).toEqual({appTheme: 'dark'});
		});

		it.each([[undefined], [null], ['a string'], [3]])(
			'resolves to an empty object if the file contains %p',
			async value => {
				loadMock.mockResolvedValue(value);
				expect(await load()).toEqual({});
			}
		);

		it('rejects if loading fails', async () => {
			loadMock.mockRejectedValue(new Error('mock-error'));
			await expect(load()).rejects.toThrow('mock-error');
		});

		it('goes to the sign in page if the user is signed out', async () => {
			loadMock.mockRejectedValue(new SignedOutError());
			load();
			await new Promise(resolve => setTimeout(resolve, 10));
			expect(goToLoginMock).toHaveBeenCalledTimes(1);
		});
	});

	describe('saveMiddleware()', () => {
		it.each([
			['update', {type: 'update', name: 'appTheme', value: 'dark'}],
			['repair', {type: 'repair', allFormats: []}]
		])('saves all preferences when a %s action is received', (_, action) => {
			const state = fakePrefs();

			saveMiddleware(state, action as any);
			expect(saveMock.mock.calls).toEqual([[state]]);
		});

		it('takes no action when an init action is received', () => {
			saveMiddleware(fakePrefs(), {type: 'init', state: {}});
			expect(saveMock).not.toHaveBeenCalled();
		});
	});
});
