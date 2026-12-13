/**
 * Is this build of the app one that keeps everything in online storage,
 * instead of in the browser? This is decided when the app is built: see
 * vite.config.mts.
 */
export function isRemoteStorage() {
	return process.env.VITE_STORAGE === 'remote';
}
