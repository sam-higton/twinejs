// Resources are files, like images and scripts, that a story uses but that
// aren't part of it. Each story has its own set, kept in online storage under
// `resources/<the story's IFID>/`. They're public as soon as they're uploaded,
// so that a story can use them wherever it's played.

import {
	deleteObject,
	listObjects,
	publicUrl,
	putObject,
	RemoteStorageError
} from '../client';

export type StoryResourceKind =
	'audio' | 'image' | 'other' | 'script' | 'style';

export interface StoryResource {
	kind: StoryResourceKind;
	lastModified?: Date;
	/**
	 * The resource's file name. This is unique among a story's resources.
	 */
	name: string;
	size?: number;
	/**
	 * Where anyone can load the resource from.
	 */
	url: string;
}

/**
 * The largest file that can be uploaded as a resource, in bytes.
 */
export const maxResourceSize = 25 * 1024 * 1024;

/**
 * Thrown when a file is too large to be a resource.
 */
export class ResourceTooLargeError extends Error {
	constructor(
		public fileName: string,
		public size: number
	) {
		super(`"${fileName}" is too large to upload.`);
		this.name = 'ResourceTooLargeError';
	}
}

// What we tell storage a file is, by its extension. Browsers refuse to run a
// script or apply a stylesheet that claims to be something else, and what a
// browser says a file is when it's uploaded varies, so we decide ourselves
// where we can.

const contentTypes: Record<string, [string, StoryResourceKind]> = {
	aac: ['audio/aac', 'audio'],
	avif: ['image/avif', 'image'],
	css: ['text/css; charset=utf-8', 'style'],
	flac: ['audio/flac', 'audio'],
	gif: ['image/gif', 'image'],
	ico: ['image/x-icon', 'image'],
	jpeg: ['image/jpeg', 'image'],
	jpg: ['image/jpeg', 'image'],
	js: ['text/javascript; charset=utf-8', 'script'],
	m4a: ['audio/mp4', 'audio'],
	mjs: ['text/javascript; charset=utf-8', 'script'],
	mp3: ['audio/mpeg', 'audio'],
	oga: ['audio/ogg', 'audio'],
	ogg: ['audio/ogg', 'audio'],
	png: ['image/png', 'image'],
	svg: ['image/svg+xml', 'image'],
	wav: ['audio/wav', 'audio'],
	webp: ['image/webp', 'image']
};

function extension(name: string) {
	const dot = name.lastIndexOf('.');

	return dot === -1 ? '' : name.substring(dot + 1).toLowerCase();
}

/**
 * What kind of thing a resource is, going by its name.
 */
export function resourceKind(name: string): StoryResourceKind {
	return contentTypes[extension(name)]?.[1] ?? 'other';
}

/**
 * The content type a resource should be stored with.
 *
 * @param reportedType - what the browser says the file is, used if we don't
 * recognize its name
 */
export function resourceContentType(name: string, reportedType?: string) {
	return (
		contentTypes[extension(name)]?.[0] ||
		reportedType ||
		'application/octet-stream'
	);
}

/**
 * Returns the name a file has as a resource. It only contains characters that
 * mean nothing special in a URL, so the address of a resource can be pasted
 * anywhere--into a passage, a stylesheet, or a script--as it is.
 */
export function resourceName(fileName: string) {
	const result = fileName
		.trim()
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/-{2,}/g, '-')
		.replace(/^[-.]+/, '')
		.replace(/-+$/, '')
		.replace(/-+\./g, '.')
		.substring(0, 100);

	return result === '' || /^\.*$/.test(result) ? 'file' : result;
}

/**
 * The key prefix that a story's resources are stored under.
 */
export function resourcePrefix(story: {ifid: string}) {
	// The same sanitizing as resource names, so that the prefix is always one
	// plain folder. An IFID normally only contains letters, digits and hyphens
	// to begin with.

	return `resources/${resourceName(story.ifid.toUpperCase())}/`;
}

function resourceFromKey(
	prefix: string,
	key: string,
	info: {lastModified?: Date; size?: number} = {}
): StoryResource {
	const name = key.substring(prefix.length);

	return {
		name,
		kind: resourceKind(name),
		lastModified: info.lastModified,
		size: info.size,
		url: publicUrl(key)
	};
}

/**
 * Lists a story's resources, in order of name.
 */
export async function listResources(story: {
	ifid: string;
}): Promise<StoryResource[]> {
	const prefix = resourcePrefix(story);

	return (await listObjects(prefix))
		.filter(
			({key}) =>
				key.startsWith(prefix) &&
				key.length > prefix.length &&
				!key.substring(prefix.length).includes('/')
		)
		.map(info => resourceFromKey(prefix, info.key, info))
		.sort((a, b) =>
			a.name.localeCompare(b.name, undefined, {
				numeric: true,
				sensitivity: 'base'
			})
		);
}

/**
 * Uploads a file as one of a story's resources, replacing any that has the
 * same name. Resolves to the resource as it now is.
 */
export async function uploadResource(
	story: {ifid: string},
	file: File
): Promise<StoryResource> {
	if (file.size > maxResourceSize) {
		throw new ResourceTooLargeError(file.name, file.size);
	}

	const prefix = resourcePrefix(story);
	const name = resourceName(file.name);
	let bytes: Uint8Array;

	try {
		bytes = new Uint8Array(await file.arrayBuffer());
	} catch (error) {
		throw new RemoteStorageError(
			`Couldn't read "${file.name}" (${(error as Error).message}).`
		);
	}

	await putObject(prefix + name, bytes, {
		contentType: resourceContentType(name, file.type)
	});
	return resourceFromKey(prefix, prefix + name, {
		lastModified: new Date(),
		size: bytes.length
	});
}

/**
 * Deletes one of a story's resources.
 */
export async function deleteResource(story: {ifid: string}, name: string) {
	if (name === '' || name.includes('/')) {
		throw new Error(`"${name}" isn't the name of a resource.`);
	}

	await deleteObject(resourcePrefix(story) + name);
}
