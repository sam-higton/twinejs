import {copyText} from '../copy-text';

describe('copyText()', () => {
	const originalClipboard = Object.getOwnPropertyDescriptor(
		navigator,
		'clipboard'
	);
	const originalExecCommand = document.execCommand;

	function setClipboard(value: unknown) {
		Object.defineProperty(navigator, 'clipboard', {
			configurable: true,
			value
		});
	}

	afterEach(() => {
		if (originalClipboard) {
			Object.defineProperty(navigator, 'clipboard', originalClipboard);
		} else {
			delete (navigator as any).clipboard;
		}

		document.execCommand = originalExecCommand;
	});

	it('writes the text to the clipboard', async () => {
		const writeText = jest.fn().mockResolvedValue(undefined);

		setClipboard({writeText});
		document.execCommand = jest.fn();
		await copyText('mock-text');
		expect(writeText.mock.calls).toEqual([['mock-text']]);
		expect(document.execCommand).not.toHaveBeenCalled();
	});

	describe.each([
		['is unavailable', () => undefined],
		[
			'refuses',
			() => ({
				writeText: jest.fn().mockRejectedValue(new Error('mock-refusal'))
			})
		]
	])('when the clipboard %s', (_, clipboard) => {
		beforeEach(() => setClipboard(clipboard()));

		it('copies the text the older way, from a field it removes afterward', async () => {
			let copied: string | undefined;

			document.execCommand = jest.fn((command: string) => {
				copied = `${command}:${document.querySelector('textarea')?.value}`;
				return true;
			});
			await copyText('mock-text');
			expect(copied).toBe('copy:mock-text');
			expect(document.querySelector('textarea')).not.toBeInTheDocument();
		});

		it('rejects if that fails too, and still removes the field', async () => {
			document.execCommand = jest.fn(() => false);
			await expect(copyText('mock-text')).rejects.toThrow();
			expect(document.querySelector('textarea')).not.toBeInTheDocument();
		});

		it("rejects if the browser can't do that either", async () => {
			(document as any).execCommand = undefined;
			await expect(copyText('mock-text')).rejects.toThrow();
			expect(document.querySelector('textarea')).not.toBeInTheDocument();
		});
	});
});
