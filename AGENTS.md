# AGENTS.md — règles et mémoire du projet Tchak

## Règles de travail (imposées par l'utilisateur)
- **Tout en local.** Aucun artifact / page / doc en ligne (pas de claude-artifacts, Claude Docs, etc.).
- **`.cache/` n'est jamais versionné** (dans `.gitignore`) : il reste sur cet ordinateur uniquement ; ne jamais commiter ni pousser son contenu. Tout ce qu'on partage en local (conception, plans, maquettes) va dedans.
- **Fichiers : uniquement les outils de base** Read / Write / Edit. Pas de Python, sed, scripts ou autre outil « fancy » pour lire/écrire/modifier des fichiers (évite les demandes de permission). Les commandes de projet (npm, cargo, git) sont OK.
- **Git : compte `MrGrabazu` uniquement** pour commit et push.
  - Config locale du dépôt : `user.name = MrGrabazu`, `user.email = 342569694+MrGrabazu@users.noreply.github.com`, `credential.username = MrGrabazu`.
  - Remote : `https://MrGrabazu@github.com/MrGrabazu/tchak.git` (le nom d'utilisateur dans l'URL force Git Credential Manager à prendre le compte MrGrabazu).
  - ⚠ Sur cette machine, le compte `gh` actif et l'identité git globale sont ceux du **travail** (kevin-limelife) : ne jamais les utiliser ici (ni `gh` pour ce dépôt). Vérifier `git config user.name` avant chaque commit.
- **Langue** : on discute en français, mais **tout le code est en anglais** — identifiants, commentaires, textes des tests, messages d'erreur, README, messages de commit. Aucun texte français dans le code hors des fichiers de traduction.
- **UI multilingue** : anglais (référence), français, espagnol, italien, allemand (`src/i18n/locales/`). Aucun texte affiché codé en dur : ajouter la clé dans `en.ts` puis dans toutes les autres langues (le typage et `i18n.test.ts` échouent sinon). Le modèle ne contient pas de texte : les éléments du kit intégré n'ont pas de `name`, l'UI traduit `kit.<id>` ; les erreurs de fichier ont un `code` traduit par `fileError.<code>`.

## Projet
- Spec : `.cache/Tchak - conception.md` (v0.2). Plan : `.cache/PLAN.md`. Maquettes : `.cache/maquettes/index.html`.
- Stack : Tauri 2 + React 19 + TypeScript 6 + Vite 8, tests Vitest 5, ESLint 10, Prettier.
  - TypeScript 7 pas encore utilisable : typescript-eslint exige `<6.1`.
- **Node ≥ 22.12 obligatoire** (`.nvmrc` = 24). Node 21 ne fait pas tourner Vite 8 / Vitest 5. ⚠ La machine est encore en Node 21.6.1 (17/12/2026) : tests et build web impossibles en local tant que Node n'est pas mis à jour ; typecheck, lint et cargo check marchent.
- i18n maison, sans dépendance : `src/i18n/` (`translate`, `detectLocale`, `I18nProvider`, `useI18n` dans `context.ts`). Langue sauvegardée dans `localStorage` (`tchak.locale`), sinon langue du système, sinon anglais.
- Commandes : `npm run dev` (web), `npm run tauri dev` (app), `npm test`, `npm run lint`, `npm run typecheck`, `npm run format`.
- CI : `.github/workflows/ci.yml` (Ubuntu : lint/format/types/tests/build ; Windows : `cargo check`).
- Icônes : `npx tauri icon app-icon.svg` puis supprimer `src-tauri/icons/ios` et `android` (desktop seulement).

## Décisions prises
- **Modèle en ticks** (PPQ = 960, `src/model/time.ts`) : la grille n'est qu'une vue (`Pattern.gridDivision` = cases par noire). Validé le 17/12/2026.
- **AZERTY** : mapping par `KeyboardEvent.code`, défaut dans `src/model/kit.ts` (F = caisse, J = GC, S/D = charleys, Q = crash, M = ride).
- Mesures composées (6/8, 12/8) : un temps = noire pointée (`beatTicks`).
- Opérations du modèle **pures** (`src/model/project.ts`) pour l'annuler/rétablir.
- Fichier `.tchak` = JSON `{ app: "tchak", format: 1, project }`.

## En attente
- Modificateur ghost (`Alt` problématique sous Windows / AltGr AZERTY).
- Métronome en 6/8 (2 ou 6 clics), langue de l'UI, marque de batterie électronique.

## Avancement
- Jalon 0 (socle) : fait. Prochain : jalon 1 (grille cliquable + lecture Web Audio).
