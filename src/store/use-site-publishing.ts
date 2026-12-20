import * as React from 'react';
import {isRemoteStorage} from '../util/storage-mode';
import {
	getSitePublication,
	publishToSite,
	SitePublication,
	unpublishFromSite
} from './persistence/remote/site-publishing';

export interface UseSitePublishingProps {
	/**
	 * Can stories be published to the site at all? Only a copy of the app
	 * that's hosted online, with online storage, can.
	 */
	available: boolean;
	/**
	 * Is the story being published or taken down right now?
	 */
	busy: boolean;
	/**
	 * Have we found out whether the story is published? If not, either we're
	 * still checking or online storage couldn't be reached.
	 */
	checked: boolean;
	/**
	 * Where the story is published right now. Undefined if it isn't, or if we
	 * don't know yet.
	 */
	publication?: SitePublication;
	/**
	 * Publishes the story, replacing what's published already.
	 *
	 * @param html - the story as a playable HTML page
	 */
	publish: (html: string) => Promise<SitePublication>;
	/**
	 * Takes the published story down.
	 */
	unpublish: () => Promise<void>;
}

/**
 * Publishes a story to the site the app is hosted on, where anyone can play
 * it, and keeps track of whether it's published.
 */
export function useSitePublishing(story?: {
	ifid: string;
	name: string;
}): UseSitePublishingProps {
	const available = isRemoteStorage();
	const ifid = story?.ifid;
	const name = story?.name;
	const [publication, setPublication] = React.useState<SitePublication>();
	const [checked, setChecked] = React.useState(false);
	const [busy, setBusy] = React.useState(false);
	const current = React.useRef({ifid, mounted: true});

	current.current.ifid = ifid;

	React.useEffect(() => {
		const value = current.current;

		value.mounted = true;
		return () => {
			value.mounted = false;
		};
	}, []);

	React.useEffect(() => {
		let cancelled = false;

		setPublication(undefined);
		setChecked(false);

		if (!available || ifid === undefined) {
			return;
		}

		getSitePublication({ifid}).then(
			value => {
				if (!cancelled) {
					setPublication(value);
					setChecked(true);
				}
			},
			error =>
				console.warn(`Couldn't find out if a story is published: ${error}`)
		);

		return () => {
			cancelled = true;
		};
	}, [available, ifid]);

	// Runs a task, then records its result if it's still relevant.

	const run = React.useCallback(
		async <T>(
			forIfid: string,
			task: () => Promise<T>,
			result: (value: T) => SitePublication | undefined
		) => {
			const isCurrent = () =>
				current.current.mounted && current.current.ifid === forIfid;

			setBusy(true);

			try {
				const value = await task();

				if (isCurrent()) {
					setPublication(result(value));
					setChecked(true);
				}

				return value;
			} finally {
				if (current.current.mounted) {
					setBusy(false);
				}
			}
		},
		[]
	);

	const publish = React.useCallback(
		async (html: string) => {
			if (!available || ifid === undefined || name === undefined) {
				throw new Error("This story can't be published to the site.");
			}

			return await run(
				ifid,
				() => publishToSite({ifid, name}, html),
				value => value
			);
		},
		[available, ifid, name, run]
	);

	const unpublish = React.useCallback(async () => {
		if (!available || ifid === undefined) {
			throw new Error("This story can't be published to the site.");
		}

		await run(
			ifid,
			() => unpublishFromSite({ifid}),
			() => undefined
		);
	}, [available, ifid, run]);

	return {available, busy, checked, publication, publish, unpublish};
}
