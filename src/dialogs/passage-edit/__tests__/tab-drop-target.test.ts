import {
	findTabDropTarget,
	tabAttribute,
	tabStripAttribute
} from '../tab-drop-target';

describe('findTabDropTarget', () => {
	// jsdom doesn't implement elementsFromPoint() or do layout, so we need to
	// say what's at a point, and where tabs are, ourselves.

	let elementsFromPoint: jest.Mock;

	/**
	 * Creates a window containing a strip of tabs and some contents. Every tab
	 * is 100 pixels wide, and the first starts at `left`.
	 */
	function createWindow(
		groupId: number | string,
		passageIds: string[],
		left = 0
	) {
		const windowEl = document.createElement('div');
		const strip = document.createElement('div');
		const contents = document.createElement('div');

		windowEl.className = 'window-card';
		strip.setAttribute(tabStripAttribute, `${groupId}`);

		const tabs = passageIds.map((passageId, index) => {
			const tab = document.createElement('div');
			const label = document.createElement('span');

			tab.setAttribute(tabAttribute, passageId);
			tab.getBoundingClientRect = () =>
				({left: left + index * 100, width: 100}) as DOMRect;
			tab.appendChild(label);
			strip.appendChild(tab);
			return {label, tab};
		});

		windowEl.appendChild(strip);
		windowEl.appendChild(contents);
		document.body.appendChild(windowEl);
		return {contents, strip, tabs, windowEl};
	}

	beforeEach(() => {
		elementsFromPoint = jest.fn(() => []);
		(document as any).elementsFromPoint = elementsFromPoint;
	});

	afterEach(() => {
		delete (document as any).elementsFromPoint;
		document.body.innerHTML = '';
	});

	it('asks what is at the point', () => {
		findTabDropTarget(12, 34, 'mock-passage-id');
		expect(elementsFromPoint.mock.calls).toEqual([[12, 34]]);
	});

	it('returns undefined if nothing is at the point', () => {
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toBeUndefined();
	});

	it("returns undefined if what's at the point isn't a strip of tabs", () => {
		const {contents, windowEl} = createWindow(1, ['a']);

		elementsFromPoint.mockReturnValue([contents, windowEl, document.body]);
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toBeUndefined();
	});

	it('returns undefined if a strip of tabs is at the point, but something else is in front of it', () => {
		const behind = createWindow(1, ['a']);
		const front = createWindow(2, ['b']);

		elementsFromPoint.mockReturnValue([
			front.contents,
			front.windowEl,
			behind.strip,
			behind.windowEl
		]);
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toBeUndefined();
	});

	it('returns the group of the strip at the point', () => {
		const {strip} = createWindow(7, []);

		elementsFromPoint.mockReturnValue([strip]);
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toEqual({
			groupId: 7,
			index: 0
		});
	});

	it('finds the strip when the point is over something inside it', () => {
		const {strip, tabs, windowEl} = createWindow(3, ['a', 'b']);

		elementsFromPoint.mockReturnValue([
			tabs[0].label,
			tabs[0].tab,
			strip,
			windowEl
		]);
		expect(findTabDropTarget(10, 0, 'mock-passage-id')).toEqual({
			groupId: 3,
			index: 0
		});
	});

	it.each([
		[0, 0],
		[49, 0],
		[51, 1],
		[149, 1],
		[151, 2],
		[249, 2],
		[251, 3],
		[1000, 3]
	])(
		'puts a tab dropped at x = %d after the tabs whose middle is to the left of that (position %d)',
		(clientX, index) => {
			const {strip} = createWindow(1, ['a', 'b', 'c']);

			elementsFromPoint.mockReturnValue([strip]);
			expect(findTabDropTarget(clientX, 0, 'mock-passage-id')).toEqual({
				index,
				groupId: 1
			});
		}
	);

	it('takes into account where the tabs are', () => {
		const {strip} = createWindow(1, ['a', 'b'], 500);

		elementsFromPoint.mockReturnValue([strip]);
		expect(findTabDropTarget(400, 0, 'mock-passage-id')?.index).toBe(0);
		expect(findTabDropTarget(560, 0, 'mock-passage-id')?.index).toBe(1);
		expect(findTabDropTarget(660, 0, 'mock-passage-id')?.index).toBe(2);
	});

	it("doesn't count the tab of the passage being dragged", () => {
		const {strip} = createWindow(1, ['a', 'b', 'c']);

		elementsFromPoint.mockReturnValue([strip]);

		// Without the first tab, a point to the right of all three is only after
		// two tabs.

		expect(findTabDropTarget(1000, 0, 'a')).toEqual({groupId: 1, index: 2});

		// A point over the tab itself is where it already is.

		expect(findTabDropTarget(160, 0, 'b')).toEqual({groupId: 1, index: 1});
		expect(findTabDropTarget(140, 0, 'b')).toEqual({groupId: 1, index: 1});
		expect(findTabDropTarget(260, 0, 'b')).toEqual({groupId: 1, index: 2});
	});

	describe('when a group is ignored', () => {
		it("looks through that group's window to a strip of tabs behind it", () => {
			const behind = createWindow(1, ['a', 'b']);
			const dragged = createWindow(2, ['c']);

			elementsFromPoint.mockReturnValue([
				dragged.tabs[0].label,
				dragged.tabs[0].tab,
				dragged.strip,
				dragged.contents,
				dragged.windowEl,
				behind.strip,
				behind.windowEl
			]);
			expect(findTabDropTarget(160, 0, 'c', 2)).toEqual({
				groupId: 1,
				index: 2
			});
		});

		it("returns undefined if what's behind that group's window isn't a strip of tabs", () => {
			const behind = createWindow(1, ['a', 'b']);
			const dragged = createWindow(2, ['c']);

			elementsFromPoint.mockReturnValue([
				dragged.strip,
				dragged.windowEl,
				behind.contents,
				behind.strip
			]);
			expect(findTabDropTarget(0, 0, 'c', 2)).toBeUndefined();
		});

		it("returns undefined if only that group's window is at the point", () => {
			const dragged = createWindow(2, ['c']);

			elementsFromPoint.mockReturnValue([dragged.strip, dragged.windowEl]);
			expect(findTabDropTarget(0, 0, 'c', 2)).toBeUndefined();
		});

		it("doesn't look through the windows of other groups", () => {
			const behind = createWindow(1, ['a']);
			const front = createWindow(3, ['b']);

			elementsFromPoint.mockReturnValue([
				front.contents,
				front.windowEl,
				behind.strip
			]);
			expect(findTabDropTarget(0, 0, 'c', 2)).toBeUndefined();
		});

		it("doesn't look through things that aren't in a window", () => {
			const behind = createWindow(1, ['a']);
			const other = document.createElement('div');

			document.body.appendChild(other);
			elementsFromPoint.mockReturnValue([other, behind.strip]);
			expect(findTabDropTarget(0, 0, 'c', 2)).toBeUndefined();
		});
	});

	it("doesn't look through any window if no group is ignored", () => {
		const behind = createWindow(1, ['a']);
		const dragged = createWindow(2, ['c']);

		elementsFromPoint.mockReturnValue([
			dragged.strip,
			dragged.windowEl,
			behind.strip
		]);
		expect(findTabDropTarget(0, 0, 'c')).toEqual({groupId: 2, index: 0});
	});

	it("returns undefined if the strip's group ID isn't a number", () => {
		const {strip} = createWindow('bad', ['a']);

		elementsFromPoint.mockReturnValue([strip]);
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toBeUndefined();
	});

	it("returns undefined if the browser can't say what's at a point", () => {
		const {strip} = createWindow(1, ['a']);

		elementsFromPoint.mockReturnValue([strip]);
		delete (document as any).elementsFromPoint;
		expect(findTabDropTarget(0, 0, 'mock-passage-id')).toBeUndefined();
	});
});
