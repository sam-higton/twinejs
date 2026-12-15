import * as React from 'react';
import {
	createWindowStateStore,
	WindowStateContext
} from '../../components/container/window-card';
import {DialogsContextProvider, useDialogsContext} from '../../dialogs';
import {passageEditWindowStatePrefix} from '../../dialogs/passage-edit/passage-edit-groups';
import {Story} from '../../store/stories';
import {
	dialogsFromEditorLayout,
	editorLayout,
	loadEditorLayout,
	saveEditorLayout,
	SavedEditorLayout
} from './editor-layout';

// How long the story map has to stay still before where it's scrolled to is
// saved.

const scrollSaveDelay = 250;

// What was saved for the story when the editor opened, for
// `useEditorLayoutSaving()` to pick up where it left off.

const InitialLayoutContext = React.createContext<SavedEditorLayout | undefined>(
	undefined
);

export interface EditorLayoutProviderProps {
	/**
	 * The story being edited. If it's undefined (it doesn't exist), nothing is
	 * restored.
	 */
	story?: Story;
}

/**
 * Provides dialogs to the story editor, starting with the ones that were open
 * the last time the story was edited in this browser, where they were.
 */
export const EditorLayoutProvider: React.FC<EditorLayoutProviderProps> = ({
	children,
	story
}) => {
	// All of this is only worked out once, when the editor opens. After that,
	// the dialogs and windows themselves are in charge.

	const [initial] = React.useState(() => {
		const layout = story && loadEditorLayout(story);

		return {
			layout,
			dialogs: story && layout ? dialogsFromEditorLayout(story, layout) : [],
			windows: createWindowStateStore(layout?.windows)
		};
	});

	return (
		<InitialLayoutContext.Provider value={initial.layout}>
			<WindowStateContext.Provider value={initial.windows}>
				<DialogsContextProvider initialDialogs={initial.dialogs}>
					{children}
				</DialogsContextProvider>
			</WindowStateContext.Provider>
		</InitialLayoutContext.Provider>
	);
};

/**
 * Keeps what's saved about how the editor is set up for a story up to date,
 * and scrolls the story map back to where it was when the editor opens. This
 * is meant to be used inside an `<EditorLayoutProvider>`; without one, it
 * still saves but has nothing to restore.
 *
 * Returns which tab of the toolbar should be selected to begin with, and a
 * function to call when the user selects another.
 *
 * @param scrollElement - the element that scrolls the story map
 */
export function useEditorLayoutSaving(
	story: Story,
	scrollElement: React.RefObject<HTMLElement>
) {
	const {dialogs} = useDialogsContext();
	const windows = React.useContext(WindowStateContext);
	const initialLayout = React.useContext(InitialLayoutContext);
	const scroll = React.useRef(initialLayout?.scroll);
	const toolbarTab = React.useRef(initialLayout?.toolbarTab);
	const latest = React.useRef({dialogs, story});

	latest.current = {dialogs, story};

	const save = React.useCallback(() => {
		const {dialogs, story} = latest.current;

		saveEditorLayout(
			story,
			editorLayout(story, dialogs, windows?.all() ?? {}, {
				scroll: scroll.current,
				toolbarTab: toolbarTab.current
			})
		);
	}, [windows]);

	const onSelectToolbarTab = React.useCallback(
		(index: number) => {
			toolbarTab.current = index;
			save();
		},
		[save]
	);

	// Put the story map back where it was. This is a layout effect so that the
	// map is never seen anywhere else first.

	React.useLayoutEffect(() => {
		const element = scrollElement.current;

		if (element && scroll.current) {
			element.scrollLeft = scroll.current.left;
			element.scrollTop = scroll.current.top;
		}
		// Only when the editor opens.
	}, []);

	// Save whenever dialogs change. Passage editors are saved by passage name,
	// so a rename needs saving too.

	const passageNames = story.passages.map(({name}) => name).join('\n');

	React.useEffect(() => {
		// The window for a group of passage editors that's been closed must be
		// forgotten right away, before another group is given the same ID.

		if (windows) {
			const kept = editorLayout(story, dialogs, windows.all()).windows;

			for (const id of Object.keys(windows.all())) {
				if (id.startsWith(passageEditWindowStatePrefix) && !(id in kept)) {
					windows.delete(id);
				}
			}
		}

		save();
		// The story is only used for what's in the dependencies below.
	}, [dialogs, passageNames, save, story.id, story.ifid, windows]);

	// Save whenever a window is moved.

	React.useEffect(() => windows?.subscribe(save), [save, windows]);

	// Save where the map is scrolled to once it's stopped moving, and as the
	// page is left.

	React.useEffect(() => {
		const element = scrollElement.current;
		let timeout: number | undefined;

		function handleScroll() {
			if (!element) {
				return;
			}

			scroll.current = {left: element.scrollLeft, top: element.scrollTop};
			window.clearTimeout(timeout);
			timeout = window.setTimeout(save, scrollSaveDelay);
		}

		function saveNow() {
			window.clearTimeout(timeout);
			save();
		}

		element?.addEventListener('scroll', handleScroll, {passive: true});
		window.addEventListener('pagehide', saveNow);
		return () => {
			element?.removeEventListener('scroll', handleScroll);
			window.removeEventListener('pagehide', saveNow);
			saveNow();
		};
	}, [save, scrollElement]);

	return {onSelectToolbarTab, defaultToolbarTab: initialLayout?.toolbarTab};
}
