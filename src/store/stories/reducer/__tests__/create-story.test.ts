import {createStory} from '../create-story';
import {fakeStory} from '../../../../test-util';
import {isRemoteStorage} from '../../../../util/storage-mode';

jest.mock('../../../../util/storage-mode');

describe('Story reducer createStory action handler', () => {
	beforeEach(() => (isRemoteStorage as jest.Mock).mockReturnValue(false));

	it('adds a story to state', () => {
		const story = fakeStory();

		expect(createStory([], story)).toEqual([story]);
	});

	it('does not overwrite existing stories', () => {
		const story1 = fakeStory();
		const story2 = fakeStory();

		expect(createStory([story1], story2)).toEqual([story1, story2]);
	});

	it('issues a warning and makes no changes if a story with the same ID already exists in state', () => {
		const story1 = fakeStory();
		const story2 = fakeStory();
		const state = [story1, story2];

		story2.id = story1.id;

		const warnSpy = jest
			.spyOn(global.console, 'warn')
			.mockImplementation(() => {});

		expect(createStory(state, story2)).toBe(state);
		expect(warnSpy).toHaveBeenCalledTimes(1);
	});

	it('issues a warning and makes no changes if a story with the same name already exists in state', () => {
		const story1 = fakeStory();
		const story2 = fakeStory();
		const state = [story1];

		story2.name = story1.name;

		const warnSpy = jest
			.spyOn(global.console, 'warn')
			.mockImplementation(() => {});

		expect(createStory(state, story2)).toEqual(state);
		expect(warnSpy).toHaveBeenCalledTimes(1);
	});

	it('assigns the story an ID and IFID if not specified', () => {
		const story = fakeStory(0) as any;

		delete story.id;
		delete story.ifid;

		expect(createStory([], story)).toEqual([
			{...story, ifid: expect.any(String), id: expect.any(String)}
		]);
	});

	it("sets the story's lastUpdate if not specified", () => {
		const story = fakeStory(0) as any;

		delete story.lastUpdate;

		expect(createStory([], story)).toEqual([
			{...story, lastUpdate: expect.any(Date)}
		]);
	});

	it('ensures all passages have the correct story property', () => {
		const story = fakeStory(5);

		story.passages = story.passages.map(passage => ({
			...passage,
			story: 'wrong'
		}));

		const result = createStory([], story);

		result[0].passages.forEach(passage =>
			expect(passage.story).toBe(result[0].id)
		);
	});

	describe('when stories are kept in online storage', () => {
		beforeEach(() => {
			(isRemoteStorage as jest.Mock).mockReturnValue(true);
			jest.spyOn(console, 'warn').mockReturnValue();
		});

		it("uses the story's IFID in lowercase as its ID if no ID is specified", () => {
			const [story] = createStory([], {
				ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC',
				name: 'mock-name',
				passages: [{name: 'mock-passage'} as any]
			});

			expect(story.id).toBe('d674c58c-defa-4f70-b7a2-27742230c0fc');
			expect(story.passages[0].story).toBe(story.id);
		});

		it('does the same with an IFID it has assigned', () => {
			const [story] = createStory([], {name: 'mock-name'});

			expect(story.ifid).toEqual(expect.any(String));
			expect(story.id).toBe(story.ifid.toLowerCase());
		});

		it('keeps an ID that is specified', () => {
			const [story] = createStory([], {
				id: 'mock-id',
				ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC',
				name: 'mock-name'
			});

			expect(story.id).toBe('mock-id');
		});

		it('assigns a different ID if another story already has the one it would use', () => {
			const existing = fakeStory();

			existing.id = 'd674c58c-defa-4f70-b7a2-27742230c0fc';

			const result = createStory([existing], {
				ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC',
				name: 'mock-name'
			});

			expect(result.length).toBe(2);
			expect(result[1].id).toEqual(expect.any(String));
			expect(result[1].id).not.toBe(existing.id);
		});
	});
});
