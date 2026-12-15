import {fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {DialogsContextProvider, useDialogsContext} from '../dialogs-context';
import {DialogsState} from '../../dialogs.types';

const MockDialog: React.FC<{name: string}> = ({name}) => (
	<div data-testid={`mock-dialog-${name}`} />
);

const Inspector: React.FC = () => {
	const {dialogs, dispatch} = useDialogsContext();

	return (
		<>
			<div data-testid="dialog-count">{dialogs.length}</div>
			<button
				onClick={() =>
					dispatch({
						type: 'addDialog',
						component: MockDialog,
						props: {name: 'added'}
					})
				}
			>
				add
			</button>
		</>
	);
};

describe('<DialogsContextProvider>', () => {
	function dialog(name: string): DialogsState[0] {
		return {
			collapsed: false,
			component: MockDialog,
			highlighted: false,
			maximized: false,
			props: {name}
		};
	}

	it('starts with no dialogs by default', () => {
		render(
			<DialogsContextProvider>
				<Inspector />
			</DialogsContextProvider>
		);
		expect(screen.getByTestId('dialog-count')).toHaveTextContent('0');
	});

	it('starts with the dialogs in the initialDialogs prop, and shows them', () => {
		render(
			<DialogsContextProvider initialDialogs={[dialog('one'), dialog('two')]}>
				<Inspector />
			</DialogsContextProvider>
		);
		expect(screen.getByTestId('dialog-count')).toHaveTextContent('2');
		expect(screen.getByTestId('mock-dialog-one')).toBeInTheDocument();
		expect(screen.getByTestId('mock-dialog-two')).toBeInTheDocument();
	});

	it('adds dialogs after the initial ones', () => {
		render(
			<DialogsContextProvider initialDialogs={[dialog('one')]}>
				<Inspector />
			</DialogsContextProvider>
		);
		fireEvent.click(screen.getByText('add'));
		expect(screen.getByTestId('dialog-count')).toHaveTextContent('2');
		expect(screen.getByTestId('mock-dialog-added')).toBeInTheDocument();
	});

	it('ignores later changes to the initialDialogs prop', () => {
		const {rerender} = render(
			<DialogsContextProvider initialDialogs={[dialog('one')]}>
				<Inspector />
			</DialogsContextProvider>
		);

		rerender(
			<DialogsContextProvider initialDialogs={[]}>
				<Inspector />
			</DialogsContextProvider>
		);
		expect(screen.getByTestId('mock-dialog-one')).toBeInTheDocument();
	});
});
