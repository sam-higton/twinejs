// Twee has no place for a couple of things Twine remembers about a story:
// the tags it has in the story library, and whether its passages snap to a
// grid. Those are kept for all stories in one file, library.json, keyed by
// IFID.

import {Story} from '../../../stories';
import {ConflictError, getObject, putObject} from '../client';
import {createSaver, Saver} from '../saver';

export interface StoryExtras {
	snapToGrid: boolean;
	tags: string[];
}

export type Library = Record<string, StoryExtras>;

const key = 'library.json';
let library: Library = {};
let etag: string | undefined;
let exists = false;
let saver: Saver | undefined;

// Changes we've made that haven't been saved yet, by IFID. undefined means
// the entry should be removed.

const changes = new Map<string, StoryExtras | undefined>();

const defaultExtras: StoryExtras = {snapToGrid: true, tags: []};

function parse(body: string): Library {
	const result: Library = {};
	let parsed: unknown;

	try {
		parsed = JSON.parse(body);
	} catch (error) {
		console.warn(`"${key}" in online storage isn't valid JSON, ignoring`);
		return result;
	}

	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return result;
	}

	for (const [ifid, value] of Object.entries(parsed as object)) {
		if (!value || typeof value !== 'object') {
			continue;
		}

		const {snapToGrid, tags} = value as Partial<StoryExtras>;

		result[ifid] = {
			snapToGrid:
				typeof snapToGrid === 'boolean' ? snapToGrid : defaultExtras.snapToGrid,
			tags: Array.isArray(tags)
				? tags.filter(tag => typeof tag === 'string')
				: [...defaultExtras.tags]
		};
	}

	return result;
}

async function fetchLibrary() {
	const object = await getObject(key);

	library = object ? parse(object.body) : {};
	etag = object?.etag;
	exists = !!object;
}

function sameExtras(a: StoryExtras | undefined, b: StoryExtras | undefined) {
	const left = a ?? defaultExtras;
	const right = b ?? defaultExtras;

	return (
		left.snapToGrid === right.snapToGrid &&
		left.tags.length === right.tags.length &&
		left.tags.every((tag, index) => tag === right.tags[index])
	);
}

function applyChanges() {
	for (const [ifid, extras] of Array.from(changes)) {
		if (extras) {
			library[ifid] = extras;
		} else {
			delete library[ifid];
		}
	}
}

async function save() {
	// If someone else has changed the file since we loaded it, load their
	// version, make our changes to it again, and try again. Our changes are to
	// individual stories, so this can't lose anything of theirs unless we've
	// both changed the same story.

	const saving = new Map(changes);

	for (let attempt = 0; ; attempt++) {
		applyChanges();

		try {
			const result = await putObject(
				key,
				JSON.stringify(library, null, '\t') + '\n',
				{
					contentType: 'application/json',
					...(exists && etag ? {ifMatch: etag} : {}),
					...(!exists ? {ifNoneMatch: '*' as const} : {})
				}
			);

			etag = result.etag;
			exists = true;
			break;
		} catch (error) {
			if (!(error instanceof ConflictError) || attempt >= 3) {
				throw error;
			}

			await fetchLibrary();
		}
	}

	// Forget the changes we saved, unless they've changed again since.

	for (const [ifid, extras] of Array.from(saving)) {
		if (changes.get(ifid) === extras) {
			changes.delete(ifid);
		}
	}
}

function change(ifid: string, extras: StoryExtras | undefined) {
	changes.set(ifid, extras);

	if (!saver) {
		saver = createSaver({run: save});
	}

	saver.schedule();
}

/**
 * Loads the library from online storage, and returns it.
 */
export async function loadLibrary(): Promise<Library> {
	await fetchLibrary();
	return library;
}

/**
 * Returns what the library should record about a story.
 */
export function storyExtras(story: Story): StoryExtras {
	return {snapToGrid: story.snapToGrid, tags: [...story.tags]};
}

/**
 * Records a story's extras, saving the library soon if this changes it.
 */
export function setLibraryEntry(ifid: string, extras: StoryExtras) {
	const current = changes.has(ifid) ? changes.get(ifid) : library[ifid];

	if (sameExtras(current, extras)) {
		return;
	}

	// To keep the file small, stories that have nothing special to record
	// aren't listed in it.

	change(ifid, sameExtras(extras, defaultExtras) ? undefined : extras);
}

/**
 * Removes a story's extras, saving the library soon if this changes it.
 */
export function removeLibraryEntry(ifid: string) {
	const current = changes.has(ifid) ? changes.get(ifid) : library[ifid];

	if (current === undefined) {
		return;
	}

	change(ifid, undefined);
}

/**
 * Forgets everything. This is for tests.
 */
export function resetLibrary() {
	library = {};
	etag = undefined;
	exists = false;
	saver?.dispose();
	saver = undefined;
	changes.clear();
}
