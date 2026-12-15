/**
 * Copies text to the clipboard. Rejects if that isn't possible, e.g. because
 * the browser won't allow it.
 */
export async function copyText(text: string) {
	if (navigator.clipboard?.writeText) {
		try {
			await navigator.clipboard.writeText(text);
			return;
		} catch (error) {
			// Try the older way below.
		}
	}

	const field = document.createElement('textarea');

	field.value = text;
	field.setAttribute('readonly', '');
	field.style.position = 'fixed';
	field.style.opacity = '0';
	document.body.appendChild(field);

	try {
		field.select();

		if (!document.execCommand || !document.execCommand('copy')) {
			throw new Error("The browser didn't allow text to be copied.");
		}
	} finally {
		field.remove();
	}
}
