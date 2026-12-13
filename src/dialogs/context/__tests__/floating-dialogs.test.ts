import {FloatingDialogComponent, isFloatingDialog} from '../floating-dialogs';

describe('isFloatingDialog', () => {
	it('returns true if the dialog component has a floating property set to true', () => {
		const component: React.FC & FloatingDialogComponent = () => null;

		component.floating = true;
		expect(isFloatingDialog({component})).toBe(true);
	});

	it('returns false if the dialog component has a floating property set to false', () => {
		const component: React.FC & FloatingDialogComponent = () => null;

		component.floating = false;
		expect(isFloatingDialog({component})).toBe(false);
	});

	it('returns false if the dialog component has no floating property', () => {
		const component: React.FC = () => null;

		expect(isFloatingDialog({component})).toBe(false);
	});

	it('returns false if the floating property is truthy but not true', () => {
		const component: React.FC = () => null;

		(component as any).floating = 'yes';
		expect(isFloatingDialog({component})).toBe(false);
	});

	it('works with class components', () => {
		// eslint-disable-next-line @typescript-eslint/no-extraneous-class
		class Floating {
			static floating = true;
		}

		// eslint-disable-next-line @typescript-eslint/no-extraneous-class
		class Docked {}

		expect(isFloatingDialog({component: Floating as any})).toBe(true);
		expect(isFloatingDialog({component: Docked as any})).toBe(false);
	});
});
