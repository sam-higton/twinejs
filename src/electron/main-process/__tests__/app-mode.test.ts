import {
	getActiveAppMode,
	getSavedAppMode,
	getSavedSiteUrl,
	normalizeSiteUrl,
	saveAppMode,
	setActiveAppMode
} from '../app-mode';
import {getAppPref, setAppPref} from '../app-prefs';

jest.mock('../app-prefs');

describe('app mode', () => {
	const getAppPrefMock = getAppPref as jest.Mock;
	const setAppPrefMock = setAppPref as jest.Mock;

	function mockPrefs(prefs: Record<string, unknown>) {
		getAppPrefMock.mockImplementation((name: string) => prefs[name]);
	}

	beforeEach(() => mockPrefs({}));
	afterEach(() => setActiveAppMode(undefined));

	describe('normalizeSiteUrl()', () => {
		it.each([
			['twine.example.com', 'https://twine.example.com/'],
			['  twine.example.com  ', 'https://twine.example.com/'],
			['https://twine.example.com', 'https://twine.example.com/'],
			['HTTPS://Twine.Example.com/', 'https://twine.example.com/'],
			[
				'https://twine.example.com/some/page?a=1#b',
				'https://twine.example.com/'
			],
			['twine.example.com:8443/login.html', 'https://twine.example.com:8443/'],
			['localhost:5173', 'https://localhost:5173/'],
			['http://localhost:5173', 'http://localhost:5173/'],
			['http://127.0.0.1:5173/x', 'http://127.0.0.1:5173/'],
			['http://[::1]:5173', 'http://[::1]:5173/']
		])('turns %s into %s', (value, expected) =>
			expect(normalizeSiteUrl(value)).toBe(expected)
		);

		it.each([
			[''],
			['   '],
			['http://twine.example.com'],
			['http://localhost.example.com'],
			['http://127.0.0.1.example.com'],
			['file:///etc/hosts'],
			['javascript://alert(1)'],
			['data://text/html,x'],
			['ftp://twine.example.com'],
			['https://user:password@twine.example.com'],
			['https://user@twine.example.com'],
			['twine example com'],
			['https://'],
			[undefined],
			[null],
			[1],
			[{}],
			[['twine.example.com']]
		])('refuses %p', value => expect(normalizeSiteUrl(value)).toBeUndefined());
	});

	describe('getSavedSiteUrl()', () => {
		it('returns the saved site', () => {
			mockPrefs({cloudSiteUrl: 'https://twine.example.com/'});
			expect(getSavedSiteUrl()).toBe('https://twine.example.com/');
		});

		it("returns undefined if there isn't one, or it isn't acceptable", () => {
			expect(getSavedSiteUrl()).toBeUndefined();
			mockPrefs({cloudSiteUrl: 'http://twine.example.com/'});
			expect(getSavedSiteUrl()).toBeUndefined();
		});
	});

	describe('getSavedAppMode()', () => {
		it("returns undefined if the user hasn't chosen", () =>
			expect(getSavedAppMode()).toBeUndefined());

		it('returns standalone if the user chose that', () => {
			mockPrefs({appMode: 'standalone'});
			expect(getSavedAppMode()).toBe('standalone');
		});

		it('returns cloud if the user chose that and a site', () => {
			mockPrefs({appMode: 'cloud', cloudSiteUrl: 'https://twine.example.com/'});
			expect(getSavedAppMode()).toBe('cloud');
		});

		it.each([
			['no site', undefined],
			['a site that is not acceptable', 'http://twine.example.com/']
		])(
			'returns undefined if the user chose cloud with %s',
			(_, cloudSiteUrl) => {
				mockPrefs({appMode: 'cloud', cloudSiteUrl});
				expect(getSavedAppMode()).toBeUndefined();
			}
		);

		it.each([['mock-mode'], [true], [{}]])(
			'returns undefined if %p was saved',
			appMode => {
				mockPrefs({appMode});
				expect(getSavedAppMode()).toBeUndefined();
			}
		);
	});

	describe('saveAppMode()', () => {
		it('saves standalone without touching the saved site', async () => {
			await saveAppMode('standalone');
			expect(setAppPrefMock.mock.calls).toEqual([['appMode', 'standalone']]);
		});

		it('saves cloud along with the site, tidied up', async () => {
			await saveAppMode('cloud', 'twine.example.com/page');
			expect(setAppPrefMock.mock.calls).toEqual([
				['cloudSiteUrl', 'https://twine.example.com/'],
				['appMode', 'cloud']
			]);
		});

		it.each([[undefined], ['http://twine.example.com']])(
			'rejects, saving nothing, if cloud is chosen with the site %p',
			async siteUrl => {
				await expect(saveAppMode('cloud', siteUrl)).rejects.toThrow();
				expect(setAppPrefMock).not.toHaveBeenCalled();
			}
		);
	});

	it('remembers how the app is being used right now', () => {
		expect(getActiveAppMode()).toBeUndefined();
		setActiveAppMode('cloud');
		expect(getActiveAppMode()).toBe('cloud');
		setActiveAppMode('standalone');
		expect(getActiveAppMode()).toBe('standalone');
	});
});
