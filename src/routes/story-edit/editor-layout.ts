// How the story editor is set up--which windows and tabs are open, where
// they are, and where the story map is scrolled to--is remembered in the
// browser for each story, so that it's the same after the page is reloaded.

import {
	parseWindowStates,
	WindowState
} from '../../components/container/window-card';
import {
	defaultPassageEditorLimit,
	Dialog,
	DialogsState,
	LivePreviewDialog,
	PassageEditStack,
	PassageTagsDialog,
	StoryDetailsDialog,
	StoryJavaScriptDialog,
	StoryResourcesDialog,
	StorySearchDialog,
	StoryStylesheetDialog
} from '../../dialogs';
import {
	normalizePassageEditLayout,
	PassageEditGroup,
	passageEditWindowStateId,
	passageEditWindowStatePrefix
} from '../../dialogs/passage-edit/passage-edit-groups';
import {Story} from '../../store/stories';
import {isRemoteStorage} from '../../util/storage-mode';

// Dialogs that only need to know which story they're for. They're saved by
// name, because a component can't be.

const simpleDialogs: Record<string, React.ComponentType<any>> = {
	details: StoryDetailsDialog,
	javaScript: StoryJavaScriptDialog,
	livePreview: LivePreviewDialog,
	passageTags: PassageTagsDialog,
	resources: StoryResourcesDialog,
	search: StorySearchDialog,
	stylesheet: StoryStylesheetDialog
};

export interface SavedSimpleDialog {
	collapsed?: boolean;
	maximized?: boolean;
	/**
	 * What's been entered in the find and replace dialog, if this is one.
	 */
	search?: {
		find: string;
		flags: {
			includePassageNames: boolean;
			matchCase: boolean;
			useRegexes: boolean;
		};
		replace: string;
	};
	type: string;
}

/**
 * Passage editors are saved by passage name instead of ID, because a passage's
 * name is the same wherever and however the story is stored, and its ID isn't
 * always.
 */
export interface SavedPassageEditors {
	activeGroupId?: number;
	groups: {
		id: number;
		origin?: {left: number; top: number};
		passages: string[];
	}[];
	/**
	 * Names of every passage being edited, most recently used first.
	 */
	passages: string[];
	type: 'passageEditors';
}

export type SavedDialog = SavedPassageEditors | SavedSimpleDialog;

export interface SavedEditorLayout {
	/**
	 * Dialogs that are open, in the order they were opened.
	 */
	dialogs: SavedDialog[];
	/**
	 * How far the story map is scrolled.
	 */
	scroll?: {left: number; top: number};
	/**
	 * Position of the tab that's selected in the toolbar.
	 */
	toolbarTab?: number;
	/**
	 * Where windows are, by the ID each is remembered by.
	 */
	windows: Record<string, WindowState>;
}

/**
 * The key a story's editor layout is saved under in browser storage. It uses
 * the story's IFID, which stays the same however the story is stored.
 */
export function editorLayoutKey(story: Pick<Story, 'ifid'>) {
	return `twine-editor-layout-${story.ifid.toUpperCase()}`;
}

function isPassageEditors(dialog: SavedDialog): dialog is SavedPassageEditors {
	return dialog.type === 'passageEditors';
}

function isPoint(value: any): value is {left: number; top: number} {
	return (
		typeof value === 'object' &&
		value !== null &&
		Number.isFinite(value.left) &&
		Number.isFinite(value.top)
	);
}

function isTabIndex(value: unknown): value is number {
	return Number.isInteger(value) && (value as number) >= 0;
}

function isStringArray(value: unknown): value is string[] {
	return Array.isArray(value) && value.every(item => typeof item === 'string');
}

/**
 * Returns what the find and replace dialog needs to know apart from which
 * story it's for, from either its props or what was saved of them. Anything
 * missing or unusable is what the dialog starts out with when it's opened.
 */
function searchProps(source: any): NonNullable<SavedSimpleDialog['search']> {
	const flags = typeof source?.flags === 'object' ? source.flags : null;

	return {
		find: typeof source?.find === 'string' ? source.find : '',
		flags: {
			includePassageNames: flags?.includePassageNames !== false,
			matchCase: flags?.matchCase === true,
			useRegexes: flags?.useRegexes === true
		},
		replace: typeof source?.replace === 'string' ? source.replace : ''
	};
}

/**
 * Returns what should be saved about how the editor is set up for a story.
 *
 * @param dialogs - every dialog that's open
 * @param windows - where windows are
 * @param view - how far the story map is scrolled and which tab of the
 * toolbar is selected, where those are known
 */
