import {fakeStory} from '../../../../../test-util';
import {StoriesAction, StoriesState} from '../../../../stories';
import {saveMiddleware} from '../save-middleware';
import {deleteStory, saveStory} from '../story-files';

jest.mock('../story-files');

describe('stories remote storage save middleware', () => {
	const deleteStoryMock = deleteStory as jest.Mock;
	const saveStoryMock = saveStory as jest.Mock;
	let state: StoriesState;

	beforeEach(() => {
		state = [fakeStory(2), fakeStory(1)];
		jest.spyOn(console, 'warn').mockReturnValue();
	});

	it.each([
		['init', () => ({type: 'init', state: []})],
		[
			'repair',
			() => ({
				type: 'repair',
				allFormats: [],
				defaultFormat: {name: 'mock-name', version: '1.0.0'}
			})
		]
	])('takes no action when a %s action is received', (_, action) => {
		saveMiddleware(state, action() as StoriesAction);
		expect(saveStoryMock).not.toHaveBeenCalled();
		expect(deleteStoryMock).not.toHaveBeenCalled();
	});

	describe('when a createStory action is received', () => {
		it('saves the new story', () => {
			saveMiddleware(state, {
				type: 'createStory',
				props: {name: state[1].name}
			});
			expect(saveStoryMock.mock.calls).toEqual([[state[1]]]);
		});

		it('throws an error if the action has no name', () =>
			expect(() =>
				saveMiddleware(state, {type: 'createStory', props: {}})
			).toThrow());
	});

	it('deletes the story when a deleteStory action is received', () => {
		// The story is already gone from state by now.

		saveMiddleware([state[1]], {type: 'deleteStory', storyId: state[0].id});
		expect(deleteStoryMock.mock.calls).toEqual([[state[0].id]]);
		expect(saveStoryMock).not.toHaveBeenCalled();
	});

	describe('when an updateStory action is received', () => {
		it('saves the story', () => {
			saveMiddleware(state, {
				type: 'updateStory',
				props: {script: 'mock-script'},
				storyId: state[0].id
			});
			expect(saveStoryMock.mock.calls).toEqual([[state[0]]]);
		});

		it('saves the story when it has been renamed', () => {
			saveMiddleware(state, {
				type: 'updateStory',
				props: {name: 'new-name'},
				storyId: state[0].id
			});
			expect(saveStoryMock.mock.calls).toEqual([[state[0]]]);
			expect(deleteStoryMock).not.toHaveBeenCalled();
		});

		it("takes no action if the change isn't one that's saved", () => {
			saveMiddleware(state, {
				type: 'updateStory',
				props: {selected: true},
				storyId: state[0].id
			});
			expect(saveStoryMock).not.toHaveBeenCalled();
		});
	});

	it.each([
		['createPassage', (): any => ({props: {name: 'mock-name'}})],
		['createPassages', (): any => ({props: [{name: 'mock-name'}]})],
		['deletePassage', (): any => ({passageId: state[0].passages[0].id})],
		['deletePassages', (): any => ({passageIds: [state[0].passages[0].id]})]
	])('saves the story when a %s action is received', (type, rest) => {
		saveMiddleware(state, {
			type,
			storyId: state[0].id,
			...rest()
		} as StoriesAction);
		expect(saveStoryMock.mock.calls).toEqual([[state[0]]]);
	});

	describe('when an updatePassage action is received', () => {
		it('saves the story', () => {
			saveMiddleware(state, {
				type: 'updatePassage',
				passageId: state[0].passages[0].id,
				props: {text: 'mock-text'},
				storyId: state[0].id
			});
			expect(saveStoryMock.mock.calls).toEqual([[state[0]]]);
		});

		it("takes no action if the change isn't one that's saved", () => {
			saveMiddleware(state, {
				type: 'updatePassage',
				passageId: state[0].passages[0].id,
				props: {selected: true},
				storyId: state[0].id
			});
			expect(saveStoryMock).not.toHaveBeenCalled();
		});
	});

	describe('when an updatePassages action is received', () => {
		it('saves the story once', () => {
			saveMiddleware(state, {
				type: 'updatePassages',
				passageUpdates: {
					[state[0].passages[0].id]: {selected: true},
					[state[0].passages[1].id]: {text: 'mock-text'}
				},
				storyId: state[0].id
			});
			expect(saveStoryMock.mock.calls).toEqual([[state[0]]]);
		});

		it('takes no action if none of the changes are ones that are saved', () => {
			saveMiddleware(state, {
				type: 'updatePassages',
				passageUpdates: {
					[state[0].passages[0].id]: {selected: true},
					[state[0].passages[1].id]: {selected: false}
				},
				storyId: state[0].id
			});
			expect(saveStoryMock).not.toHaveBeenCalled();
		});
	});

	it('warns about actions it does not recognize', () => {
		saveMiddleware(state, {type: 'mock-unknown'} as any);
		expect(console.warn).toHaveBeenCalledTimes(1);
		expect(saveStoryMock).not.toHaveBeenCalled();
	});
});
