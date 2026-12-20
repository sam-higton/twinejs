import {fakeStory} from '../../../../../test-util';
import {Story} from '../../../../stories';
import {storyToTwee} from '../../../../../util/twee';
import {getObject, listObjects, SignedOutError} from '../../client';
import {goToLogin} from '../../navigation';
import {createMemoryStore, setOfflineStore} from '../../offline-store';
import {remotePassageId} from '../ids';
import {loadLibrary} from '../library';
import {load} from '../load';
import {storyLoaded} from '../story-files';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	getObject: jest.fn(),
	listObjects: jest.fn()
}));
jest.mock('../../navigation');
jest.mock('../library');
jest.mock('../story-files');

describe('stories remote storage load', () => {
	const getObjectMock = getObject as jest.Mock;
	const goToLoginMock = goToLogin as jest.Mock;
	const listObjectsMock = listObjects as jest.Mock;
	const loadLibraryMock = loadLibrary as jest.Mock;
	const storyLoadedMock = storyLoaded as jest.Mock;
	let files: Record<string, {body: string; etag?: string; lastModified?: Date}>;
	let story: Story;

	function addStory(source: Story, fileName = source.name) {
		files[`stories/${fileName}.twee`] = {
			body: storyToTwee(source),
			etag: `"${fileName}"`,
			lastModified: new Date('2026-12-13T08:00:00.000Z')
		};
	}

	beforeEach(() => {
		jest.spyOn(console, 'warn').mockReturnValue();
		setOfflineStore(createMemoryStore());
		files = {};
		story = fakeStory(3);
		story.name = 'Mock Story';
		story.ifid = 'D674C58C-DEFA-4F70-B7A2-27742230C0FC';
		story.startPassage = story.passages[1].id;
		addStory(story);
		listObjectsMock.mockImplementation(async () =>
			Object.keys(files).map(key => ({key, etag: '"listed"'}))
		);
		getObjectMock.mockImplementation(async key => files[key]);
		loadLibraryMock.mockResolvedValue({});
	});

	it('lists stories under stories/', async () => {
		await load();
		expect(listObjectsMock.mock.calls).toEqual([['stories/']]);
	});

	it('resolves to the stories in each Twee file', async () => {
		const other = fakeStory(1);

		other.name = 'Other Story';
		addStory(other);

		const result = await load();

		expect(result.map(({name}) => name)).toEqual(['Mock Story', 'Other Story']);
		expect(result[0]).toMatchObject({
			ifid: story.ifid,
			name: story.name,
			script: story.script,
			storyFormat: story.storyFormat,
			storyFormatVersion: story.storyFormatVersion,
			stylesheet: story.stylesheet,
			zoom: story.zoom
		});
		// Twee doesn't promise an order for passages.

		const byName = (a: {name: string}, b: {name: string}) =>
			a.name.localeCompare(b.name);

		expect(
			result[0].passages
				.map(({name, tags, text}) => ({name, tags, text}))
				.sort(byName)
		).toEqual(
			story.passages
				.map(({name, tags, text}) => ({name, tags, text}))
				.sort(byName)
		);
	});

	it("uses the IFID in lowercase as each story's ID", async () => {
		const result = await load();

		expect(result[0].id).toBe('d674c58c-defa-4f70-b7a2-27742230c0fc');
		expect(
			result[0].passages.every(passage => passage.story === result[0].id)
		).toBe(true);
	});

	it('gives passages IDs based on their names, and keeps the start passage', async () => {
		const result = await load();

		expect(result[0].passages.map(({id}) => id).sort()).toEqual(
			story.passages
				.map(({name}) =>
					remotePassageId('d674c58c-defa-4f70-b7a2-27742230c0fc', name)
				)
				.sort()
		);

		for (const passage of result[0].passages) {
			expect(passage.id).toBe(
				remotePassageId('d674c58c-defa-4f70-b7a2-27742230c0fc', passage.name)
			);
		}

		expect(result[0].startPassage).toBe(
			remotePassageId(
				'd674c58c-defa-4f70-b7a2-27742230c0fc',
				story.passages[1].name
			)
		);
	});

	it('gives the same IDs every time', async () => {
		const first = await load();
		const second = await load();

		expect(second[0].id).toBe(first[0].id);
		expect(second[0].passages.map(({id}) => id)).toEqual(
			first[0].passages.map(({id}) => id)
		);
	});

	it('gives passages with the same name different IDs', async () => {
		files['stories/Mock Story.twee'].body +=
			`\n\n:: ${story.passages[0].name}\nduplicate\n`;

		const [result] = await load();

		expect(new Set(result.passages.map(({id}) => id)).size).toBe(4);
	});

	it('gives a new ID to a story whose IFID is used by an earlier one', async () => {
		addStory({...story, name: 'Copy'});

		const result = await load();

		expect(result.length).toBe(2);
		expect(result[0].id).toBe('d674c58c-defa-4f70-b7a2-27742230c0fc');
		expect(result[1].id).not.toBe(result[0].id);
		expect(
			result[1].passages.every(passage => passage.story === result[1].id)
		).toBe(true);
	});

	it("sets each story's last update to when its file was last modified", async () => {
		const [result] = await load();

		expect(result.lastUpdate).toEqual(new Date('2026-12-13T08:00:00.000Z'));
	});

	it('applies tags and snap to grid from the library', async () => {
		const other = fakeStory(1);

		other.name = 'Other Story';
		addStory(other);
		loadLibraryMock.mockResolvedValue({
			[story.ifid]: {snapToGrid: false, tags: ['one', 'two']}
		});

		const result = await load();

		expect(result[0]).toMatchObject({snapToGrid: false, tags: ['one', 'two']});
		expect(result[1]).toMatchObject({snapToGrid: true, tags: []});
	});

	it('records what was loaded for each story, so that it can be saved later', async () => {
		addStory({...fakeStory(1), name: 'Title In Twee'}, 'File Name');

		const result = await load();

		expect(storyLoadedMock.mock.calls).toEqual([
			[
				result[0],
				{
					etag: '"Mock Story"',
					name: 'Mock Story',
					twee: files['stories/Mock Story.twee'].body
				}
			],
			[
				result[1],
				{
					etag: '"File Name"',
					name: 'File Name',
					twee: files['stories/File Name.twee'].body
				}
			]
		]);
	});

	it("uses the listing's ETag if fetching the file didn't give one", async () => {
		delete files['stories/Mock Story.twee'].etag;
		await load();
		expect(storyLoadedMock.mock.calls[0][1].etag).toBe('"listed"');
	});

	it('ignores files that are not stories', async () => {
		files['stories/notes.txt'] = {body: 'hello'};
		files['stories/sub/Nested.twee'] = files['stories/Mock Story.twee'];
		expect((await load()).length).toBe(1);
		expect(getObjectMock.mock.calls).toEqual([['stories/Mock Story.twee']]);
	});

	it('skips a file that was deleted after being listed', async () => {
		listObjectsMock.mockResolvedValue([
			{key: 'stories/Gone.twee'},
			{key: 'stories/Mock Story.twee'}
		]);
		expect((await load()).map(({name}) => name)).toEqual(['Mock Story']);
	});

	it("skips a file that can't be parsed, with a warning", async () => {
		// Make parsing blow up for the first file only.

		const twee = jest.requireActual('../../../../../util/twee');
		const spy = jest.spyOn(twee, 'storyFromTwee').mockImplementationOnce(() => {
			throw new Error('mock-parse-error');
		});
		const other = fakeStory(1);

		other.name = 'A Story';
		addStory(other);

		const result = await load();

		expect(result.map(({name}) => name)).toEqual(['A Story']);
		expect(storyLoadedMock).toHaveBeenCalledTimes(1);
		expect(console.warn).toHaveBeenCalled();
		spy.mockRestore();
	});

	it('resolves to an empty array if there are no stories', async () => {
		files = {};
		expect(await load()).toEqual([]);
	});

	it('rejects if stories cannot be listed', async () => {
		listObjectsMock.mockRejectedValue(new Error('mock-error'));
		await expect(load()).rejects.toThrow('mock-error');
	});

	it('rejects if a story cannot be fetched', async () => {
		getObjectMock.mockRejectedValue(new Error('mock-error'));
		await expect(load()).rejects.toThrow('mock-error');
	});

	it('goes to the sign in page, and never resolves, if the user is signed out', async () => {
		let settled = false;

		listObjectsMock.mockRejectedValue(new SignedOutError());
		load().then(
			() => (settled = true),
			() => (settled = true)
		);
		await new Promise(resolve => setTimeout(resolve, 10));
		expect(goToLoginMock).toHaveBeenCalledTimes(1);
		expect(settled).toBe(false);
	});
});
