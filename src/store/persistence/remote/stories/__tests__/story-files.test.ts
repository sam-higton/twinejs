import {fakeStory} from '../../../../../test-util';
import {Story} from '../../../../stories';
import {tweeFileContents} from '../../../../twee-sync';
import {
	ConflictError,
	deleteObject,
	putObject,
	RemoteStorageError,
	resetConnection,
	SignedOutError
} from '../../client';
import {createMemoryStore, setOfflineStore} from '../../offline-store';
import {
	flushSaves,
	getSaveStatus,
	hasUnsavedChanges,
	resetSaveStatus,
	retrySaves
} from '../../save-status';
import {reloadApp} from '../../session';
import {removeLibraryEntry, setLibraryEntry} from '../library';
import {
	deleteStory,
	resetStoryFiles,
	saveStory,
	storyLoaded
} from '../story-files';

jest.mock('../../client', () => ({
	...jest.requireActual('../../client'),
	deleteObject: jest.fn(),
	getObject: jest.fn(),
	listObjects: jest.fn(),
	putObject: jest.fn()
}));
jest.mock('../../session');
jest.mock('../library', () => ({
	...jest.requireActual('../library'),
	removeLibraryEntry: jest.fn(),
	setLibraryEntry: jest.fn()
}));

const tweeOptions = {contentType: 'text/plain; charset=utf-8'};

