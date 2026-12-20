import {i18n} from '../locales';
import {pageUrl, startPageHtml} from '../start-page';

jest.mock('../locales', () => ({i18n: {t: jest.fn()}}));

describe('the start page', () => {
	const tMock = i18n.t as unknown as jest.Mock;

	function parse(html: string) {
		return new DOMParser().parseFromString(html, 'text/html');
	}

	beforeEach(() => tMock.mockImplementation((key: string) => key));

	describe('startPageHtml()', () => {
		it('asks for a site to sign in to, and offers to use the app standalone', () => {
			const doc = parse(startPageHtml({nonce: 'mock-nonce'}));

			expect(doc.querySelector('h1')!.textContent).toBe('electron.start.title');
			expect(
				doc.querySelector('form#site input[name="siteUrl"]')
			).not.toBeNull();
			expect(
				doc.querySelector('form#site button[type="submit"]')!.textContent
			).toBe('electron.start.siteButton');
			expect(doc.querySelector('button#standalone')!.textContent).toBe(
				'electron.start.standaloneButton'
			);
			expect(doc.title).toBe('electron.start.windowTitle');
		});

		it('labels the site field', () => {
			const doc = parse(startPageHtml({nonce: 'mock-nonce'}));
			const input = doc.querySelector('input')!;

			expect(doc.querySelector(`label[for="${input.id}"]`)!.textContent).toBe(
				'electron.start.siteAddressLabel'
			);
		});

		it('starts with no site and no error', () => {
			const doc = parse(startPageHtml({nonce: 'mock-nonce'}));

			expect(doc.querySelector('input')!.value).toBe('');
			expect(doc.getElementById('error')!.textContent).toBe('');
		});

		it('offers the site it is given', () =>
			expect(
				parse(
					startPageHtml({
						nonce: 'mock-nonce',
						siteUrl: 'https://twine.example.com/'
					})
				).querySelector('input')!.value
			).toBe('https://twine.example.com/'));

		it('shows the error it is given as an alert', () => {
			const error = parse(
				startPageHtml({error: 'mock-error', nonce: 'mock-nonce'})
			).getElementById('error')!;

			expect(error.textContent).toBe('mock-error');
			expect(error.getAttribute('role')).toBe('alert');
		});

		it('only allows its own script to run, and nothing to be loaded', () => {
			const doc = parse(startPageHtml({nonce: 'mock-nonce'}));
			const policy = doc
				.querySelector('meta[http-equiv="Content-Security-Policy"]')!
				.getAttribute('content')!;
			const scripts = doc.querySelectorAll('script');

			expect(policy).toContain("default-src 'none'");
			expect(policy).toContain("script-src 'nonce-mock-nonce'");
			expect(scripts.length).toBe(1);
			expect(scripts[0].getAttribute('nonce')).toBe('mock-nonce');
			expect(scripts[0].hasAttribute('src')).toBe(false);
			expect(doc.querySelectorAll('link, img, iframe').length).toBe(0);
		});

		it('contains a script that is valid JavaScript', () => {
			const script = parse(startPageHtml({nonce: 'mock-nonce'})).querySelector(
				'script'
			)!;

			// eslint-disable-next-line no-new-func
			expect(() => new Function(script.textContent!)).not.toThrow();
		});

		it("can't be broken out of by anything it shows", () => {
			const nasty = `"><script>window.bad = 1</script><img src=x onerror=bad()>'&`;

			tMock.mockImplementation((key: string) => `${key}${nasty}`);

			const html = startPageHtml({error: nasty, nonce: nasty, siteUrl: nasty});
			const doc = parse(html);

			expect(doc.querySelectorAll('script').length).toBe(1);
			expect(doc.querySelectorAll('img').length).toBe(0);
			expect(doc.querySelector('input')!.value).toBe(nasty);
			expect(doc.getElementById('error')!.textContent).toBe(nasty);
			expect(doc.querySelector('h1')!.textContent).toBe(
				`electron.start.title${nasty}`
			);

			// eslint-disable-next-line no-new-func
			expect(
				() => new Function(doc.querySelector('script')!.textContent!)
			).not.toThrow();
		});

		describe('its script', () => {
			let choose: jest.Mock;
			let doc: Document;

			// Runs the page's script against the page, the way a browser would.

			function run() {
				doc = parse(
					startPageHtml({error: 'mock-old-error', nonce: 'mock-nonce'})
				);
				// eslint-disable-next-line no-new-func
				new Function(
					'window',
					'document',
					doc.querySelector('script')!.textContent!
				)({twineStart: {choose}}, doc);
			}

			const settle = async () => {
				for (let i = 0; i < 5; i++) {
					await Promise.resolve();
				}
			};

			beforeEach(() => {
				choose = jest.fn().mockResolvedValue({});
				run();
			});

			it('chooses the site that was typed when the form is submitted', () => {
				doc.querySelector('input')!.value = 'twine.example.com';
				doc
					.querySelector('form')!
					.dispatchEvent(new Event('submit', {cancelable: true}));
				expect(choose.mock.calls).toEqual([
					[{mode: 'cloud', siteUrl: 'twine.example.com'}]
				]);
			});

			it("doesn't let the form submit itself", () => {
				const event = new Event('submit', {cancelable: true});

				doc.querySelector('form')!.dispatchEvent(event);
				expect(event.defaultPrevented).toBe(true);
			});

			it('chooses standalone when that button is clicked', () => {
				doc.getElementById('standalone')!.click();
				expect(choose.mock.calls).toEqual([[{mode: 'standalone'}]]);
			});

			it('clears the old error and disables its buttons while it waits', () => {
				choose.mockReturnValue(new Promise(() => {}));
				doc.getElementById('standalone')!.click();
				expect(doc.getElementById('error')!.textContent).toBe('');
				expect(
					Array.from(doc.querySelectorAll('button')).every(
						button => button.disabled
					)
				).toBe(true);
			});

			it('shows an error it gets back, and lets the user try again', async () => {
				choose.mockResolvedValue({error: 'mock-new-error'});
				doc.getElementById('standalone')!.click();
				await settle();
				expect(doc.getElementById('error')!.textContent).toBe('mock-new-error');
				expect(
					Array.from(doc.querySelectorAll('button')).some(
						button => button.disabled
					)
				).toBe(false);
			});

			it('shows a general error if choosing fails outright', async () => {
				choose.mockRejectedValue(new Error('mock-rejection'));
				doc.getElementById('standalone')!.click();
				await settle();
				expect(doc.getElementById('error')!.textContent).toBe(
					'electron.start.failed'
				);
			});
		});
	});

	describe('pageUrl()', () => {
		it('returns a URL that contains the page itself', () => {
			const html = '<!doctype html><p>mock # % ü</p>';
			const url = pageUrl(html);

			expect(url.startsWith('data:text/html;charset=utf-8,')).toBe(true);
			expect(decodeURIComponent(url.split(',').slice(1).join(','))).toBe(html);
		});
	});
});
