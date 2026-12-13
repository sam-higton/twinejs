import react from '@vitejs/plugin-react';
import browserslistToEsbuild from 'browserslist-to-esbuild';
import {defineConfig, type Plugin} from 'vite';
import checker from 'vite-plugin-checker';
import {nodePolyfills} from 'vite-plugin-node-polyfills';
import {VitePWA} from 'vite-plugin-pwa';
import packageJson from './package.json' with {type: 'json'};

// Make app name and version available to code.
// https://stackoverflow.com/a/74860417/7569568

const appDefines: Record<string, string> = {
	'process.env.VITE_APP_NAME': JSON.stringify(packageJson.name),
	'process.env.VITE_APP_VERSION': JSON.stringify(packageJson.version)
};

/**
 * Replaces the defines above in source code when running the dev server, the
 * same way a build does.
 *
 * Without this, they're undefined there. A build replaces them in code, but
 * the dev server instead sets them on the global `process.env` at runtime--and
 * our code never sees that object, because the Node polyfills plugin gives
 * every module its own `process`. An app without a version number won't load
 * story format editor extensions, like syntax highlighting.
 */
function defineInDevServer(defines: Record<string, string>): Plugin {
	const keys = Object.keys(defines);

	return {
		name: 'twine:define-in-dev-server',
		apply: 'serve',
		enforce: 'pre',
		transform(code, id) {
			if (
				id.includes('/node_modules/') ||
				!keys.some(key => code.includes(key))
			) {
				return;
			}

			return {
				code: keys.reduce(
					(result, key) => result.split(key).join(defines[key]),
					code
				),
				map: null
			};
		}
	};
}

export default defineConfig({
	base: './',
	build: {
		outDir: 'dist/web',
		target: browserslistToEsbuild(['>0.2%', 'not dead', 'not op_mini all'])
	},
	define: appDefines,
	plugins: [
		defineInDevServer(appDefines),
		checker({
			eslint: {lintCommand: 'eslint src'},
			overlay: {
				initialIsOpen: false
			},
			typescript: true
		}),
		nodePolyfills(
			// We only need a `global` injected, for CodeMirror.
			{include: [], globals: {global: true}}
		),
		react(),
		VitePWA({
			manifest: {
				icons: [
					{
						src: './icons/pwa.png',
						sizes: '1024x1024',
						type: 'image/png'
					},
					{
						src: './icons/pwa-maskable.png',
						purpose: 'maskable',
						sizes: '1024x1024',
						type: 'image/png'
					}
				]
			},
			registerType: 'autoUpdate',
			includeAssets: ['locales/**', 'pwa/**', 'story-formats/**'],
			workbox: {
				globPatterns: ['**/*.{js,css,html,svg,woff,woff2}']
			}
		})
	],
	server: {
		open: true
	}
});
