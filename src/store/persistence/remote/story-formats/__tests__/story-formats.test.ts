import {
	fakeLoadedStoryFormat,
	fakeUnloadedStoryFormat
} from '../../../../../test-util';
import {SignedOutError} from '../../client';
import {goToLogin} from '../../navigation';
import {formatsFile} from '../formats-file';
import {load} from '../load';
import {saveMiddleware} from '../save-middleware';

jest.mock('../../navigation');
jest.mock('../formats-file', () => ({
	formatsFile: {load: jest.fn(), save: jest.fn()}
}));

describe('story formats remote storage', () => {
	const goToLoginMock = goToLogin as jest.Mock;
	const loadMock = formatsFile.load as jest.Mock;
	const saveMock = formatsFile.save as jest.Mock;

	describe('load()', () => {
		it('resolves to the formats stored, unloaded and with new IDs', async () => {
			loadMock.mockResolvedValue([
				{name: 'a', url: 'a-url', userAdded: true, version: '1.0.0'},
				{name: 'b', url: 'b-url', version: '2.0.0'}
			]);

			const result = await load();

			expect(result).toEqual([
				{
					id: expect.any(String),
					loadState: 'unloaded',
					name: 'a',
					url: 'a-url',
					userAdded: true,
					version: '1.0.0'
				},
				{
					id: expect.any(String),
					loadState: 'unloaded',
					name: 'b',
					url: 'b-url',
					userAdded: false,
					version: '2.0.0'
				}
			]);
			expect(result[0].id).not.toBe(result[1].id);
		});

		it('skips malformed entries', async () => {
			loadMock.mockResolvedValue([
				null,
				'bad',
				{name: 'no-url', version: '1.0.0'},
				{name: 'ok', url: 'ok-url', version: '1.0.0'}
			]);
			expect((await load()).map(({name}) => name)).toEqual(['ok']);
		});

		it.each([[undefined], [null], [{}], ['a string']])(
			'resolves to an empty array if the file contains %p',
			async value => {
				loadMock.mockResolvedValue(value);
				expect(await load()).toEqual([]);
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
		const state = [fakeLoadedStoryFormat(), fakeUnloadedStoryFormat()];
		const saved = state.map(({name, url, userAdded, version}) => ({
			name,
			url,
			userAdded,
			version
		}));

		it.each([
			['create', {type: 'create', props: {}}],
			['delete', {type: 'delete', id: 'mock-id'}],
			['repair', {type: 'repair'}],
			['update', {type: 'update', id: state[0].id, props: {url: 'new-url'}}]
		])(
			'saves what identifies each format when a %s action is received',
			(_, action) => {
				saveMiddleware(state, action as any);
				expect(saveMock.mock.calls).toEqual([[saved]]);
			}
		);

		it("takes no action for an update that isn't saved", () => {
			saveMiddleware(state, {
				type: 'update',
				id: state[0].id,
				props: {loadState: 'loading'}
			} as any);
			expect(saveMock).not.toHaveBeenCalled();
		});

		it('takes no action when an init action is received', () => {
			saveMiddleware(state, {type: 'init', state: []});
			expect(saveMock).not.toHaveBeenCalled();
		});
	});
});
