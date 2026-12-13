import {remotePassageId, remoteStoryId} from '../ids';

describe('remoteStoryId()', () => {
	it("returns the story's IFID in lowercase", () =>
		expect(remoteStoryId({ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC'})).toBe(
			'd674c58c-defa-4f70-b7a2-27742230c0fc'
		));
});

describe('remotePassageId()', () => {
	it('returns the same ID every time for the same story and passage name', () =>
		expect(remotePassageId('mock-story', 'Start')).toBe(
			remotePassageId('mock-story', 'Start')
		));

	it('returns an ID that starts with the story ID and is otherwise hexadecimal', () =>
		expect(remotePassageId('mock-story', 'Ünïcödé name / ✓')).toMatch(
			/^mock-story-[0-9a-f]{14}$/
		));

	it('returns different IDs for different passage names', () => {
		const names = [
			'',
			' ',
			'a',
			'A',
			'b',
			'ab',
			'ba',
			'Start',
			'start',
			'Start '
		];

		for (let i = 0; i < 2000; i++) {
			names.push(`Passage ${i}`);
		}

		expect(new Set(names.map(name => remotePassageId('s', name))).size).toBe(
			names.length
		);
	});

	it('returns different IDs for the same passage name in different stories', () =>
		expect(remotePassageId('a', 'Start')).not.toBe(
			remotePassageId('b', 'Start')
		));
});
