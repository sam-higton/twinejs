import {usePublishing} from './use-publishing';
import {isElectronRenderer} from '../util/is-electron';
import {isRemoteStorage} from '../util/storage-mode';
import {TwineElectronWindow} from '../electron/shared';
import {flushSaves} from './persistence/remote/save-status';
import {flushLocalWrites} from './persistence/remote/stories/story-files';
import {remotePassageId, remoteStoryId} from './persistence/remote/stories/ids';
import {Story, useStoriesContext} from './stories';

export interface UseStoryLaunchProps {
	playStory: (storyId: string) => Promise<void>;
	proofStory: (storyId: string) => Promise<void>;
	testStory: (storyId: string, startPassageId?: string) => Promise<void>;
}

/**
 * Opens a route of the app in a new tab, when stories are kept in online
 * storage. The new tab loads stories from there, so we need to make sure
 * everything's been saved first. If it can't be, because there's no
 * connection, the new tab finds the latest changes in the offline copy.
 *
 * @param route - function returning the route to open, given IDs of the story
 * and passage as they'll be in the new tab
 */
async function launchFromRemoteStorage(
	stories: Story[],
	storyId: string,
	passageId: string | undefined,
	route: (storyId: string, passageId?: string) => string
) {
	// Open the tab right away, while the browser still sees this as a response
	// to the user clicking something. If we waited until after saving, it would
	// probably be blocked as a pop-up.

	const tab = window.open('about:blank', '_blank');

	await flushSaves();
	await flushLocalWrites();

	// In the new tab, IDs come from what's saved, which may not be the IDs we
	// have here--for a passage that was just created, say.

	const story = stories.find(({id}) => id === storyId);
	const passage = story?.passages.find(({id}) => id === passageId);
	const remoteId = story ? remoteStoryId(story) : storyId;
	const url = new URL(window.location.href);

	url.hash = route(
		remoteId,
		passage ? remotePassageId(remoteId, passage.name) : passageId
	);

	if (tab) {
		tab.location.href = url.href;
	} else {
		window.open(url.href, '_blank');
	}
}

/**
 * Provides functions to launch a story that include the correct handling for
 * both web and Electron contexts.
 */
export function useStoryLaunch(): UseStoryLaunchProps {
	const {proofStory, publishStory} = usePublishing();
	const {stories} = useStoriesContext();

	if (isElectronRenderer()) {
		const {twineElectron} = window as TwineElectronWindow;

		if (!twineElectron) {
			throw new Error('Electron bridge is not present on window.');
		}

		// These are async to match the type in the browser context.

		return {
			playStory: async storyId => {
				twineElectron.openHtmlWithScratchFile(
					await publishStory(storyId),
					`play-${storyId}.html`
				);
			},
			proofStory: async storyId => {
				twineElectron.openHtmlWithScratchFile(
					await proofStory(storyId),
					`proof-${storyId}.html`
				);
			},
			testStory: async (storyId, startPassageId) => {
				twineElectron.openHtmlWithScratchFile(
					await publishStory(storyId, {
						formatOptions: 'debug',
						startId: startPassageId
					}),
					`test-${storyId}.html`
				);
			}
		};
	}

	if (isRemoteStorage()) {
		return {
			playStory: storyId =>
				launchFromRemoteStorage(
					stories,
					storyId,
					undefined,
					id => `#/stories/${id}/play`
				),
			proofStory: storyId =>
				launchFromRemoteStorage(
					stories,
					storyId,
					undefined,
					id => `#/stories/${id}/proof`
				),
			testStory: (storyId, startPassageId) =>
				launchFromRemoteStorage(
					stories,
					storyId,
					startPassageId,
					(id, passageId) =>
						passageId
							? `#/stories/${id}/test/${passageId}`
							: `#/stories/${id}/test`
				)
		};
	}

	return {
		playStory: async storyId => {
			window.open(`#/stories/${storyId}/play`, '_blank');
		},
		proofStory: async storyId => {
			window.open(`#/stories/${storyId}/proof`, '_blank');
		},
		testStory: async (storyId, startPassageId) => {
			window.open(
				startPassageId
					? `#/stories/${storyId}/test/${startPassageId}`
					: `#/stories/${storyId}/test`,
				'_blank'
			);
		}
	};
}
