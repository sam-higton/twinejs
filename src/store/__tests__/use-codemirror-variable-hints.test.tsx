import {renderHook} from '@testing-library/react-hooks';
import type {Editor} from 'codemirror';
import {fakeStory} from '../../test-util';
import {Story} from '../stories';
import {useCodeMirrorVariableHints} from '../use-codemirror-variable-hints';

// CodeMirror is mocked everywhere else, but these tests are only meaningful
// with a real editor to type into.

const CodeMirror = jest.requireActual('codemirror');

describe('useCodeMirrorVariableHints()', () => {
	let editor: Editor;
	let showHintSpy: jest.Mock;
	let story: Story;

	// jsdom doesn't do layout, and is missing some of what CodeMirror uses to
	// measure text. What it measures doesn't matter here.

	const rangePrototype = Range.prototype as any;
	const originalRangeMethods = {
		getBoundingClientRect: rangePrototype.getBoundingClientRect,
		getClientRects: rangePrototype.getClientRects
	};

	beforeAll(() => {
		rangePrototype.getBoundingClientRect = () => ({
			bottom: 0,
			height: 0,
			left: 0,
			right: 0,
			top: 0,
			width: 0
		});
		rangePrototype.getClientRects = () => [];
	});

	afterAll(() => Object.assign(rangePrototype, originalRangeMethods));

	beforeEach(() => {
		const container = document.createElement('div');

		document.body.appendChild(container);
		editor = CodeMirror(container, {value: ''});
		showHintSpy = jest.fn();
		editor.showHint = showHintSpy;
		story = fakeStory(3);
		story.passages[0].text = '';
		story.passages[1].text = '(set: $gold to 5)(set: $health to 10)';
		story.passages[2].text = 'You have $gold coins and a $goblet.';
	});

	afterEach(() => {
		editor.getWrapperElement().parentElement?.remove();
	});

	// Makes a change the way the editor does when the user types, then tells
	// listeners about it.

	function type(text: string) {
		editor.replaceRange(text, editor.getCursor());
		CodeMirror.signal(editor, 'inputRead', editor, {text: [text]});
	}

	function suggestions() {
		return showHintSpy.mock.calls[showHintSpy.mock.calls.length - 1][0].hint();
	}

	it('shows suggestions when a $ is typed', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		expect(showHintSpy).toHaveBeenCalledTimes(1);
		expect(showHintSpy.mock.calls[0][0]).toEqual(
			expect.objectContaining({completeSingle: false})
		);
	});

	it('suggests every variable in the story, in alphabetical order', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('You have $');
		expect(suggestions().list).toEqual(['$goblet', '$gold', '$health']);
	});

	it('replaces the whole variable, including its $, with the one chosen', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('You have $');
		expect(suggestions()).toEqual(
			expect.objectContaining({
				from: {ch: 9, line: 0},
				to: {ch: 10, line: 0}
			})
		);
	});

	it('narrows suggestions down as more is typed', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		type('h');
		expect(suggestions().list).toEqual(['$health']);
	});

	it('shows suggestions when typing in the middle of an existing variable', () => {
		editor.setValue('(set: $ to 5)');
		editor.setCursor({ch: 7, line: 0});
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('g');
		expect(showHintSpy).toHaveBeenCalledTimes(1);
		expect(suggestions().list).toEqual(['$goblet', '$gold']);
	});

	it("doesn't suggest the variable being typed itself", () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$gol');
		expect(suggestions().list).toEqual(['$gold']);
	});

	it('suggests variables used elsewhere in the passage being edited, using what is in the editor', () => {
		// The story hasn't caught up with the editor yet.

		editor.setValue('(set: $brandNew to 1)\n');
		editor.setCursor({ch: 0, line: 1});
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		expect(suggestions().list).toEqual([
			'$brandNew',
			'$goblet',
			'$gold',
			'$health'
		]);
	});

	it("doesn't suggest variables that are only in the story's copy of the passage being edited", () => {
		story.passages[0].text = '$stale';
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		expect(suggestions().list).toEqual(['$goblet', '$gold', '$health']);
	});

	it('uses the latest story when suggestions are already showing', () => {
		const {rerender} = renderHook(
			({story}) => useCodeMirrorVariableHints(story, story.passages[0], editor),
			{initialProps: {story}}
		);

		type('$');

		const updated = {
			...story,
			passages: [
				story.passages[0],
				{...story.passages[1], text: '$added'},
				story.passages[2]
			]
		};

		rerender({story: updated});
		expect(suggestions().list).toEqual(['$added', '$goblet', '$gold']);
	});

	it("doesn't show suggestions when something other than a variable is typed", () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('You have 5 gold');
		expect(showHintSpy).not.toHaveBeenCalled();
	});

	it('suggests nothing for an amount of money', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		type('5');
		expect(suggestions().list).toEqual([]);
	});

	it("doesn't show suggestions again if they're already showing", () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');
		editor.state.completionActive = {};
		type('g');
		expect(showHintSpy).toHaveBeenCalledTimes(1);
	});

	it('does nothing if not enabled', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor, false)
		);
		type('$');
		expect(showHintSpy).not.toHaveBeenCalled();
	});

	it("doesn't throw an error if there isn't an editor yet", () => {
		expect(() =>
			renderHook(() =>
				useCodeMirrorVariableHints(story, story.passages[0], undefined)
			)
		).not.toThrow();
	});

	it('stops listening to the editor when unmounted', () => {
		const {unmount} = renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);

		unmount();
		type('$');
		expect(showHintSpy).not.toHaveBeenCalled();
	});

	it('ends suggestions when a character that cannot be in a name is typed', () => {
		renderHook(() =>
			useCodeMirrorVariableHints(story, story.passages[0], editor)
		);
		type('$');

		const {closeCharacters} = showHintSpy.mock.calls[0][0];

		for (const character of [' ', ')', '.', "'", '-']) {
			expect(closeCharacters.test(character)).toBe(true);
		}

		for (const character of ['a', 'Z', '5', '_', 'é']) {
			expect(closeCharacters.test(character)).toBe(false);
		}
	});
});
