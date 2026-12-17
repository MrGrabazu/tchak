# Tchak

*write your drum parts.*

A desktop app to write drum parts, listen to them and export them as MIDI.
Made by a drummer, for drummers: kit pieces, accents, ghost notes, fills.

Available in English, French, Spanish, Italian and German.

> 🚧 Work in progress — milestone 0 (foundation).

## Development

Requirements: **Node ≥ 22.12** (see `.nvmrc`), stable **Rust**, and the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (WebView2 on Windows).

```sh
npm install
npm run tauri dev   # run the desktop app
npm run dev         # frontend only, in the browser
npm test            # unit tests
npm run lint
npm run typecheck
```

## Layout

```
src/model/     types, timing (ticks), GM kit, pure operations, .tchak file
src/i18n/      translations (en is the reference; fr, es, it, de)
src/ui/        React UI
src-tauri/     native app (Tauri 2, Rust)
```

## Conventions

- Code, comments, tests and commit messages are in English.
- No user-facing text in code: add a key to `src/i18n/locales/en.ts`, then to every other locale
  (the type checker and `i18n.test.ts` fail if one is missing).
