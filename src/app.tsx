import * as React from 'react';
import {GlobalErrorBoundary} from './components/error';
import {RemoteStorageGuard} from './components/remote-storage';
import {LoadingCurtain} from './components/loading-curtain/loading-curtain';
import {LocaleSwitcher} from './store/locale-switcher';
import {PrefsContextProvider} from './store/prefs';
import {Routes} from './routes';
import {StoriesContextProvider} from './store/stories';
import {StoryFormatsContextProvider} from './store/story-formats';
import {StateLoader} from './store/state-loader';
import {TweeSync} from './store/twee-sync';
import {ThemeSetter} from './store/theme-setter';
import './styles/typography.css';

export const App: React.FC = () => (
	<GlobalErrorBoundary>
		<PrefsContextProvider>
			<LocaleSwitcher />
			<ThemeSetter />
			<StoryFormatsContextProvider>
				<StoriesContextProvider>
					<StateLoader>
						<TweeSync />
						<RemoteStorageGuard />
						<React.Suspense fallback={<LoadingCurtain />}>
							<Routes />
						</React.Suspense>
					</StateLoader>
				</StoriesContextProvider>
			</StoryFormatsContextProvider>
		</PrefsContextProvider>
	</GlobalErrorBoundary>
);
