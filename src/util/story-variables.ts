/**
 * A variable name being typed or edited on a line of text.
 */
export interface VariableAtCursor {
	/**
	 * Index in the line of the `$` that starts the variable.
	 */
	from: number;
	/**
	 * Index in the line just past the end of the variable's name.
	 */
	to: number;
	/**
	 * The part of the name before the cursor, without the `$`.
	 */
	typed: string;
}

/**
 * Returns the names of story variables used in some text, in the order they
 * first appear and without their leading `$`. This is the syntax Harlowe and
 * SugarCube use: a `$` followed by a name made of letters, digits, and
 * underscores that doesn't start with a digit. That last part is what keeps
 * amounts of money from being mistaken for variables.
 */
export function variableNamesInText(text: string) {
	const result = new Set<string>();

	for (const match of text.matchAll(/\$([\p{L}_][\p{L}\p{N}_]*)/gu)) {
		result.add(match[1]);
	}

	return Array.from(result);
}

/**
 * If a position in a line of text is inside or at the end of a story variable,
 * returns where the variable is and what's been typed of it so far.
 */
export function variableAtCursor(
	line: string,
	ch: number
): VariableAtCursor | undefined {
	const before = /\$([\p{L}\p{N}_]*)$/u.exec(line.slice(0, ch));

	if (!before) {
		return;
	}

	const after = /^[\p{L}\p{N}_]*/u.exec(line.slice(ch));

	return {
		from: before.index,
		to: ch + (after ? after[0].length : 0),
		typed: before[1]
	};
}

/**
 * Returns the variable names that should be suggested for what's been typed
 * so far: those that contain it, ignoring case, with the ones that start with
 * it first. Each list is in alphabetical order, and there are no duplicates.
 */
export function matchingVariableNames(names: string[], typed: string) {
	const lowerTyped = typed.toLowerCase();
	const matches = Array.from(new Set(names)).filter(name =>
		name.toLowerCase().includes(lowerTyped)
	);
	const startsWith = (name: string) =>
		name.toLowerCase().startsWith(lowerTyped);

	return matches.sort((a, b) => {
		if (startsWith(a) !== startsWith(b)) {
			return startsWith(a) ? -1 : 1;
		}

		return (
			a.localeCompare(b, undefined, {sensitivity: 'base'}) || (a < b ? -1 : 1)
		);
	});
}
