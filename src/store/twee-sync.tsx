import * as React from 'react';
import {storyFileName, TwineElectronWindow} from '../electron/shared';
import {isElectronRenderer} from '../util/is-electron';
import {storyToTwee} from '../util/twee';
import {usePrefsContext} from './prefs';
import {Story, useStoriesContext} from './stories';

interface SyncedStory {
	/**
	 * Name the story had when it was synced. This determines its file name.
	 */
	name: string;
	/**
	 * The story object that was synced. Stories are immutable, so if we see the
	 * same object again, we know nothing's changed.
	 */
	story: Story;
	twee: string;
}

/**
 * Returns the contents of a Twee file for a story.
 */
export function tweeFileContents(story: Story) {
	const twee = storyToTwee(story);

	// End with a newline, as text files should.

	return twee.endsWith('\n') ? twee : twee + '\n';
}

/**
 * Keeps a Twee file for every story up to date as stories are created, edited,
 * renamed, and deleted. This is one-way: changes made to the files outside of
 * Twine aren't read back in, and are overwritten the next time the story
 * changes.
 *
 * This only does anything in the desktop app, when the `tweeSync` preference
 * is on. It should only be used once in the app, after state has loaded.
 *
 * @param delay - how long to wait after stories change, in milliseconds,
 * before updating files. This is so that a burst of changes causes one update.
 */
export function useTweeSync(delay = 500) {
	const {prefs} = usePrefsContext();
	const {stories} = useStoriesContext();
	const {twineElectron} = window as TwineElectronWindow;
	const enabled =
		prefs.tweeSync && isElectronRenderer() && !!twineElectron?.saveStoryTwee;

	// What we've most recently asked to be saved, keyed by story ID.

	const synced = React.useRef(new Map<string, SyncedStory>());

	// A ref so that the sync function always sees current stories, even when
	// it's called from an event listener.

	const currentStories = React.useRef(stories);

	currentStories.current = stories;

	const sync = React.useCallback(() => {
		const {twineElectron} = window as TwineElectronWindow;

		if (!twineElectron) {
			return;
		}

		const existingIds = new Set<string>();

		for (const story of currentStories.current) {
			existingIds.add(story.id);

			const previous = synced.current.get(story.id);

			if (previous?.story === story) {
				continue;
			}

			const twee = tweeFileContents(story);
			const renamed =
				!!previous &&
				storyFileName({...story, name: previous.name}) !== storyFileName(story);

			if (renamed) {
				twineElectron.renameStoryTwee(
					{id: story.id, name: previous!.name},
					{id: story.id, name: story.name}
				);
			}

			// Many changes to a story, like selecting a passage, don't affect its
			// Twee.

			if (renamed || previous?.twee !== twee) {
				twineElectron.saveStoryTwee({id: story.id, name: story.name}, twee);
			}

			synced.current.set(story.id, {story, twee, name: story.name});
		}

		// Anything we synced before that's gone now has been deleted.

		for (const [id, previous] of Array.from(synced.current)) {
			if (!existingIds.has(id)) {
				twineElectron.deleteStoryTwee({id, name: previous.name});
				synced.current.delete(id);
			}
		}
	}, []);

	React.useEffect(() => {
		if (!enabled) {
			// Forget what we've done so that if we're re-enabled, we bring every
			// file up to date.

			synced.current.clear();
			return;
		}

		const timeout = window.setTimeout(sync, delay);

		return () => window.clearTimeout(timeout);
	}, [delay, enabled, stories, sync]);

	// Don't lose a pending update if the app is closing.

	React.useEffect(() => {
		if (enabled) {
			window.addEventListener('beforeunload', sync);
			return () => window.removeEventListener('beforeunload', sync);
		}
	}, [enabled, sync]);
}

/**
 * Renders nothing, but keeps Twee copies of stories up to date. See
 * `useTweeSync()`.
 */
export const TweeSync: React.FC = () => {
	useTweeSync();
	return null;
};
