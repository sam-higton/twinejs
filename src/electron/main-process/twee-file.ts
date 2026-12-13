import {app, shell} from 'electron';
import {mkdirp, move, pathExists, readFile, rename, writeFile} from 'fs-extra';
import {join} from 'path';
import {getAppPref} from './app-prefs';
import {i18n} from './locales';
import {storyFileName} from '../shared/story-filename';
import {Story} from '../../store/stories/stories.types';

// Twee copies of stories are a one-way export. Twine writes them as stories
// change, but never reads them back, so they're kept in a folder of their own
// instead of the story library.

/**
 * What's needed to identify a story's Twee file.
 */
export type TweeFileStory = Pick<Story, 'id' | 'name'>;

/**
 * Returns the path to the directory where Twee copies of stories are saved.
 * This can be overridden by the app pref `tweeFolderPath`.
 */
export function tweeDirectoryPath() {
	const folderPref = getAppPref('tweeFolderPath');

	return typeof folderPref === 'string'
		? folderPref
		: join(
				app.getPath('documents'),
				i18n.t('common.appName'),
				i18n.t('electron.tweeDirectoryName')
		  );
}

function tweeFilePath(story: TweeFileStory) {
	if (typeof story?.name !== 'string' || typeof story?.id !== 'string') {
		throw new Error('Story has no name or ID');
	}

	return join(tweeDirectoryPath(), storyFileName(story as Story, '.twee'));
}

/**
 * Saves the Twee version of a story to the Twee directory. If the file there
 * already has the same contents, it's left untouched so that its modification
 * date only changes when the story does. Returns a promise that resolves to
 * whether the file was written.
 */
export async function saveStoryTwee(story: TweeFileStory, twee: string) {
	const savedFilePath = tweeFilePath(story);

	await mkdirp(tweeDirectoryPath());

	if (await pathExists(savedFilePath)) {
		if ((await readFile(savedFilePath, 'utf8')) === twee) {
			return false;
		}
	}

	// As with story files, save to a temp file first, then replace the existing
	// file, so that it's left intact if anything goes wrong.

	const tempFilePath = join(app.getPath('temp'), `${story.id}.twee`);

	console.log(`Saving ${savedFilePath}`);
	await writeFile(tempFilePath, twee, 'utf8');
	await move(tempFilePath, savedFilePath, {overwrite: true});
	return true;
}

/**
 * Renames the Twee file of a story after the story itself has been renamed.
 * If the story didn't have a Twee file, this does nothing.
 */
export async function renameStoryTwee(
	oldStory: TweeFileStory,
	newStory: TweeFileStory
) {
	const oldPath = tweeFilePath(oldStory);
	const newPath = tweeFilePath(newStory);

	if (oldPath === newPath || !(await pathExists(oldPath))) {
		return;
	}

	console.log(`Renaming ${oldPath} to ${newPath}`);
	await rename(oldPath, newPath);
}

/**
 * Moves the Twee file of a story to the trash. If the story didn't have a
 * Twee file, this does nothing.
 */
export async function deleteStoryTwee(story: TweeFileStory) {
	const deletedFilePath = tweeFilePath(story);

	if (!(await pathExists(deletedFilePath))) {
		return;
	}

	console.log(`Trashing ${deletedFilePath}`);
	await shell.trashItem(deletedFilePath);
}

/**
 * Shows the Twee directory in the user's file browser, creating it first if
 * need be.
 */
export async function revealTweeDirectory() {
	await mkdirp(tweeDirectoryPath());
	return await shell.openPath(tweeDirectoryPath());
}