describe('remote storage story files', () => {
	const deleteObjectMock = deleteObject as jest.Mock;
	const putObjectMock = putObject as jest.Mock;
	const reloadAppMock = reloadApp as jest.Mock;
	const removeLibraryEntryMock = removeLibraryEntry as jest.Mock;
	const setLibraryEntryMock = setLibraryEntry as jest.Mock;
	let story: Story;

	/**
	 * Returns a changed copy of a story, the way the reducer would.
	 */
	function changed(original: Story, text: string): Story {
		return {
			...original,
			passages: original.passages.map((passage, index) =>
				index === 0 ? {...passage, text} : passage
			)
		};
	}

	/**
	 * Marks a story as having been loaded from storage as it is.
	 */
	function loaded(original: Story, etag = '"loaded"') {
		storyLoaded(original, {
			etag,
			name: original.name,
			twee: tweeFileContents(original)
		});
	}

	beforeEach(() => {
		jest.useFakeTimers();
		setOfflineStore(createMemoryStore());
		resetConnection();
		jest.spyOn(console, 'warn').mockReturnValue();
		deleteObjectMock.mockResolvedValue(undefined);
		putObjectMock.mockResolvedValue({etag: '"saved"'});
		story = fakeStory(2);
		story.name = 'Mock Story';
	});

	afterEach(() => {
		resetStoryFiles();
		resetSaveStatus();
		jest.useRealTimers();
	});

	describe('saving a story that is not in storage yet', () => {
		it('creates its Twee file, refusing to overwrite an existing one', async () => {
			saveStory(story);
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				[
					'stories/Mock Story.twee',
					tweeFileContents(story),
					{...tweeOptions, ifNoneMatch: '*'}
				]
			]);
			expect(hasUnsavedChanges()).toBe(false);
			expect(getSaveStatus().state).toBe('saved');
		});

		it('records what Twee has no place for in the library', async () => {
			story.tags = ['mock-tag'];
			story.snapToGrid = false;
			saveStory(story);
			await flushSaves();
			expect(setLibraryEntryMock.mock.calls).toEqual([
				[story.ifid, {snapToGrid: false, tags: ['mock-tag']}]
			]);
		});

		it('waits a second after the last change, then saves once', async () => {
			const second = changed(story, 'second');
			const third = changed(story, 'third');

			saveStory(story);
			jest.advanceTimersByTime(900);
			saveStory(second);
			jest.advanceTimersByTime(900);
			saveStory(third);
			jest.advanceTimersByTime(999);
			expect(putObjectMock).not.toHaveBeenCalled();
			jest.advanceTimersByTime(1);
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(putObjectMock.mock.calls[0][1]).toBe(tweeFileContents(third));
		});
	});

	describe('saving a story that was loaded from storage', () => {
		beforeEach(() => loaded(story));

		it('replaces the file only if it is still the version that was loaded', async () => {
			const edited = changed(story, 'edited');

			saveStory(edited);
			await flushSaves();
			expect(putObjectMock.mock.calls).toEqual([
				[
					'stories/Mock Story.twee',
					tweeFileContents(edited),
					{...tweeOptions, ifMatch: '"loaded"'}
				]
			]);
		});

		it('uses the ETag from each save for the next one', async () => {
			saveStory(changed(story, 'one'));
			await flushSaves();
			saveStory(changed(story, 'two'));
			await flushSaves();
			expect(putObjectMock.mock.calls[1][2]).toEqual({
				...tweeOptions,
				ifMatch: '"saved"'
			});
		});

		it("doesn't save if the story's Twee is unchanged", async () => {
			saveStory({
				...story,
				lastUpdate: new Date(),
				selected: !story.selected,
				passages: story.passages.map(passage => ({...passage, selected: true}))
			});
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(deleteObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('still updates the library if only that has changed', async () => {
			saveStory({...story, tags: ['new-tag']});
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(setLibraryEntryMock.mock.calls).toEqual([
				[story.ifid, {snapToGrid: story.snapToGrid, tags: ['new-tag']}]
			]);
		});

		it('does nothing if given the same story object again', async () => {
			const edited = changed(story, 'edited');

			saveStory(edited);
			await flushSaves();
			saveStory(edited);
			expect(hasUnsavedChanges()).toBe(false);
			expect(putObjectMock).toHaveBeenCalledTimes(1);
		});

		it('saves under the name the file was loaded with, even if the Twee has another title', async () => {
			// e.g. the file has been renamed by hand in storage.

			const other = fakeStory(1);

			other.name = 'Title In Twee';
			storyLoaded(other, {
				etag: '"other"',
				name: 'File Name',
				twee: tweeFileContents(other)
			});
			saveStory(changed(other, 'edited'));
			await flushSaves();

			// It's renamed to match its title.

			expect(putObjectMock.mock.calls[0][0]).toBe('stories/Title In Twee.twee');
			expect(deleteObjectMock.mock.calls).toEqual([['stories/File Name.twee']]);
		});
	});

	describe('renaming a story', () => {
		beforeEach(() => loaded(story));

		it('creates a file with the new name, then deletes the old one', async () => {
			const events: string[] = [];

			putObjectMock.mockImplementation(async key => {
				events.push(`put ${key}`);
				return {etag: '"renamed"'};
			});
			deleteObjectMock.mockImplementation(async key => {
				events.push(`delete ${key}`);
			});

			const renamed = {...story, name: 'New Name'};

			saveStory(renamed);
			await flushSaves();
			expect(events).toEqual([
				'put stories/New Name.twee',
				'delete stories/Mock Story.twee'
			]);
			expect(putObjectMock.mock.calls).toEqual([
				[
					'stories/New Name.twee',
					tweeFileContents(renamed),
					{...tweeOptions, ifNoneMatch: '*'}
				]
			]);
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('saves later changes to the new file', async () => {
			const renamed = {...story, name: 'New Name'};

			putObjectMock.mockResolvedValue({etag: '"renamed"'});
			saveStory(renamed);
			await flushSaves();
			saveStory(changed(renamed, 'edited'));
			await flushSaves();
			expect(putObjectMock.mock.calls[1]).toEqual([
				'stories/New Name.twee',
				tweeFileContents(changed(renamed, 'edited')),
				{...tweeOptions, ifMatch: '"renamed"'}
			]);
			expect(deleteObjectMock).toHaveBeenCalledTimes(1);
		});

		it("doesn't delete the old file if creating the new one fails", async () => {
			putObjectMock.mockRejectedValue(new RemoteStorageError('mock', 500));
			saveStory({...story, name: 'New Name'});
			await flushSaves();
			expect(deleteObjectMock).not.toHaveBeenCalled();
			expect(getSaveStatus().state).toBe('failed');
		});

		it('finishes deleting the old file later if that fails', async () => {
			deleteObjectMock.mockRejectedValueOnce(
				new RemoteStorageError('mock', 500)
			);
			saveStory({...story, name: 'New Name'});
			await flushSaves();
			expect(getSaveStatus().state).toBe('failed');
			expect(hasUnsavedChanges()).toBe(true);
			retrySaves();
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(deleteObjectMock.mock.calls).toEqual([
				['stories/Mock Story.twee'],
				['stories/Mock Story.twee']
			]);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});
	});

	describe('deleting a story', () => {
		it('deletes its file and library entry', async () => {
			loaded(story);
			deleteStory(story.id);
			expect(hasUnsavedChanges()).toBe(true);
			await flushSaves();
			expect(deleteObjectMock.mock.calls).toEqual([
				['stories/Mock Story.twee']
			]);
			expect(removeLibraryEntryMock.mock.calls).toEqual([[story.ifid]]);
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('deletes the file under its newest name', async () => {
			loaded(story);
			saveStory({...story, name: 'New Name'});
			await flushSaves();
			deleteObjectMock.mockClear();
			deleteStory(story.id);
			await flushSaves();
			expect(deleteObjectMock.mock.calls).toEqual([['stories/New Name.twee']]);
		});

		it("doesn't touch storage for a story that was never saved", async () => {
			saveStory(story);
			deleteStory(story.id);
			await flushSaves();
			expect(putObjectMock).not.toHaveBeenCalled();
			expect(deleteObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('does nothing for a story it has never heard of', async () => {
			deleteStory('nonexistent');
			await flushSaves();
			expect(deleteObjectMock).not.toHaveBeenCalled();
			expect(hasUnsavedChanges()).toBe(false);
		});

		it('happens before a story created afterward with the same name is saved', async () => {
			const events: string[] = [];
			const replacement = fakeStory(1);

			replacement.name = story.name;
			putObjectMock.mockImplementation(async key => {
				events.push(`put ${key}`);
				return {etag: '"new"'};
			});
			deleteObjectMock.mockImplementation(async key => {
				// Make deleting slow.

				await new Promise(resolve => setTimeout(resolve, 50));
				events.push(`delete ${key}`);
			});
			loaded(story);
			deleteStory(story.id);
			saveStory(replacement);

			const flushed = flushSaves();

			await jest.advanceTimersByTimeAsync(100);
			await flushed;
			expect(events).toEqual([
				'delete stories/Mock Story.twee',
				'put stories/Mock Story.twee'
			]);
		});
	});

	describe('when a story has been changed somewhere else', () => {
		let edited: Story;

		beforeEach(async () => {
			loaded(story);
			edited = changed(story, 'edited');
			putObjectMock.mockRejectedValueOnce(
				new ConflictError('stories/Mock Story.twee')
			);
			saveStory(edited);
			await flushSaves();
		});

		it('reports a conflict for the story, and leaves storage alone', () => {
			expect(getSaveStatus()).toMatchObject({
				conflicts: [
					{
						id: story.id,
						keepMine: expect.any(Function),
						loadTheirs: expect.any(Function),
						name: 'Mock Story'
					}
				],
				state: 'conflict'
			});
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(hasUnsavedChanges()).toBe(true);
		});

		it("doesn't try again by itself when the story changes further", async () => {
			saveStory(changed(story, 'edited again'));
			jest.advanceTimersByTime(5000);
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(getSaveStatus().state).toBe('conflict');
		});

		it('overwrites the other version with the latest local one if the user keeps theirs', async () => {
			const latest = changed(story, 'edited again');

			saveStory(latest);
			getSaveStatus().conflicts[0].keepMine();
			await flushSaves();
			expect(putObjectMock.mock.calls[1]).toEqual([
				'stories/Mock Story.twee',
				tweeFileContents(latest),
				tweeOptions
			]);
			expect(getSaveStatus()).toMatchObject({conflicts: [], state: 'saved'});
			expect(hasUnsavedChanges()).toBe(false);

			// The next save is conditional again.

			saveStory(changed(story, 'once more'));
			await flushSaves();
			expect(putObjectMock.mock.calls[2][2]).toEqual({
				...tweeOptions,
				ifMatch: '"saved"'
			});
		});

		it('discards the local version, saves everything else, and reloads if the user loads the other version', async () => {
			const other = fakeStory(1);

			other.name = 'Other Story';
			saveStory(other);
			expect(reloadAppMock).not.toHaveBeenCalled();
			getSaveStatus().conflicts[0].loadTheirs();
			await flushSaves();
			await Promise.resolve();

			// The other story got saved, but the conflicted one was left alone.

			expect(putObjectMock.mock.calls.map(([key]) => key)).toEqual([
				'stories/Mock Story.twee',
				'stories/Other Story.twee'
			]);
			expect(hasUnsavedChanges()).toBe(false);
			expect(getSaveStatus().state).toBe('saved');
			expect(reloadAppMock).toHaveBeenCalledTimes(1);
		});
	});

	it('reports a conflict if a new story has the name of a file that already exists', async () => {
		putObjectMock.mockRejectedValueOnce(
			new ConflictError('stories/Mock Story.twee')
		);
		saveStory(story);
		await flushSaves();
		expect(getSaveStatus().state).toBe('conflict');
		expect(getSaveStatus().conflicts[0].name).toBe('Mock Story');
	});

	describe('when the user is signed out', () => {
		it('keeps changes and saves the latest ones once retried', async () => {
			loaded(story);
			putObjectMock.mockRejectedValueOnce(new SignedOutError());
			saveStory(changed(story, 'edited'));
			await flushSaves();
			expect(getSaveStatus().state).toBe('signedOut');

			const latest = changed(story, 'edited while signed out');

			saveStory(latest);
			jest.advanceTimersByTime(5000);
			await flushSaves();
			expect(putObjectMock).toHaveBeenCalledTimes(1);
			expect(hasUnsavedChanges()).toBe(true);
			retrySaves();
			await flushSaves();
			expect(putObjectMock.mock.calls[1]).toEqual([
				'stories/Mock Story.twee',
				tweeFileContents(latest),
				{...tweeOptions, ifMatch: '"loaded"'}
			]);
			expect(getSaveStatus().state).toBe('saved');
			expect(hasUnsavedChanges()).toBe(false);
		});
	});

	it('saves different stories independently', async () => {
		const other = fakeStory(1);

		other.name = 'Other Story';
		putObjectMock.mockImplementation(async key => {
			if (key === 'stories/Mock Story.twee') {
				throw new RemoteStorageError('mock', 500);
			}

			return {etag: '"ok"'};
		});
		saveStory(story);
		saveStory(other);
		await flushSaves();
		expect(putObjectMock.mock.calls.map(([key]) => key).sort()).toEqual([
			'stories/Mock Story.twee',
			'stories/Other Story.twee'
		]);
		expect(getSaveStatus().state).toBe('failed');
	});
});
