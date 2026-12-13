import {Editor} from 'codemirror';
import * as React from 'react';
import {
	matchingVariableNames,
	variableAtCursor,
	variableNamesInText
} from '../util/story-variables';
import {Passage, Story} from './stories';

/**
 * Suggests story variables as the user types one, i.e. as soon as they type a
 * `$`. Every variable used anywhere in the story is suggested, narrowed down
 * as more of the name is typed.
 *
 * @param passage - the passage the editor is for
 * @param editor - CodeMirror instance to add suggestions to, once it exists
 * @param enabled - only suggest if this is true. This is for story formats
 * where `$` doesn't mean a variable.
 */
export function useCodeMirrorVariableHints(
	story: Story,
	passage: Passage,
	editor: Editor | undefined,
	enabled = true
) {
	// Variables used in the rest of the story. The passage being edited is
	// handled separately below, because what's in the editor is more up to date
	// than what's in the story.

	const otherNames = React.useMemo(
		() =>
			story.passages.reduce<string[]>(
				(result, other) =>
					other.id === passage.id
						? result
						: [...result, ...variableNamesInText(other.text)],
				[]
			),
		[passage.id, story.passages]
	);

	// This is a ref so that suggestions that are already showing use the latest
	// names without us needing to listen to the editor again.

	const latestOtherNames = React.useRef(otherNames);

	latestOtherNames.current = otherNames;

	React.useEffect(() => {
		if (!editor || !enabled) {
			return;
		}

		function hint() {
			const cursor = editor!.getCursor();
			const variable = variableAtCursor(
				editor!.getLine(cursor.line),
				cursor.ch
			);

			if (!variable) {
				return {from: cursor, to: cursor, list: []};
			}

			const from = {line: cursor.line, ch: variable.from};
			const to = {line: cursor.line, ch: variable.to};

			// Don't suggest the variable that's being typed just because it's being
			// typed.

			const text = editor!.getValue();
			const ownNames = variableNamesInText(
				text.slice(0, editor!.indexFromPos(from)) +
					' ' +
					text.slice(editor!.indexFromPos(to))
			);

			return {
				from,
				to,
				list: matchingVariableNames(
					[...latestOtherNames.current, ...ownNames],
					variable.typed
				).map(name => `$${name}`)
			};
		}

		function handleInput(target: Editor) {
			if (target.state.completionActive) {
				return;
			}

			const cursor = target.getCursor();

			if (variableAtCursor(target.getLine(cursor.line), cursor.ch)) {
				target.showHint({
					hint,
					// Anything that can't be part of a variable name ends the
					// suggestions.
					closeCharacters: /[^\p{L}\p{N}_$]/u,
					completeSingle: false
				});
			}
		}

		editor.on('inputRead', handleInput);
		return () => editor.off('inputRead', handleInput);
	}, [editor, enabled]);
}
