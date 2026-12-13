import {isRemoteStorage} from '../storage-mode';

describe('isRemoteStorage()', () => {
	const original = process.env.VITE_STORAGE;

	afterEach(() => {
		if (original === undefined) {
			delete process.env.VITE_STORAGE;
		} else {
			process.env.VITE_STORAGE = original;
		}
	});

	it('returns true if the app was built to use online storage', () => {
		process.env.VITE_STORAGE = 'remote';
		expect(isRemoteStorage()).toBe(true);
	});

	it.each([['local'], [''], [undefined]])(
		'returns false if VITE_STORAGE is %p',
		value => {
			if (value === undefined) {
				delete process.env.VITE_STORAGE;
			} else {
				process.env.VITE_STORAGE = value;
			}

			expect(isRemoteStorage()).toBe(false);
		}
	);
});