export function editorLayout(
	story: Story,
	dialogs: DialogsState,
	windows: Record<string, WindowState>,
	view: Pick<SavedEditorLayout, 'scroll' | 'toolbarTab'> = {}
): SavedEditorLayout {
	const {scroll, toolbarTab} = view;

	const nameOf = (passageId: string) =>
		story.passages.find(({id}) => id === passageId)?.name;
	const namesOf = (passageIds: string[]) =>
		passageIds.map(nameOf).filter((name): name is string => name !== undefined);
	const saved: SavedDialog[] = [];
	let groupIds: number[] = [];

	for (const dialog of dialogs) {
		if (dialog.props?.storyId !== story.id) {
			continue;
		}

		if (dialog.component === PassageEditStack) {
			const layout = normalizePassageEditLayout({
				activeGroupId: dialog.props.activeGroupId,
				groups: dialog.props.groups,
				passageIds: dialog.props.passageIds ?? []
			});

			groupIds = layout.groups.map(({id}) => id);
			saved.push({
				type: 'passageEditors',
				activeGroupId: layout.activeGroupId,
				groups: layout.groups.map(({id, origin, passageIds}) => ({
					id,
					origin,
					passages: namesOf(passageIds)
				})),
				passages: namesOf(layout.passageIds)
			});
			continue;
		}

		const type = Object.keys(simpleDialogs).find(
			name => simpleDialogs[name] === dialog.component
		);

		if (type) {
			saved.push({
				type,
				collapsed: dialog.collapsed || undefined,
				maximized: dialog.maximized || undefined,
				search:
					dialog.component === StorySearchDialog
						? searchProps(dialog.props)
						: undefined
			});
		}
	}

	// A window for a group of passage editors that's gone shouldn't be
	// remembered: the next group to be given the same ID is a different window.

	const keptWindows: Record<string, WindowState> = {};

	for (const [id, state] of Object.entries(windows)) {
		if (
			!id.startsWith(passageEditWindowStatePrefix) ||
			groupIds.some(groupId => passageEditWindowStateId(groupId) === id)
		) {
			keptWindows[id] = state;
		}
	}

	return {
		dialogs: saved,
		scroll: isPoint(scroll) ? {left: scroll.left, top: scroll.top} : undefined,
		toolbarTab: isTabIndex(toolbarTab) ? toolbarTab : undefined,
		windows: keptWindows
	};
}

function passageEditorsDialog(
	story: Story,
	saved: SavedPassageEditors
): Dialog | undefined {
	if (!isStringArray(saved.passages) || !Array.isArray(saved.groups)) {
		return;
	}

	// Passages may have been renamed or deleted since.

	const idOf = (name: string) =>
		story.passages.find(passage => passage.name === name)?.id;
	const idsOf = (names: string[]) =>
		names.map(idOf).filter((id): id is string => id !== undefined);
	const passageIds = Array.from(new Set(idsOf(saved.passages))).slice(
		0,
		defaultPassageEditorLimit
	);

	if (passageIds.length === 0) {
		return;
	}

	const groups: PassageEditGroup[] = [];

	for (const group of saved.groups) {
		if (
			typeof group === 'object' &&
			group !== null &&
			Number.isInteger(group.id) &&
			isStringArray(group.passages)
		) {
			groups.push({
				id: group.id,
				origin: isPoint(group.origin)
					? {left: group.origin.left, top: group.origin.top}
					: undefined,
				passageIds: idsOf(group.passages)
			});
		}
	}

	return {
		collapsed: false,
		component: PassageEditStack,
		highlighted: false,
		maximized: false,
		props: {
			storyId: story.id,
			...normalizePassageEditLayout({
				groups,
				passageIds,
				activeGroupId: Number.isInteger(saved.activeGroupId)
					? saved.activeGroupId
					: undefined
			})
		}
	};
}

/**
 * Returns the dialogs that a saved layout says were open for a story, as far
 * as that still makes sense.
 */
export function dialogsFromEditorLayout(
	story: Story,
	layout: SavedEditorLayout
): DialogsState {
	const result: DialogsState = [];
	const seen = new Set<string>();
	let maximized = false;

	for (const saved of layout.dialogs) {
		// Each of these can only be open once.

		if (seen.has(saved.type)) {
			continue;
		}

		seen.add(saved.type);

		if (isPassageEditors(saved)) {
			const dialog = passageEditorsDialog(story, saved);

			if (dialog) {
				result.push(dialog);
			}

			continue;
		}

		if (!Object.hasOwnProperty.call(simpleDialogs, saved.type)) {
			continue;
		}

		const component = simpleDialogs[saved.type];

		// Resources only exist in a copy of the app that uses online storage.

		if (component === StoryResourcesDialog && !isRemoteStorage()) {
			continue;
		}

		// Only one dialog can be maximized, and a maximized one isn't collapsed.

		const isMaximized: boolean = saved.maximized === true && !maximized;

		maximized = maximized || isMaximized;
		result.push({
			component,
			collapsed: saved.collapsed === true && !isMaximized,
			highlighted: false,
			maximized: isMaximized,
			props:
				component === StorySearchDialog
					? {...searchProps(saved.search), storyId: story.id}
					: {storyId: story.id}
		});
	}

	return result;
}

/**
 * Loads the editor layout that was saved for a story. Returns undefined if
 * there isn't one, or it can't be read.
 */
export function loadEditorLayout(
	story: Pick<Story, 'ifid'>
): SavedEditorLayout | undefined {
	try {
		const stored = window.localStorage.getItem(editorLayoutKey(story));

		if (stored === null) {
			return;
		}

		const parsed = JSON.parse(stored);

		if (typeof parsed !== 'object' || parsed === null) {
			return;
		}

		return {
			dialogs: Array.isArray(parsed.dialogs)
				? parsed.dialogs.filter(
						(dialog: any) =>
							typeof dialog === 'object' &&
							dialog !== null &&
							typeof dialog.type === 'string'
					)
				: [],
			scroll: isPoint(parsed.scroll)
				? {left: parsed.scroll.left, top: parsed.scroll.top}
				: undefined,
			toolbarTab: isTabIndex(parsed.toolbarTab) ? parsed.toolbarTab : undefined,
			windows: parseWindowStates(parsed.windows)
		};
	} catch (error) {
		// Storage isn't available, or what's there isn't ours. Either way, the
		// editor just starts out the way it always used to.

		return;
	}
}

/**
 * Saves the editor layout for a story. If it can't be saved, e.g. because
 * browser storage is full, nothing happens: this is a convenience, and not
 * worth interrupting anyone over.
 */
export function saveEditorLayout(
	story: Pick<Story, 'ifid'>,
	layout: SavedEditorLayout
) {
	try {
		window.localStorage.setItem(editorLayoutKey(story), JSON.stringify(layout));
	} catch (error) {
		console.warn(`Couldn't save the editor layout: ${error}`);
	}
}
