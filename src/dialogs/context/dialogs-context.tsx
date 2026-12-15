import * as React from 'react';
import useThunkReducer, {Thunk} from 'react-hook-thunk-reducer';
import {reducer} from './reducer';
import {Dialogs} from './dialogs';
import {DialogsAction, DialogsState} from '../dialogs.types';

export interface DialogsContextProps {
	dispatch: React.Dispatch<DialogsAction | Thunk<DialogsState, DialogsAction>>;
	dialogs: DialogsState;
}

export const DialogsContext = React.createContext<DialogsContextProps>({
	dispatch: () => {},
	dialogs: []
});

DialogsContext.displayName = 'Dialogs';

export const useDialogsContext = () => React.useContext(DialogsContext);

export interface DialogsContextProviderProps {
	/**
	 * Dialogs that are open to begin with. Changing this later has no effect.
	 */
	initialDialogs?: DialogsState;
}

export const DialogsContextProvider: React.FC<
	DialogsContextProviderProps
> = props => {
	const [dialogs, dispatch] = useThunkReducer(
		reducer,
		props.initialDialogs ?? []
	);

	return (
		<DialogsContext.Provider value={{dispatch, dialogs}}>
			{props.children}
			<Dialogs />
		</DialogsContext.Provider>
	);
};
