import {faker} from '@faker-js/faker';
import {createStory} from '../create-story';
import {PrefsState} from '../../../prefs';
import {Story} from '../../stories.types';
import {fakePrefs, fakeStory} from '../../../../test-util';
import {isRemoteStorage} from '../../../../util/storage-mode';

jest.mock('../../../../util/storage-mode');

describe('createStory action creator', () => {
	let dispatch: jest.Mock;
	let name: string;
	let prefs: PrefsState;
	let stories: Story[];

	beforeEach(() => {
		(isRemoteStorage as jest.Mock).mockReturnValue(false);
		dispatch = jest.fn();
		name = faker.lorem.words(3);
		prefs = fakePrefs();
		stories = [fakeStory()];
	});

	describe('the thunk it returns', () => {
		it('dispatches a createStory action with the default story format', () => {
			createStory(stories, prefs, {name})(dispatch, () => stories);
			expect(dispatch.mock.calls).toEqual([
				[
					{
						type: 'createStory',
						props: {
							name,
							id: expect.any(String),
							storyFormat: prefs.storyFormat.name,
							storyFormatVersion: prefs.storyFormat.version
						}
					}
				]
			]);
		});

		it('throws an error if an empty name is provided', () =>
			expect(() =>
				createStory(stories, prefs, {name: ''})(dispatch, () => stories)
			).toThrow());

		it('throws an error if a story exists in state with the same name', () =>
			expect(() =>
				createStory(stories, prefs, {name: stories[0].name})(
					dispatch,
					() => stories
				)
			).toThrow());

		it('returns the ID of the new story', () => {
			const id = createStory(stories, prefs, {name})(dispatch, () => stories);

			expect(dispatch.mock.calls[0][0].props.id).toBe(id);
		});

		it('allows the format to be overridden', () => {
			createStory(stories, prefs, {
				name,
				storyFormat: 'mock-story-format',
				storyFormatVersion: '1.2.3'
			})(dispatch, () => stories);

			expect(dispatch.mock.calls[0][0].props.storyFormat).toBe(
				'mock-story-format'
			);
			expect(dispatch.mock.calls[0][0].props.storyFormatVersion).toBe('1.2.3');
		});
	});

	describe('when stories are kept in online storage', () => {
		beforeEach(() => (isRemoteStorage as jest.Mock).mockReturnValue(true));

		it('gives the story an IFID, and uses it in lowercase as the story ID', () => {
			const id = createStory(stories, prefs, {name})(dispatch, () => stories);
			const {props} = dispatch.mock.calls[0][0];

			expect(props.ifid).toMatch(/^[0-9A-F-]{36}$/);
			expect(props.id).toBe(props.ifid.toLowerCase());
			expect(id).toBe(props.id);
		});

		it('uses the IFID given, if there is one', () => {
			const id = createStory(stories, prefs, {
				name,
				ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC'
			})(dispatch, () => stories);

			expect(id).toBe('d674c58c-defa-4f70-b7a2-27742230c0fc');
			expect(dispatch.mock.calls[0][0].props).toMatchObject({
				id: 'd674c58c-defa-4f70-b7a2-27742230c0fc',
				ifid: 'D674C58C-DEFA-4F70-B7A2-27742230C0FC'
			});
		});
	});
});
