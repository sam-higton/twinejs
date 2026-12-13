import {Dialog} from '../dialogs.types';

/**
 * A dialog component can set a static `floating` property to true to signal
 * that instead of rendering a card docked at the side of the page, it renders
 * its own windows (in a `<WindowLayer>`) that float over the whole page.
 */
export interface FloatingDialogComponent {
	floating?: boolean;
}

/**
 * Does a dialog render floating windows instead of a docked card?
 */
export function isFloatingDialog(dialog: Pick<Dialog, 'component'>) {
	return (dialog.component as FloatingDialogComponent).floating === true;
}
