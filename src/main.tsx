import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { RustEngine } from './engine/rustEngine';
import type { Engine } from './engine/types';
import { WebAudioEngine } from './engine/webAudioEngine';
import { translate } from './i18n';
import { I18nProvider } from './i18n/I18nProvider';
import { loadLocale } from './i18n/storage';
import { basicRockGroove, createProject } from './model';
import { createAppStore } from './store/appStore';
import { StoreContext } from './store/context';
import { App } from './ui/App';
import './ui/styles.css';

const locale = loadLocale();

// Each launch starts from a basic rock beat, ready to play (File > New gives an empty project).
const project = createProject({
  name: translate(locale, 'defaults.projectName'),
  firstPatternName: translate(locale, 'defaults.firstPattern'),
});
project.patterns = project.patterns.map(basicRockGroove);

const store = createAppStore(project);

/**
 * The native engine (sample-accurate, pads played without a round trip) in the desktop app;
 * Web Audio in a browser, or if no audio output can be opened natively.
 */
async function startEngine(): Promise<Engine> {
  if (isTauri()) {
    try {
      return await RustEngine.start();
    } catch (e) {
      console.error('Native audio engine unavailable, using Web Audio', e);
    }
  }
  return new WebAudioEngine();
}

const engine = await startEngine();

const root = document.getElementById('root');
if (!root) throw new Error('#root element not found');

createRoot(root).render(
  <StrictMode>
    <I18nProvider initialLocale={locale}>
      <StoreContext.Provider value={store}>
        <App engine={engine} />
      </StoreContext.Provider>
    </I18nProvider>
  </StrictMode>,
);
