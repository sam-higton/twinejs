import {act, renderHook} from '@testing-library/react-hooks';
import {
	deleteResource,
	listResources,
	StoryResource,
	uploadResource
} from '../persistence/remote/resources';
import {useStoryResources} from '../use-story-resources';

jest.mock('../persistence/remote/resources');

function resource(name: string): StoryResource {
	return {name, kind: 'image', url: `mock-url/${name}`};
}

function file(name: string) {
	return {name} as File;
}

// A promise that tests settle by hand.

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});

	return {promise, reject, resolve};
}

describe('useStoryResources', () => {
	const deleteResourceMock = deleteResource as jest.Mock;
	const listResourcesMock = listResources as jest.Mock;
	const uploadResourceMock = uploadResource as jest.Mock;

	beforeEach(() => {
		deleteResourceMock.mockReset().mockResolvedValue(undefined);
		listResourcesMock.mockReset().mockResolvedValue([]);
		uploadResourceMock
			.mockReset()
			.mockImplementation(async (_, {name}: File) => resource(name));
	});

	function renderResourcesHook(ifid = 'mock-ifid') {
		return renderHook(({ifid}) => useStoryResources({ifid}), {
			initialProps: {ifid}
		});
	}

	describe('loading', () => {
		it("has no resources until they've loaded", async () => {
			const list = deferred<StoryResource[]>();

			listResourcesMock.mockReturnValue(list.promise);

			const {result} = renderResourcesHook();

			expect(result.current.resources).toBeUndefined();
			expect(result.current.loadError).toBeUndefined();
			await act(async () => list.resolve([resource('a.png')]));
			expect(result.current.resources).toEqual([resource('a.png')]);
			expect(listResourcesMock.mock.calls).toEqual([[{ifid: 'mock-ifid'}]]);
		});

		it('reports an error if loading fails', async () => {
			const error = new Error('mock-error');

			listResourcesMock.mockRejectedValue(error);

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.loadError).toBe(error));
			expect(result.current.resources).toBeUndefined();
		});

		it('loads again when asked, clearing the error', async () => {
			listResourcesMock.mockRejectedValueOnce(new Error('mock-error'));

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.loadError).not.toBeUndefined());
			listResourcesMock.mockResolvedValue([resource('a.png')]);
			act(() => result.current.reload());
			await waitFor(() =>
				expect(result.current.resources).toEqual([resource('a.png')])
			);
			expect(result.current.loadError).toBeUndefined();
			expect(listResourcesMock).toHaveBeenCalledTimes(2);
		});

		it('loads the resources of a different story when the story changes', async () => {
			listResourcesMock.mockImplementation(async ({ifid}) => [
				resource(`${ifid}.png`)
			]);

			const {rerender, result, waitFor} = renderResourcesHook('first');

			await waitFor(() =>
				expect(result.current.resources).toEqual([resource('first.png')])
			);
			rerender({ifid: 'second'});
			expect(result.current.resources).toBeUndefined();
			await waitFor(() =>
				expect(result.current.resources).toEqual([resource('second.png')])
			);
		});

		it('ignores a list that arrives after the story has changed', async () => {
			const first = deferred<StoryResource[]>();

			listResourcesMock.mockImplementation(({ifid}) =>
				ifid === 'first' ? first.promise : Promise.resolve([resource('b.png')])
			);

			const {rerender, result, waitFor} = renderResourcesHook('first');

			rerender({ifid: 'second'});
			await waitFor(() =>
				expect(result.current.resources).toEqual([resource('b.png')])
			);
			await act(async () => first.resolve([resource('a.png')]));
			expect(result.current.resources).toEqual([resource('b.png')]);
		});
	});

	describe('uploading', () => {
		it('uploads files one after another, and counts those still to go', async () => {
			const uploads = [deferred<StoryResource>(), deferred<StoryResource>()];
			let started = 0;

			uploadResourceMock.mockImplementation(() => uploads[started++].promise);

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources).toEqual([]));

			let done: Promise<void>;

			act(() => {
				done = result.current.upload([file('b.png'), file('a.png')]);
			});
			expect(result.current.uploading).toBe(2);
			expect(uploadResourceMock.mock.calls).toEqual([
				[{ifid: 'mock-ifid'}, file('b.png')]
			]);
			await act(async () => uploads[0].resolve(resource('b.png')));
			expect(result.current.uploading).toBe(1);
			expect(result.current.resources).toEqual([resource('b.png')]);
			expect(uploadResourceMock).toHaveBeenCalledTimes(2);
			await act(async () => {
				uploads[1].resolve(resource('a.png'));
				await done;
			});
			expect(result.current.uploading).toBe(0);
			expect(result.current.resources).toEqual([
				resource('a.png'),
				resource('b.png')
			]);
		});

		it('replaces a resource that has the same name', async () => {
			listResourcesMock.mockResolvedValue([
				{...resource('a.png'), size: 1},
				resource('b.png')
			]);
			uploadResourceMock.mockResolvedValue({...resource('a.png'), size: 2});

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources?.length).toBe(2));
			await act(() => result.current.upload([file('a.png')]));
			expect(result.current.resources).toEqual([
				{...resource('a.png'), size: 2},
				resource('b.png')
			]);
		});

		it('reports files that fail, and carries on with the rest', async () => {
			const error = new Error('mock-error');

			uploadResourceMock.mockImplementation(async (_, {name}: File) => {
				if (name === 'bad.png') {
					throw error;
				}

				return resource(name);
			});

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources).toEqual([]));
			await act(() =>
				result.current.upload([file('bad.png'), file('good.png')])
			);
			expect(result.current.problems).toEqual([{error, name: 'bad.png'}]);
			expect(result.current.resources).toEqual([resource('good.png')]);
			expect(result.current.uploading).toBe(0);
		});

		it('does nothing when given no files', async () => {
			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources).toEqual([]));
			await act(() => result.current.upload([]));
			expect(uploadResourceMock).not.toHaveBeenCalled();
			expect(result.current.uploading).toBe(0);
		});

		it("doesn't add a file to another story's list if the story changes meanwhile", async () => {
			const upload = deferred<StoryResource>();

			uploadResourceMock.mockReturnValue(upload.promise);

			const {rerender, result, waitFor} = renderResourcesHook('first');

			await waitFor(() => expect(result.current.resources).toEqual([]));

			let done: Promise<void>;

			act(() => {
				done = result.current.upload([file('a.png')]);
			});
			rerender({ifid: 'second'});
			await waitFor(() => expect(result.current.resources).toEqual([]));
			await act(async () => {
				upload.resolve(resource('a.png'));
				await done;
			});
			expect(result.current.resources).toEqual([]);
			expect(result.current.uploading).toBe(0);
		});

		it("doesn't cause errors if it finishes after unmounting", async () => {
			const upload = deferred<StoryResource>();
			const errorSpy = jest.spyOn(console, 'error');

			uploadResourceMock.mockReturnValue(upload.promise);

			const {result, unmount, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources).toEqual([]));

			let done: Promise<void>;

			act(() => {
				done = result.current.upload([file('a.png')]);
			});
			unmount();
			upload.resolve(resource('a.png'));
			await done!;
			expect(errorSpy).not.toHaveBeenCalled();
			errorSpy.mockRestore();
		});
	});

	describe('deleting', () => {
		it('deletes a resource and takes it off the list', async () => {
			listResourcesMock.mockResolvedValue([
				resource('a.png'),
				resource('b.png')
			]);

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources?.length).toBe(2));
			await act(() => result.current.remove('a.png'));
			expect(deleteResourceMock.mock.calls).toEqual([
				[{ifid: 'mock-ifid'}, 'a.png']
			]);
			expect(result.current.resources).toEqual([resource('b.png')]);
		});

		it('keeps the resource on the list and reports it if deleting fails', async () => {
			const error = new Error('mock-error');

			listResourcesMock.mockResolvedValue([resource('a.png')]);
			deleteResourceMock.mockRejectedValue(error);

			const {result, waitFor} = renderResourcesHook();

			await waitFor(() => expect(result.current.resources?.length).toBe(1));
			await act(() => result.current.remove('a.png'));
			expect(result.current.resources).toEqual([resource('a.png')]);
			expect(result.current.problems).toEqual([{error, name: 'a.png'}]);
		});
	});

	it('forgets problems when asked', async () => {
		uploadResourceMock.mockRejectedValue(new Error('mock-error'));

		const {result, waitFor} = renderResourcesHook();

		await waitFor(() => expect(result.current.resources).toEqual([]));
		await act(() => result.current.upload([file('a.png')]));
		expect(result.current.problems.length).toBe(1);
		act(() => result.current.dismissProblems());
		expect(result.current.problems).toEqual([]);
	});
});
