// Publishing a story to the site puts a playable copy of it where anyone can
// read it: `published/<address>/index.html` in online storage, which is served
// publicly at `/published/<address>`. The address comes from the story's name.
//
// So that we know later what's been published, and can take it down even if
// the story has been renamed since, we also keep a private record for each
// published story under `publish-records/<the story's IFID>.json`. What that
// says is remembered in this browser too, so that a story's address can be
// shown without a connection.

import {
	ConflictError,
	deleteObject,
	getObject,
	OfflineError,
	publicUrl,
	putObject
} from '../client';
import {offlineStore} from '../offline-store';

export interface SitePublication {
	/**
	 * The last part of the story's public URL.
	 */
	address: string;
	publishedAt?: Date;
	/**
	 * Where anyone can play the story.
	 */
	url: string;
}

/**
 * Thrown when a story can't be published because a different story is already
 * published at the address it would have.
 */
export class AddressInUseError extends Error {
	constructor(public address: string) {
		super(`Another story is already published as "${address}".`);
		this.name = 'AddressInUseError';
	}
}

/**
 * Returns the address a story is published at, given its name: lowercase
 * letters and digits, with hyphens in place of anything else. A story whose
 * name has no letters or digits in it is published under its IFID.
 */
export function publishAddress(story: {ifid: string; name: string}) {
	const fromName = (value: string) =>
		value
			.normalize('NFKC')
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, '-')
			.replace(/^-+|-+$/g, '')
			.substring(0, 100)
			.replace(/-+$/, '');

	return fromName(story.name) || fromName(`story-${story.ifid}`) || 'story';
}

function publishedKey(address: string) {
	return `published/${address}/index.html`;
}

function recordKey(story: {ifid: string}) {
	return `publish-records/${story.ifid
		.toUpperCase()
		.replace(/[^A-Z0-9._-]+/g, '-')}.json`;
}

function publication(address: string, publishedAt?: Date): SitePublication {
	return {
		address,
		publishedAt,

		// The address of the story is its folder. We don't make people type
		// index.html.

		url: publicUrl(`published/${address}`)
	};
}

/**
 * What's remembered in this browser about whether a story is published.
 * Without an address, it isn't.
 */
interface RememberedPublication {
	address?: string;
	publishedAt?: string;
}

function rememberedKey(story: {ifid: string}) {
	return `publication:${story.ifid.toUpperCase()}`;
}

function remember(story: {ifid: string}, value?: SitePublication) {
	const remembered: RememberedPublication = value
		? {address: value.address, publishedAt: value.publishedAt?.toISOString()}
		: {};

	offlineStore().set(rememberedKey(story), remembered);
}

function parseRecord(story: {ifid: string}, body: string) {
	try {
		const {address, publishedAt} = JSON.parse(body);

		if (
			typeof address !== 'string' ||
			address === '' ||
			address.includes('/')
		) {
			return;
		}

		const date = new Date(publishedAt);

		return publication(address, isNaN(date.getTime()) ? undefined : date);
	} catch (error) {
		console.warn(`Publish record for ${story.ifid} isn't valid JSON, ignoring`);
	}
}

/**
 * Resolves to where a story is published, or undefined if it isn't. Without
 * a connection, this goes by what was true when we last knew, and rejects if
 * we never did.
 */
export async function getSitePublication(story: {
	ifid: string;
}): Promise<SitePublication | undefined> {
	let record: {body: string} | undefined;

	try {
		record = await getObject(recordKey(story));
	} catch (error) {
		if (error instanceof OfflineError) {
			const remembered = await offlineStore().get<RememberedPublication>(
				rememberedKey(story)
			);

			if (remembered) {
				return remembered.address
					? publication(
							remembered.address,
							remembered.publishedAt
								? new Date(remembered.publishedAt)
								: undefined
						)
					: undefined;
			}
		}

		throw error;
	}

	const result = record && parseRecord(story, record.body);

	remember(story, result);
	return result;
}

/**
 * Publishes a story to the site, replacing what was published before. If the
 * story has been renamed since then, it moves to its new address.
 *
 * @param html - the story as a playable HTML page
 */
export async function publishToSite(
	story: {ifid: string; name: string},
	html: string
): Promise<SitePublication> {
	const previous = await getSitePublication(story);
	const address = publishAddress(story);

	try {
		await putObject(publishedKey(address), html, {
			contentType: 'text/html; charset=utf-8',

			// If this story isn't what's at the address now, only publish there if
			// nothing is.

			ifNoneMatch: previous?.address === address ? undefined : '*'
		});
	} catch (error) {
		if (error instanceof ConflictError) {
			throw new AddressInUseError(address);
		}

		throw error;
	}

	const publishedAt = new Date();

	await putObject(
		recordKey(story),
		JSON.stringify({address, publishedAt: publishedAt.toISOString()}) + '\n',
		{contentType: 'application/json'}
	);

	if (previous && previous.address !== address) {
		await deleteObject(publishedKey(previous.address));
	}

	const result = publication(address, publishedAt);

	remember(story, result);
	return result;
}

/**
 * Takes down a story that's been published to the site. If it hasn't been,
 * this does nothing.
 */
export async function unpublishFromSite(story: {ifid: string}) {
	const previous = await getSitePublication(story);

	if (previous) {
		await deleteObject(publishedKey(previous.address));
	}

	await deleteObject(recordKey(story));
	remember(story);
}
