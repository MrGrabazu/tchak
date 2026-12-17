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
- **Node ≥ 22.12 obligatoire** (`.nvmrc` = 24). Node 21 ne fait pas tourner Vite 8 / Vitest 5. La machine est en Node 26 depuis le 17/12/2026. Si rolldown/vite se plaint d'un « native binding » manquant : supprimer `node_modules` puis `npm ci`.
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

- **Modificateurs clavier** : touche seule = coup normal de l'élément, `Alt` + touche = ghost note du même élément, `Shift` + touche = accent. Validé le 17/12/2026. À vérifier au jalon 4 : `Alt` sous Windows (menus, AltGr AZERTY = Ctrl+Alt) ; prévenir l'utilisateur si ça pose problème.

- **Métronome / tempo** (validé le 17/12/2026, `src/model/metronome.ts`) : x/4 = un clic par noire ; 6/8, 9/8, 12/8 = un clic par noire pointée, tempo affiché en noires pointées, option « clic sur chaque croche » ; x/8 boiteux (5/8, 7/8…) = chaque croche, accent en début de groupe (`Pattern.grouping`, défaut 2+2+3). `Project.tempo` reste en noires/minute (vitesse absolue), l'UI convertit (`displayTempo`).
- **Swing** : `Project.swing` 0–100 (100 = feeling triolet), `Project.swingUnit` 8 ou 16 ; appliqué à la lecture seulement, jamais au métronome ni aux données.
- **Historique** : `src/store/history.ts` (annuler/rétablir, fusion des changements continus via une clé). Le métronome est une préférence d'écoute, hors historique.

## En attente
- Marque / module de batterie électronique.

## Avancement
- Jalon 0 (socle) : fait.
- Jalon 1 (grille + lecture) : codé le 17/12/2026 — grille cliquable (cycle, Maj/Alt+clic, frappes hors grille signalées), transport (tempo, swing, métrique, mesures, grille, métronome), moteur Web Audio avec sons synthétisés provisoires, annuler/rétablir, raccourcis (Espace, Ctrl+Z/Y), groove rock au démarrage. 101 tests verts et build OK ; reste à l'essayer dans l'app (son, ressenti).
- Jalon 1 testé par l'utilisateur le 17/12/2026 : OK.
- Jalon 2 (patterns + morceau) : codé le 17/12/2026 — liste de patterns (créer, renommer au double-clic, dupliquer, supprimer, glisser vers le morceau), timeline du morceau (blocs × répétitions, glisser-déposer, double-clic = ouvrir), mode de lecture Pattern / Morceau (+ boucle), solo/mute (boutons M/S, état d'écoute hors historique), masquer/réordonner les lignes (clic droit, glisser). 137 tests verts. Reste à l'essayer dans l'app.
- Prochain : jalon 3 (fichier .tchak + export MIDI) = fin du MVP.

## Notes techniques
- Tauri : `dragDropEnabled: false` sur la fenêtre, sinon le glisser-déposer HTML5 ne marche pas sous Windows (Tauri intercepte les drops pour les fichiers). Pour importer des fichiers par glisser-déposer plus tard, passer par les événements HTML5.
- Moteur : `PlaybackSnapshot.sequence` = suite de `{ pattern, repeat }` (le morceau, ou le pattern courant seul) ; `locate()` donne section/répétition/position pour l'affichage.
