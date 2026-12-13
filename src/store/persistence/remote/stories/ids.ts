// Twee files don't record the IDs that the app uses for stories and passages.
// So that links into the app (like the tab that plays a story) keep working
// after everything is loaded again, IDs for things loaded from online storage
// are derived from what *is* recorded.

/**
 * Returns the ID a story has when it's loaded from online storage.
 */
export function remoteStoryId(story: {ifid: string}) {
	return story.ifid.toLowerCase();
}

/**
 * A fast, well-distributed 53-bit string hash (cyrb53), as hexadecimal.
 */
function hash(value: string) {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;

	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);

		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}

	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
	h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
	h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);

	return (4294967296 * (2097151 & h2) + (h1 >>> 0))
		.toString(16)
		.padStart(14, '0');
}

/**
 * Returns the ID a passage has when it's loaded from online storage. Passage
 * names are unique in a story, so this is based on that.
 *
 * @param storyId - ID of the passage's story, as returned by `remoteStoryId()`
 */
export function remotePassageId(storyId: string, passageName: string) {
	return `${storyId}-${hash(passageName)}`;
}
