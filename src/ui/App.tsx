import { useState } from 'react';
import { LOCALES, LOCALE_NAMES, isLocale } from '../i18n';
import { useI18n } from '../i18n/context';
import { createProject, gridCells, isBuiltInElement, type KitElement } from '../model';

/** Temporary milestone 0 screen: checks the model and translations are wired to the UI. */
export function App() {
  const { t, locale, setLocale } = useI18n();
  const [project] = useState(() =>
    createProject({
      name: t('defaults.projectName'),
      firstPatternName: t('defaults.firstPattern'),
    }),
  );
  const pattern = project.patterns[0];

  const elementName = (e: KitElement) =>
    e.name ?? (isBuiltInElement(e.id) ? t(`kit.${e.id}`) : e.id);

  return (
    <main className="app">
      <header className="transport">
        <div className="logo">
          tch<span>a</span>k
        </div>
        <span className="tagline">{t('app.tagline')}</span>
        <div className="spacer" />
        <label className="field">
          {t('settings.language')}
          <select
            value={locale}
            onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {LOCALE_NAMES[l]}
              </option>
            ))}
          </select>
        </label>
      </header>
      <section className="placeholder">
        <h1>{t('app.milestoneTitle')}</h1>
        <p>
          {t('app.summary', {
            name: project.name,
            tempo: project.tempo,
            count: project.kit.length,
          })}
        </p>
        {pattern && (
          <p>
            {t('app.patternSummary', {
              name: pattern.name,
              bars: pattern.bars,
              cells: gridCells(pattern),
            })}
          </p>
        )}
        <ul className="kit">
          {project.kit.map((e) => (
            <li key={e.id}>
              <span>{elementName(e)}</span>
              <code>{e.midiNote}</code>
            </li>
          ))}
        </ul>
        <p className="next">{t('app.next')}</p>
      </section>
    </main>
  );
}
