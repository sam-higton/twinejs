import {
	matchingVariableNames,
	variableAtCursor,
	variableNamesInText
} from '../story-variables';

describe('variableNamesInText()', () => {
	it('returns the names of variables in text, without the $', () => {
		expect(
			variableNamesInText('(set: $gold to 5)(if: $hasKey)[You have $gold.]')
		).toEqual(['gold', 'hasKey']);
	});

	it('returns each name once, in the order they first appear', () => {
		expect(variableNamesInText('$b $a $b $c $a')).toEqual(['b', 'a', 'c']);
	});

	it('returns an empty array if there are no variables', () => {
		expect(variableNamesInText('No variables here.')).toEqual([]);
		expect(variableNamesInText('')).toEqual([]);
	});

	it('allows underscores, digits, and non-English letters in names', () => {
		expect(variableNamesInText('$_private $player2 $café $名前')).toEqual([
			'_private',
			'player2',
			'café',
			'名前'
		]);
	});

	it("doesn't treat amounts of money as variables", () => {
		expect(variableNamesInText('It costs $5, or $10.50.')).toEqual([]);
	});

	it("doesn't treat a $ by itself as a variable", () => {
		expect(variableNamesInText('$ $ $.')).toEqual([]);
	});

	it('stops a name at punctuation', () => {
		expect(variableNamesInText("$name's $list's 1st of $a.b")).toEqual([
			'name',
			'list',
			'a'
		]);
	});

	it('is case-sensitive', () => {
		expect(variableNamesInText('$Gold $gold')).toEqual(['Gold', 'gold']);
	});
});

describe('variableAtCursor()', () => {
	it('returns the variable just before the position', () => {
		expect(variableAtCursor('You have $go', 12)).toEqual({
			from: 9,
			to: 12,
			typed: 'go'
		});
	});

	it('returns an empty name right after a $', () => {
		expect(variableAtCursor('You have $', 10)).toEqual({
			from: 9,
			to: 10,
			typed: ''
		});
	});

	it('includes the rest of the name after the position', () => {
		expect(variableAtCursor('(set: $gold to 5)', 9)).toEqual({
			from: 6,
			to: 11,
			typed: 'go'
		});
	});

	it('uses the variable nearest the position if there are several on the line', () => {
		expect(variableAtCursor('$first and $second', 15)).toEqual({
			from: 11,
			to: 18,
			typed: 'sec'
		});
	});

	it.each([
		['there is no $ on the line', 'You have go', 11],
		['the position is before the $', 'You have $go', 5],
		['a space separates the $ from the position', '$gold is', 8],
		['punctuation separates the $ from the position', '$gold.', 6],
		['the line is empty', '', 0]
	])('returns undefined if %s', (_, line, ch) => {
		expect(variableAtCursor(line, ch)).toBeUndefined();
	});

	it('still returns a result when what has been typed starts with a digit', () => {
		// So that suggestions go away, instead of being stuck on what they
		// showed for the $ alone.

		expect(variableAtCursor('$5', 2)).toEqual({from: 0, to: 2, typed: '5'});
	});
});

describe('matchingVariableNames()', () => {
	it('returns every name in alphabetical order if nothing has been typed', () => {
		expect(matchingVariableNames(['gold', 'Health', 'armor'], '')).toEqual([
			'armor',
			'gold',
			'Health'
		]);
	});

	it('returns names that contain what was typed, ignoring case', () => {
		expect(
			matchingVariableNames(['gold', 'hasGoldKey', 'health', 'GOLDEN'], 'gol')
		).toEqual(['gold', 'GOLDEN', 'hasGoldKey']);
	});

	it('puts names that start with what was typed first', () => {
		expect(
			matchingVariableNames(['aKey', 'keyCount', 'bKey', 'key'], 'key')
		).toEqual(['key', 'keyCount', 'aKey', 'bKey']);
	});

	it('removes duplicates', () => {
		expect(matchingVariableNames(['gold', 'gold', 'health'], '')).toEqual([
			'gold',
			'health'
		]);
	});

	it('keeps names that differ only by case, in a consistent order', () => {
		expect(matchingVariableNames(['gold', 'Gold'], 'g')).toEqual([
			'Gold',
			'gold'
		]);
		expect(matchingVariableNames(['Gold', 'gold'], 'g')).toEqual([
			'Gold',
			'gold'
		]);
	});

	it('returns an empty array if nothing matches', () => {
		expect(matchingVariableNames(['gold'], 'x')).toEqual([]);
		expect(matchingVariableNames(['gold'], '5')).toEqual([]);
		expect(matchingVariableNames([], '')).toEqual([]);
	});

	it("doesn't change the array it's given", () => {
		const names = ['b', 'a'];

		matchingVariableNames(names, '');
		expect(names).toEqual(['b', 'a']);
	});
});
