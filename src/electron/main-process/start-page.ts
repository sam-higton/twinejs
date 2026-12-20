// The page the app shows to ask how it should be used. It's a page of its own,
// not part of the app proper, because the answer decides which app to load.

import {i18n} from './locales';

export interface StartPageOptions {
	/**
	 * Something that's gone wrong that the user should know about, e.g. that
	 * the site they chose couldn't be opened.
	 */
	error?: string;
	/**
	 * Value that scripts on the page must carry to be allowed to run.
	 */
	nonce: string;
	/**
	 * Address of a Twine site to offer, e.g. the one used last.
	 */
	siteUrl?: string;
}

function escapeHtml(value: string) {
	return value.replace(
		/[&<>"']/g,
		character => `&#${character.charCodeAt(0)};`
	);
}

/**
 * Returns the HTML of the page. Everything it shows is escaped, and its only
 * way to affect anything is `window.twineStart`, which its preload script
 * provides.
 */
export function startPageHtml({error, nonce, siteUrl}: StartPageOptions) {
	const t = (key: string, options?: Record<string, string>) =>
		escapeHtml(i18n.t(`electron.start.${key}`, options));

	return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${escapeHtml(nonce)}'">
<title>${t('windowTitle')}</title>
<style>
:root { color-scheme: light dark; --text: #1c1c1e; --faint: #5f6368; --page: #f4f4f6; --card: #fff; --line: #d5d7dc; --accent: #1d6fd6; --accent-text: #fff; --error: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --text: #f2f2f4; --faint: #a4a7ae; --page: #17181b; --card: #222428; --line: #3a3d44; --accent: #5aa2f5; --accent-text: #0b1420; --error: #f2857d; } }
* { box-sizing: border-box; }
body { margin: 0; padding: 28px; font: 15px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--text); background: var(--page); }
h1 { font-size: 22px; margin: 0 0 18px; font-weight: 600; }
h2 { font-size: 16px; margin: 0 0 4px; font-weight: 600; }
p { margin: 0 0 12px; color: var(--faint); }
section { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 18px; margin-bottom: 14px; }
label { display: block; font-size: 13px; margin-bottom: 4px; }
input { width: 100%; font: inherit; color: inherit; background: var(--page); border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
button { font: inherit; border-radius: 6px; padding: 8px 14px; border: 1px solid var(--line); background: transparent; color: inherit; cursor: pointer; }
button.primary { background: var(--accent); border-color: var(--accent); color: var(--accent-text); font-weight: 600; }
button:disabled { opacity: 0.6; cursor: default; }
input:focus-visible, button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
#error { color: var(--error); font-weight: 600; }
#error:empty { display: none; }
footer p { font-size: 13px; margin: 0; }
</style>
</head>
<body>
<h1>${t('title')}</h1>
<p id="error" role="alert">${error ? escapeHtml(error) : ''}</p>
<section>
<form id="site">
<h2>${t('siteHeading')}</h2>
<p>${t('siteDescription')}</p>
<label for="site-url">${t('siteAddressLabel')}</label>
<input id="site-url" name="siteUrl" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="${t('siteAddressPlaceholder')}" value="${escapeHtml(siteUrl ?? '')}">
<button class="primary" type="submit">${t('siteButton')}</button>
</form>
</section>
<section>
<h2>${t('standaloneHeading')}</h2>
<p>${t('standaloneDescription')}</p>
<button id="standalone" type="button">${t('standaloneButton')}</button>
</section>
<footer><p>${t('changeLater')}</p></footer>
<script nonce="${escapeHtml(nonce)}">
(function () {
	var error = document.getElementById('error');
	var buttons = document.querySelectorAll('button');

	function choose(choice) {
		error.textContent = '';
		buttons.forEach(function (button) { button.disabled = true; });
		window.twineStart.choose(choice).then(
			function (result) { return result && result.error; },
			function () { return ${JSON.stringify(i18n.t('electron.start.failed')).replace(/</g, '\\u003c')}; }
		).then(function (message) {
			// If all went well, this window is about to close.

			buttons.forEach(function (button) { button.disabled = false; });
			error.textContent = message || '';
		});
	}

	document.getElementById('site').addEventListener('submit', function (event) {
		event.preventDefault();
		choose({mode: 'cloud', siteUrl: document.getElementById('site-url').value});
	});
	document.getElementById('standalone').addEventListener('click', function () {
		choose({mode: 'standalone'});
	});
})();
</script>
</body>
</html>`;
}

/**
 * Returns a URL that loads some HTML as a page.
 */
export function pageUrl(html: string) {
	return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}
