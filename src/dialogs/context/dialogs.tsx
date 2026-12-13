import isEqual from 'lodash/isEqual';
import * as React from 'react';
import {useScrollbarSize} from 'react-scrollbar-size';
import {CSSTransition, TransitionGroup} from 'react-transition-group';
import {useDialogsContext} from '.';
import {isFloatingDialog} from './floating-dialogs';
import {usePrefsContext} from '../../store/prefs';
import {Dialog, DialogsState} from '../dialogs.types';
import './dialogs.css';

interface KeyedDialog {
	dialog: Pick<Dialog, 'component' | 'props'>;
	key: number;
}

/**
 * Returns a React key for every dialog that stays the same for as long as the
 * dialog is open. Using a dialog's position in the list isn't good enough,
 * because when a dialog closes, the ones after it move up. React would then
 * treat them as different dialogs and rebuild them, losing whatever state they
 * had--for example, where a window had been moved to, or how far the user had
 * played into a story preview.
 */
function useDialogKeys(dialogs: DialogsState) {
	const previous = React.useRef<KeyedDialog[]>([]);
	const nextKey = React.useRef(0);
	const unused = [...previous.current];
	const keys: (number | undefined)[] = [];

	function take(test: (keyed: KeyedDialog) => boolean) {
		const index = unused.findIndex(test);

		return index === -1 ? undefined : unused.splice(index, 1)[0].key;
	}

	// First, find dialogs that haven't changed at all.

	dialogs.forEach((dialog, index) => {
		keys[index] = take(
			({dialog: other}) =>
				other.component === dialog.component &&
				isEqual(other.props, dialog.props)
		);
	});

	// Anything left is either new, or an existing dialog whose props changed.
	// For the latter, look for a dialog of the same kind we haven't accounted
	// for yet.

	const result = dialogs.map(
		(dialog, index) =>
			keys[index] ??
			take(({dialog: other}) => other.component === dialog.component) ??
			nextKey.current++
	);

	previous.current = dialogs.map(({component, props}, index) => ({
		dialog: {component, props},
		key: result[index]
	}));
	return result;
}

// TODO move this to separate module to avoid circular dep
const DialogTransition: React.FC = props => (
	<CSSTransition classNames="pop" timeout={200} {...props}>
		{props.children}
	</CSSTransition>
);

// Floating dialogs manage their own windows, which animate individually. We
// don't want to animate the layer that contains them.
const FloatingDialogTransition: React.FC = props => (
	<CSSTransition classNames="floating" timeout={0} {...props}>
		{props.children}
	</CSSTransition>
);

export const Dialogs: React.FC = () => {
	const {height, width} = useScrollbarSize();
	const {prefs} = usePrefsContext();
	const {dispatch, dialogs} = useDialogsContext();
	const keys = useDialogKeys(dialogs);

	// Floating dialogs don't take up space in the column of docked dialogs.

	const hasUnmaximized = dialogs.some(
		dialog => !dialog.maximized && !isFloatingDialog(dialog)
	);
	const containerStyle: React.CSSProperties = {
		paddingLeft: `calc(100% - (${prefs.dialogWidth}px + 2 * (var(--grid-size))))`,
		marginBottom: height,
		marginRight: width
	};
	const maximizedStyle: React.CSSProperties = {
		marginRight: hasUnmaximized
			? `calc(${prefs.dialogWidth}px + var(--grid-size))`
			: 0
	};

	return (
		<div className="dialogs" style={containerStyle}>
			<TransitionGroup component={null}>
				{dialogs.map((dialog, index) => {
					const managementProps = {
						collapsed: dialog.collapsed,
						highlighted: dialog.highlighted,
						maximized: dialog.maximized,
						onChangeCollapsed: (collapsed: boolean) =>
							dispatch({type: 'setDialogCollapsed', collapsed, index}),
						onChangeHighlighted: (highlighted: boolean) =>
							dispatch({type: 'setDialogHighlighted', highlighted, index}),
						onChangeMaximized: (maximized: boolean) =>
							dispatch({type: 'setDialogMaximized', maximized, index}),
						onChangeProps: (props: Record<string, any>) =>
							dispatch({type: 'setDialogProps', index, props}),
						onClose: () => dispatch({type: 'removeDialog', index})
					};

					if (isFloatingDialog(dialog)) {
						return (
							<FloatingDialogTransition key={keys[index]}>
								<dialog.component {...dialog.props} {...managementProps} />
							</FloatingDialogTransition>
						);
					}

					return (
						<DialogTransition key={keys[index]}>
							{dialog.maximized ? (
								<div className="maximized" style={maximizedStyle}>
									<dialog.component {...dialog.props} {...managementProps} />
								</div>
							) : (
								<dialog.component {...dialog.props} {...managementProps} />
							)}
						</DialogTransition>
					);
				})}
			</TransitionGroup>
		</div>
	);
};
