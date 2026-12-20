import {act, renderHook} from '@testing-library/react-hooks';
import {isRemoteStorage} from '../../util/storage-mode';
import {
	getSitePublication,
	publishToSite,
	SitePublication,
	unpublishFromSite
} from '../persistence/remote/site-publishing';
import {useSitePublishing} from '../use-site-publishing';

jest.mock('../../util/storage-mode');
jest.mock('../persistence/remote/site-publishing');

function publication(address: string): SitePublication {
	return {address, url: `mock-url/${address}`};
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return {promise, reject, resolve};
}

interface HookProps {
	story?: {ifid: string; name: string};
}

describe('useSitePublishing', () => {
	const getSitePublicationMock = getSitePublication as jest.Mock;
	const isRemoteStorageMock = isRemoteStorage as jest.Mock;
	const publishToSiteMock = publishToSite as jest.Mock;
	const unpublishFromSiteMock = unpublishFromSite as jest.Mock;
	const story = {ifid: 'mock-ifid', name: 'Mock Story'};

	beforeEach(() => {
		jest.spyOn(console, 'warn').mockReturnValue();
		isRemoteStorageMock.mockReset().mockReturnValue(true);
		getSitePublicationMock.mockReset().mockResolvedValue(undefined);
		publishToSiteMock.mockReset().mockResolvedValue(publication('mock-story'));
		unpublishFromSiteMock.mockReset().mockResolvedValue(undefined);
	});

	function renderPublishingHook(initialProps: HookProps = {story}) {
		return renderHook(({story}: HookProps) => useSitePublishing(story), {
			initialProps
		});
	}

	describe('when the app keeps stories in the browser', () => {
		beforeEach(() => isRemoteStorageMock.mockReturnValue(false));

		it("isn't available, and doesn't ask storage anything", () => {
			const {result} = renderPublishingHook();

			expect(result.current.available).toBe(false);
			expect(result.current.publication).toBeUndefined();
			expect(getSitePublicationMock).not.toHaveBeenCalled();
		});

		it('refuses to publish or unpublish', async () => {
			const {result} = renderPublishingHook();

			await expect(result.current.publish('mock-html')).rejects.toThrow();
			await expect(result.current.unpublish()).rejects.toThrow();
			expect(publishToSiteMock).not.toHaveBeenCalled();
			expect(unpublishFromSiteMock).not.toHaveBeenCalled();
		});
	});

	describe('when the app keeps stories online', () => {
		it('is available', () =>
			expect(renderPublishingHook().result.current.available).toBe(true));

		it('finds out whether the story is published', async () => {
			getSitePublicationMock.mockResolvedValue(publication('mock-story'));

			const {result, waitFor} = renderPublishingHook();

			expect(result.current.publication).toBeUndefined();
			expect(result.current.checked).toBe(false);
			await waitFor(() =>
				expect(result.current.publication).toEqual(publication('mock-story'))
			);
			expect(result.current.checked).toBe(true);
			expect(getSitePublicationMock.mock.calls).toEqual([
				[{ifid: 'mock-ifid'}]
			]);
		});

		it("doesn't ask again when the story is renamed", async () => {
			const {rerender, waitFor} = renderPublishingHook();

			await waitFor(() =>
				expect(getSitePublicationMock).toHaveBeenCalledTimes(1)
			);
			rerender({story: {...story, name: 'Renamed'}});
			expect(getSitePublicationMock).toHaveBeenCalledTimes(1);
		});

		it('asks about a different story when the story changes, ignoring late answers about the old one', async () => {
			const first = deferred<SitePublication | undefined>();

			getSitePublicationMock.mockImplementation(({ifid}) =>
				ifid === 'mock-ifid' ? first.promise : Promise.resolve(undefined)
			);

			const {rerender, result, waitFor} = renderPublishingHook();

			rerender({story: {ifid: 'other', name: 'Other'}});
			await waitFor(() =>
				expect(getSitePublicationMock).toHaveBeenCalledTimes(2)
			);
			await act(async () => first.resolve(publication('mock-story')));
			expect(result.current.publication).toBeUndefined();
		});

		it("treats the story as unpublished if it can't find out", async () => {
			getSitePublicationMock.mockRejectedValue(new Error('mock-error'));

			const {result, waitFor} = renderPublishingHook();

			await waitFor(() => expect(console.warn).toHaveBeenCalled());
			expect(result.current.publication).toBeUndefined();

			// It doesn't claim to know that the story isn't published.

			expect(result.current.checked).toBe(false);
		});

		it('knows a story is unpublished once it has checked and found nothing', async () => {
			getSitePublicationMock.mockResolvedValue(undefined);

			const {result, waitFor} = renderPublishingHook();

			await waitFor(() => expect(result.current.checked).toBe(true));
			expect(result.current.publication).toBeUndefined();
		});

		it("doesn't ask storage anything without a story", () => {
			const {result} = renderPublishingHook({story: undefined});

			expect(getSitePublicationMock).not.toHaveBeenCalled();
			expect(result.current.publication).toBeUndefined();
		});

		it('publishes the story with its current name, and is busy meanwhile', async () => {
			const publishing = deferred<SitePublication>();

			publishToSiteMock.mockReturnValue(publishing.promise);

			const {rerender, result} = renderPublishingHook();

			rerender({story: {...story, name: 'Renamed'}});

			let done: Promise<SitePublication>;

			act(() => {
				done = result.current.publish('mock-html');
			});
			expect(result.current.busy).toBe(true);
			expect(publishToSiteMock.mock.calls).toEqual([
				[{ifid: 'mock-ifid', name: 'Renamed'}, 'mock-html']
			]);

			let published: SitePublication;

			await act(async () => {
				publishing.resolve(publication('renamed'));
				published = await done;
			});
			expect(published!).toEqual(publication('renamed'));
			expect(result.current.busy).toBe(false);
			expect(result.current.publication).toEqual(publication('renamed'));
		});

		it('rejects, and keeps what it knew, if publishing fails', async () => {
			const error = new Error('mock-error');

			getSitePublicationMock.mockResolvedValue(publication('mock-story'));
			publishToSiteMock.mockRejectedValue(error);

			const {result, waitFor} = renderPublishingHook();

			await waitFor(() =>
				expect(result.current.publication).not.toBeUndefined()
			);
			await act(async () => {
				await expect(result.current.publish('mock-html')).rejects.toBe(error);
			});
			expect(result.current.busy).toBe(false);
			expect(result.current.publication).toEqual(publication('mock-story'));
		});

		it('unpublishes the story', async () => {
			getSitePublicationMock.mockResolvedValue(publication('mock-story'));

			const {result, waitFor} = renderPublishingHook();

			await waitFor(() =>
				expect(result.current.publication).not.toBeUndefined()
			);
			await act(() => result.current.unpublish());
			expect(unpublishFromSiteMock.mock.calls).toEqual([[{ifid: 'mock-ifid'}]]);
			expect(result.current.publication).toBeUndefined();
			expect(result.current.busy).toBe(false);
		});

		it('rejects, and still considers the story published, if unpublishing fails', async () => {
			const error = new Error('mock-error');

			getSitePublicationMock.mockResolvedValue(publication('mock-story'));
			unpublishFromSiteMock.mockRejectedValue(error);

			const {result, waitFor} = renderPublishingHook();

			await waitFor(() =>
				expect(result.current.publication).not.toBeUndefined()
			);
			await act(async () => {
				await expect(result.current.unpublish()).rejects.toBe(error);
			});
			expect(result.current.publication).toEqual(publication('mock-story'));
			expect(result.current.busy).toBe(false);
		});

		it('refuses to publish without a story', async () => {
			const {result} = renderPublishingHook({story: undefined});

			await expect(result.current.publish('mock-html')).rejects.toThrow();
			await expect(result.current.unpublish()).rejects.toThrow();
			expect(publishToSiteMock).not.toHaveBeenCalled();
		});

		it("doesn't cause errors if publishing finishes after unmounting", async () => {
			const publishing = deferred<SitePublication>();
			const errorSpy = jest.spyOn(console, 'error');

			publishToSiteMock.mockReturnValue(publishing.promise);

			const {result, unmount} = renderPublishingHook();
			let done: Promise<SitePublication>;

			act(() => {
				done = result.current.publish('mock-html');
			});
			unmount();
			publishing.resolve(publication('mock-story'));
			await done!;
			expect(errorSpy).not.toHaveBeenCalled();
			errorSpy.mockRestore();
		});
	});
});
