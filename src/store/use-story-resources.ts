import * as React from 'react';
import {
	deleteResource,
	listResources,
	StoryResource,
	uploadResource
} from './persistence/remote/resources';

export interface StoryResourceProblem {
	error: Error;
	/**
	 * Name of the file or resource that something went wrong with.
	 */
	name: string;
}

export interface UseStoryResourcesProps {
	/**
	 * Forgets about problems that have been reported.
	 */
	dismissProblems: () => void;
	/**
	 * Set if the list of resources couldn't be loaded.
	 */
	loadError?: Error;
	/**
	 * Uploads or deletions that failed, oldest first.
	 */
	problems: StoryResourceProblem[];
	/**
	 * Loads the list of resources again.
	 */
	reload: () => void;
	/**
	 * Deletes a resource.
	 */
	remove: (name: string) => Promise<void>;
	/**
	 * The story's resources in order of name. Undefined until they've loaded.
	 */
	resources?: StoryResource[];
	/**
	 * Uploads files as resources, one after another. A file with the same name
	 * as an existing resource replaces it.
	 */
	upload: (files: File[]) => Promise<void>;
	/**
	 * How many files are waiting to be, or are being, uploaded.
	 */
	uploading: number;
}

function sortResources(resources: StoryResource[]) {
	return [...resources].sort((a, b) =>
		a.name.localeCompare(b.name, undefined, {
			numeric: true,
			sensitivity: 'base'
		})
	);
}

/**
 * Manages the resources of a story that's kept in online storage: the images,
 * scripts and other files that it uses.
 */
export function useStoryResources(story: {
	ifid: string;
}): UseStoryResourcesProps {
	const {ifid} = story;
	const [resources, setResources] = React.useState<StoryResource[]>();
	const [loadError, setLoadError] = React.useState<Error>();
	const [problems, setProblems] = React.useState<StoryResourceProblem[]>([]);
	const [uploading, setUploading] = React.useState(0);
	const [loads, setLoads] = React.useState(0);

	// Results that arrive after we've been unmounted, or after the story has
	// changed, are for something that's no longer on screen.

	const current = React.useRef({ifid, mounted: true});

	current.current.ifid = ifid;

	React.useEffect(() => {
		const value = current.current;

		value.mounted = true;
		return () => {
			value.mounted = false;
		};
	}, []);

	const isCurrent = React.useCallback(
		(forIfid: string) =>
			current.current.mounted && current.current.ifid === forIfid,
		[]
	);

	React.useEffect(() => {
		let cancelled = false;

		setResources(undefined);
		setLoadError(undefined);
		listResources({ifid}).then(
			value => {
				if (!cancelled) {
					setResources(value);
				}
			},
			error => {
				if (!cancelled) {
					setLoadError(error);
				}
			}
		);

		return () => {
			cancelled = true;
		};
	}, [ifid, loads]);

	const upload = React.useCallback(
		async (files: File[]) => {
			if (files.length === 0) {
				return;
			}

			setUploading(value => value + files.length);

			for (const file of files) {
				try {
					const resource = await uploadResource({ifid}, file);

					if (isCurrent(ifid)) {
						setResources(
							value =>
								value &&
								sortResources([
									...value.filter(({name}) => name !== resource.name),
									resource
								])
						);
					}
				} catch (error) {
					if (isCurrent(ifid)) {
						setProblems(value => [
							...value,
							{error: error as Error, name: file.name}
						]);
					}
				} finally {
					if (current.current.mounted) {
						setUploading(value => value - 1);
					}
				}
			}
		},
		[ifid, isCurrent]
	);

	const remove = React.useCallback(
		async (name: string) => {
			try {
				await deleteResource({ifid}, name);

				if (isCurrent(ifid)) {
					setResources(
						value => value && value.filter(resource => resource.name !== name)
					);
				}
			} catch (error) {
				if (isCurrent(ifid)) {
					setProblems(value => [...value, {error: error as Error, name}]);
				}
			}
		},
		[ifid, isCurrent]
	);

	const dismissProblems = React.useCallback(() => setProblems([]), []);
	const reload = React.useCallback(() => setLoads(value => value + 1), []);

	return {
		dismissProblems,
		loadError,
		problems,
		reload,
		remove,
		resources,
		upload,
		uploading
	};
}
