import {Story} from '../../store/stories/stories.types';

export interface TwineElectronWindow extends Window {
	twineElectron?: {
		deleteStory(story: Story): void;
		deleteStoryTwee(story: Pick<Story, 'id' | 'name'>): void;
		loadPrefs(): Promise<any>;
		loadStories(): Promise<any>;
		loadStoryFormats(): Promise<any>;
		onceStoryRenamed(callback: () => void): void;
		openHtmlWithScratchFile(data: string, filename: string): void;
		renameStory(oldStory: Story, newStory: Story): void;
		renameStoryTwee(
			oldStory: Pick<Story, 'id' | 'name'>,
			newStory: Pick<Story, 'id' | 'name'>
		): void;
		saveStoryHtml(story: Story, data: string): void;
		saveStoryTwee(story: Pick<Story, 'id' | 'name'>, twee: string): void;
		saveJson(filename: string, data: any): void;
	};
}
