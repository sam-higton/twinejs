import {
	Dialog,
	LivePreviewDialog,
	PassageEditStack,
	PassageTagsDialog,
	StoryDetailsDialog,
	StoryJavaScriptDialog,
	StoryResourcesDialog,
	StorySearchDialog,
	StoryStylesheetDialog
} from '../../../dialogs';
import {Story} from '../../../store/stories';
import {fakeStory} from '../../../test-util';
import {isRemoteStorage} from '../../../util/storage-mode';
import {
	dialogsFromEditorLayout,
	editorLayout,
	editorLayoutKey,
	loadEditorLayout,
	saveEditorLayout,
	SavedEditorLayout
} from '../editor-layout';

jest.mock('../../../util/storage-mode');

const windowState = {
	mode: 'floating' as const,
	rect: {height: 300, left: 10, top: 20, width: 400}
};

function dialog(
	component: React.ComponentType<any>,
	props: Record<string, any>,
	other?: Partial<Dialog>
): Dialog {
	return {
		component,
		props,
		collapsed: false,
		highlighted: false,
		maximized: false,
		...other
	};
}

describe('editor layouts', () => {
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	let story: Story;

	beforeEach(() => {
		isRemoteStorageMock.mockReturnValue(true);
		window.localStorage.clear();
		story = fakeStory(4);
		story.passages.forEach((passage, index) => {
			passage.name = `passage-${index}`;
		});
	});

	afterAll(() => window.localStorage.clear());

	describe('editorLayoutKey()', () => {
		it("is based on the story's IFID, whatever case that's in", () => {
			expect(editorLayoutKey({ifid: 'abc-DEF'})).toBe(
				'twine-editor-layout-ABC-DEF'
			);
		});
	});

	describe('editorLayout()', () => {
		it('records nothing open if there are no dialogs', () =>
			expect(editorLayout(story, [], {})).toEqual({
				dialogs: [],
				windows: {}
			}));

		it.each([
			['details', StoryDetailsDialog],
			['javaScript', StoryJavaScriptDialog],
			['livePreview', LivePreviewDialog],
			['passageTags', PassageTagsDialog],
			['resources', StoryResourcesDialog],
			['stylesheet', StoryStylesheetDialog]
		])('records a %s dialog', (type, component) =>
			expect(
				editorLayout(story, [dialog(component, {storyId: story.id})], {})
					.dialogs
			).toEqual([{type}])
		);

		it('records whether a dialog is collapsed or maximized', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(StoryDetailsDialog, {storyId: story.id}, {collapsed: true}),
						dialog(
							StoryJavaScriptDialog,
							{storyId: story.id},
							{maximized: true}
						)
					],
					{}
				).dialogs
			).toEqual([
				{type: 'details', collapsed: true},
				{type: 'javaScript', maximized: true}
			]));

		it('records what has been entered in a find and replace dialog', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(StorySearchDialog, {
							find: 'mock-find',
							flags: {
								includePassageNames: false,
								matchCase: true,
								useRegexes: true
							},
							replace: 'mock-replace',
							storyId: story.id
						})
					],
					{}
				).dialogs
			).toEqual([
				{
					type: 'search',
					search: {
						find: 'mock-find',
						flags: {
							includePassageNames: false,
							matchCase: true,
							useRegexes: true
						},
						replace: 'mock-replace'
					}
				}
			]));

		it('records dialogs in the order they are open', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(StoryStylesheetDialog, {storyId: story.id}),
						dialog(StoryDetailsDialog, {storyId: story.id})
					],
					{}
				).dialogs.map(({type}) => type)
			).toEqual(['stylesheet', 'details']));

		it('records passage editors by passage name', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(PassageEditStack, {
							activeGroupId: 1,
							groups: [
								{
									id: 0,
									passageIds: [story.passages[0].id, story.passages[2].id]
								},
								{
									id: 1,
									origin: {left: 50, top: 60},
									passageIds: [story.passages[1].id]
								}
							],
							passageIds: [
								story.passages[1].id,
								story.passages[2].id,
								story.passages[0].id
							],
							storyId: story.id
						})
					],
					{}
				).dialogs
			).toEqual([
				{
					type: 'passageEditors',
					activeGroupId: 1,
					groups: [
						{id: 0, passages: ['passage-0', 'passage-2']},
						{id: 1, origin: {left: 50, top: 60}, passages: ['passage-1']}
					],
					passages: ['passage-1', 'passage-2', 'passage-0']
				}
			]));

		it('records passage editors that have not been arranged into windows yet', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(PassageEditStack, {
							passageIds: [story.passages[1].id, story.passages[0].id],
							storyId: story.id
						})
					],
					{}
				).dialogs
			).toEqual([
				{
					type: 'passageEditors',
					activeGroupId: 0,
					groups: [{id: 0, passages: ['passage-1', 'passage-0']}],
					passages: ['passage-1', 'passage-0']
				}
			]));

		it('leaves out dialogs for another story', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(StoryDetailsDialog, {storyId: 'other'}),
						dialog(PassageEditStack, {
							passageIds: [story.passages[0].id],
							storyId: 'other'
						})
					],
					{}
				).dialogs
			).toEqual([]));

		it("leaves out dialogs it doesn't know about", () =>
			expect(
				editorLayout(story, [dialog(() => null, {storyId: story.id})], {})
					.dialogs
			).toEqual([]));

		it('records where windows are', () =>
			expect(
				editorLayout(story, [], {
					'live-preview': {...windowState, zIndex: 4},
					'story-resources': windowState
				}).windows
			).toEqual({
				'live-preview': {...windowState, zIndex: 4},
				'story-resources': windowState
			}));

		it('only records passage editor windows that are open', () =>
			expect(
				editorLayout(
					story,
					[
						dialog(PassageEditStack, {
							groups: [{id: 1, passageIds: [story.passages[0].id]}],
							passageIds: [story.passages[0].id],
							storyId: story.id
						})
					],
					{
						'passage-editors-0': windowState,
						'passage-editors-1': {...windowState, mode: 'left'},
						'passage-editors-10': windowState
					}
				).windows
			).toEqual({'passage-editors-1': {...windowState, mode: 'left'}}));

		it('records how far the story map is scrolled and the toolbar tab', () =>
			expect(
				editorLayout(story, [], {}, {scroll: {left: 5, top: 6}, toolbarTab: 2})
			).toEqual({
				dialogs: [],
				scroll: {left: 5, top: 6},
				toolbarTab: 2,
				windows: {}
			}));

		it('can be saved as JSON and loaded again unchanged', () => {
			const layout = editorLayout(
				story,
				[
					dialog(PassageEditStack, {
						passageIds: [story.passages[0].id],
						storyId: story.id
					}),
					dialog(StoryDetailsDialog, {storyId: story.id}, {collapsed: true})
				],
				{'passage-editors-0': {...windowState, zIndex: 2}},
				{scroll: {left: 5, top: 6}, toolbarTab: 1}
			);

			saveEditorLayout(story, layout);
			expect(loadEditorLayout(story)).toEqual(
				JSON.parse(JSON.stringify(layout))
			);
		});
	});

	describe('dialogsFromEditorLayout()', () => {
		function restore(dialogs: any[]) {
			return dialogsFromEditorLayout(story, {dialogs, windows: {}});
		}

		it('returns nothing if nothing was open', () =>
			expect(restore([])).toEqual([]));

		it.each([
			['details', StoryDetailsDialog],
			['javaScript', StoryJavaScriptDialog],
			['livePreview', LivePreviewDialog],
			['passageTags', PassageTagsDialog],
			['resources', StoryResourcesDialog],
			['stylesheet', StoryStylesheetDialog]
		])('opens a %s dialog the same way the toolbar does', (type, component) =>
			expect(restore([{type}])).toEqual([
				dialog(component, {storyId: story.id})
			])
		);

		it('restores whether a dialog is collapsed or maximized', () =>
			expect(
				restore([
					{type: 'details', collapsed: true},
					{type: 'javaScript', maximized: true}
				])
			).toEqual([
				dialog(StoryDetailsDialog, {storyId: story.id}, {collapsed: true}),
				dialog(StoryJavaScriptDialog, {storyId: story.id}, {maximized: true})
			]));

		it('only maximizes one dialog, and never collapses that one', () => {
			const result = restore([
				{type: 'details', collapsed: true, maximized: true},
				{type: 'javaScript', maximized: true}
			]);

			expect(result.map(({collapsed}) => collapsed)).toEqual([false, false]);
			expect(result.map(({maximized}) => maximized)).toEqual([true, false]);
		});

		it('restores what was entered in a find and replace dialog', () =>
			expect(
				restore([
					{
						type: 'search',
						search: {
							find: 'mock-find',
							flags: {
								includePassageNames: false,
								matchCase: true,
								useRegexes: true
							},
							replace: 'mock-replace'
						}
					}
				])
			).toEqual([
				dialog(StorySearchDialog, {
					find: 'mock-find',
					flags: {
						includePassageNames: false,
						matchCase: true,
						useRegexes: true
					},
					replace: 'mock-replace',
					storyId: story.id
				})
			]));

		it.each([
			['is missing', undefined],
			['is unusable', {find: 1, flags: 'bad', replace: null}]
		])(
			'opens an empty find and replace dialog if what was entered %s',
			(_, search) =>
				expect(restore([{type: 'search', search}])).toEqual([
					dialog(StorySearchDialog, {
						find: '',
						flags: {
							includePassageNames: true,
							matchCase: false,
							useRegexes: false
						},
						replace: '',
						storyId: story.id
					})
				])
		);

		it("doesn't open resources in a copy of the app without online storage", () => {
			isRemoteStorageMock.mockReturnValue(false);
			expect(restore([{type: 'resources'}, {type: 'details'}])).toEqual([
				dialog(StoryDetailsDialog, {storyId: story.id})
			]);
		});

		it('restores passage editors', () =>
			expect(
				restore([
					{
						type: 'passageEditors',
						activeGroupId: 1,
						groups: [
							{id: 0, passages: ['passage-0', 'passage-2']},
							{id: 1, origin: {left: 50, top: 60}, passages: ['passage-1']}
						],
						passages: ['passage-1', 'passage-2', 'passage-0']
					}
				])
			).toEqual([
				dialog(PassageEditStack, {
					activeGroupId: 1,
					groups: [
						{
							id: 0,
							origin: undefined,
							passageIds: [story.passages[0].id, story.passages[2].id]
						},
						{
							id: 1,
							origin: {left: 50, top: 60},
							passageIds: [story.passages[1].id]
						}
					],
					passageIds: [
						story.passages[1].id,
						story.passages[2].id,
						story.passages[0].id
					],
					storyId: story.id
				})
			]));

		it('leaves out passages that no longer exist, and windows left empty', () => {
			const [result] = restore([
				{
					type: 'passageEditors',
					activeGroupId: 1,
					groups: [
						{id: 0, passages: ['passage-0', 'gone-1']},
						{id: 1, passages: ['gone-2']}
					],
					passages: ['gone-2', 'gone-1', 'passage-0']
				}
			]);

			expect(result.props).toEqual({
				activeGroupId: 0,
				groups: [
					{id: 0, origin: undefined, passageIds: [story.passages[0].id]}
				],
				passageIds: [story.passages[0].id],
				storyId: story.id
			});
		});

		it("doesn't open passage editors if none of the passages exist now", () =>
			expect(
				restore([
					{
						type: 'passageEditors',
						groups: [{id: 0, passages: ['gone']}],
						passages: ['gone']
					},
					{type: 'details'}
				])
			).toEqual([dialog(StoryDetailsDialog, {storyId: story.id})]));

		it('puts passages that are not in a window into one', () => {
			const [result] = restore([
				{
					type: 'passageEditors',
					groups: [],
					passages: ['passage-1', 'passage-0']
				}
			]);

			expect(result.props?.groups).toEqual([
				{id: 0, passageIds: [story.passages[1].id, story.passages[0].id]}
			]);
			expect(result.props?.passageIds).toEqual([
				story.passages[1].id,
				story.passages[0].id
			]);
		});

		it.each([
			['no passages', {type: 'passageEditors', groups: []}],
			['no groups', {type: 'passageEditors', passages: ['passage-0']}],
			[
				'passages that are not names',
				{type: 'passageEditors', groups: [], passages: [1, null]}
			]
		])('ignores passage editors saved with %s', (_, saved) =>
			expect(restore([saved])).toEqual([])
		);

		it('ignores unusable windows of passage editors', () => {
			const [result] = restore([
				{
					type: 'passageEditors',
					activeGroupId: 'bad',
					groups: [
						null,
						'bad',
						{id: 'bad', passages: ['passage-0']},
						{id: 2, passages: 'bad'},
						{id: 3, origin: {left: 'bad'}, passages: ['passage-1']}
					],
					passages: ['passage-0', 'passage-1']
				}
			]);

			expect(result.props?.groups).toEqual([
				{
					id: 3,
					origin: undefined,
					passageIds: [story.passages[1].id, story.passages[0].id]
				}
			]);
			expect(result.props?.activeGroupId).toBe(3);
		});

		it('opens each kind of dialog only once', () =>
			expect(
				restore([{type: 'details'}, {type: 'details'}]).map(
					({component}) => component
				)
			).toEqual([StoryDetailsDialog]));

		it.each([['unknown'], ['toString'], ['constructor']])(
			'ignores a dialog of type "%s"',
			type => expect(restore([{type}])).toEqual([])
		);
	});

	describe('loadEditorLayout()', () => {
		function store(value: unknown) {
			window.localStorage.setItem(
				editorLayoutKey(story),
				typeof value === 'string' ? value : JSON.stringify(value)
			);
		}

		it('returns undefined if nothing has been saved for the story', () => {
			saveEditorLayout(fakeStory(), {dialogs: [], windows: {}});
			expect(loadEditorLayout(story)).toBeUndefined();
		});

		it('returns what was saved for the story, whatever case its IFID is in', () => {
			const layout: SavedEditorLayout = {
				dialogs: [{type: 'details'}],
				scroll: {left: 1, top: 2},
				toolbarTab: 3,
				windows: {'live-preview': windowState}
			};

			saveEditorLayout({ifid: story.ifid.toLowerCase()}, layout);
			expect(loadEditorLayout({ifid: story.ifid.toUpperCase()})).toEqual(
				layout
			);
		});

		it.each([
			['is not JSON', '{bad'],
			['is null', 'null'],
			['is not an object', '"bad"']
		])('returns undefined if what was saved %s', (_, value) => {
			store(value);
			expect(loadEditorLayout(story)).toBeUndefined();
		});

		it('leaves out anything unusable in what was saved', () => {
			store({
				dialogs: [null, 'bad', {type: 1}, {type: 'details'}],
				scroll: {left: 'bad', top: 1},
				toolbarTab: -1,
				windows: {bad: {mode: 'bad'}, good: windowState}
			});
			expect(loadEditorLayout(story)).toEqual({
				dialogs: [{type: 'details'}],
				scroll: undefined,
				toolbarTab: undefined,
				windows: {good: windowState}
			});
		});

		it('treats missing parts of what was saved as empty', () => {
			store({});
			expect(loadEditorLayout(story)).toEqual({
				dialogs: [],
				scroll: undefined,
				toolbarTab: undefined,
				windows: {}
			});
		});

		it('returns undefined if browser storage is not available', () => {
			const spy = jest
				.spyOn(Storage.prototype, 'getItem')
				.mockImplementation(() => {
					throw new Error('mock-error');
				});

			expect(loadEditorLayout(story)).toBeUndefined();
			spy.mockRestore();
		});
	});

	describe('saveEditorLayout()', () => {
		it("only warns if the layout can't be saved", () => {
			const warn = jest.spyOn(console, 'warn').mockReturnValue();
			const spy = jest
				.spyOn(Storage.prototype, 'setItem')
				.mockImplementation(() => {
					throw new Error('mock-error');
				});

			expect(() =>
				saveEditorLayout(story, {dialogs: [], windows: {}})
			).not.toThrow();
			expect(warn).toHaveBeenCalledTimes(1);
			spy.mockRestore();
			warn.mockRestore();
		});
	});
});
