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
- Jalon 3 (sauver / partager) : codé le 17/12/2026 — menu Fichier (nouveau, ouvrir, enregistrer, enregistrer sous, exporter MIDI) + raccourcis Ctrl+N/O/S/Maj+S/E, question « enregistrer les modifications ? » (aussi à la fermeture de la fenêtre), titre de fenêtre avec • si non enregistré, lecture `.tchak` validée champ par champ, export MIDI Type 1 (morceau ou pattern, swing inclus en option). 194 tests verts. Reste à l'essayer dans l'app et à ouvrir un .mid exporté dans Reaper / MuseScore / un DAW.
- Jalon 4 (clavier) : codé le 17/12/2026 — touches du kit jouables à tout moment (Maj = accent, Alt = ghost, ligne qui s'allume, touche affichée sur chaque ligne), pas à pas (curseur, ←/→, Maj+←/→ = un temps, Suppr, Retour arrière, Échap, avance auto au relâchement de toutes les touches → accords), enregistrement en direct (Ctrl+R ou bouton, décompte d'une mesure, quantification + force, Remplacer/Ajouter, annuler le dernier passage), écran de mapping (capture de touche, touches réservées, défauts). 241 tests verts. Reste à l'essayer : latence ressentie, Alt sous Windows.
- Jalon 5 (finitions v1) : codé le 17/12/2026 — humanize à l'export (placement ± ms, vélocité ±), 10 grooves de départ (bouton ♫ de la liste des patterns), sélection de mesures (règle au-dessus de la grille, Maj+clic, Ctrl+A), copier/couper/coller/effacer (Ctrl+C/X/V, Suppr), boucle sur la sélection, ouverture d'un .tchak par double-clic (association de fichier + instance unique). 273 tests verts. Reste à l'essayer ; l'association de fichier ne marche qu'avec l'app installée (`npm run tauri build`), pas en `tauri dev`.
- v2 lancée le 18/12/2026, découpée en jalons 6 à 9 (voir `.cache/PLAN.md`).
- Jalon 6 (import MIDI) : codé le 18/12/2026 — Fichier > Importer un MIDI…, découpage en patterns (blocs identiques fusionnés, répétitions regroupées), vers un nouveau projet ou le projet actuel. 288 tests verts. Reste à l'essayer avec de vrais fichiers (DAW, Guitar Pro, MuseScore).
- Jalon 7 (batterie électronique) : codé le 18/12/2026 — bouton « Batterie électronique… » de la barre de saisie : choix de l'entrée MIDI (rouverte au démarrage), dernier coup reçu affiché (note, vélocité, élément), notes connues des modules courants + « Apprendre » par élément, notes ignorables. Les pads jouent, allument la ligne, enregistrent (vélocité réelle) et saisissent en pas à pas (coups simultanés < 60 ms = même pas). 298 tests verts. Reste à l'essayer avec le vrai module.
- Jalon 8 (partition) : codé le 18/12/2026 — bascule Grille | Partition dans l'en-tête de l'éditeur (partition du pattern courant, lecture seule, Imprimer / PDF), export MusicXML dans la fenêtre d'export (morceau ou pattern). 316 tests verts (dont un rendu VexFlow sous happy-dom). Reste à l'essayer : rendu à l'écran, impression, ouverture du .musicxml dans MuseScore / Guitar Pro.
- Prochain : jalon 9 (moteur Rust + sons échantillonnés), qui demande de choisir un kit de samples CC0.

## Notes techniques
- Tauri : `dragDropEnabled: false` sur la fenêtre, sinon le glisser-déposer HTML5 ne marche pas sous Windows (Tauri intercepte les drops pour les fichiers). Pour importer des fichiers par glisser-déposer plus tard, passer par les événements HTML5.
- Fichiers : dialogues natifs via `tauri-plugin-dialog` ; lecture/écriture par deux commandes Rust (`read_text_file`, `write_file` dans `src-tauri/src/lib.rs`) limitées aux extensions `.tchak`, `.mid`, `.midi`. Côté TS tout passe par `src/platform/files.ts`, qui a un repli navigateur (input fichier + téléchargement) pour `npm run dev`.
- « Modifications non enregistrées » = `history.present !== savedProject` (comparaison de références, `isDirty`). `markSaved` reçoit le projet réellement écrit.
- Export MIDI : `src/export/smf.ts` (écriture/lecture SMF sans dépendance) + `src/export/midi.ts`. Piste 1 = tempo + métriques (une à chaque changement), piste 2 = batterie canal 10, notes d'une triple croche (coupées avant la même note suivante). Mute/solo ignorés à l'export.
- Raccourcis Ctrl : sur la lettre (`KeyboardEvent.key`), pas la position physique, sinon Ctrl+Z tombe sur W en AZERTY. Les touches de batterie (jalon 4) restent en position physique (`code`).
- Enregistrement en direct : `Engine.heardTickAt(event.timeStamp)` convertit l'heure de la frappe en tick entendu (via `AudioContext.getOutputTimestamp`, donc latence de sortie incluse). `placeLiveHit` replie les passages sur le pattern ; une frappe un peu en avance sur le temps 1 (même à la fin du décompte) va au temps 1. Chaque passage = une étape d'annulation (clé de fusion `take:<id>:<passage>`). « Remplacer » efface un élément la première fois qu'il est joué dans la prise, les autres éléments restent. Pas encore de compensation de latence réglable.
- Décompte : ticks négatifs dans le moteur (`countInEvents`), toujours audible même métronome coupé.
- Le mapping des touches est dans le projet (`KitElement.key`), donc sauvegardé avec le `.tchak` et annulable.
- Grooves : `src/model/grooves.ts`, une ligne de caractères par élément (`X` accent, `x` normal, `g` ghost, `-` rien, espaces ignorés) ; un test vérifie la longueur de chaque ligne. Noms traduits `grooves.<id>`.
- Boucle sur la sélection : le store joue une tranche du pattern (`slicePattern`, même id) avec `SequenceItem.offset` pour que la tête de lecture reste au bon endroit. Sans effet pendant un enregistrement.
- Double-clic sur un .tchak : Windows passe le chemin en argument ; commande Rust `startup_file` au démarrage, et `tauri-plugin-single-instance` renvoie les ouvertures suivantes à la fenêtre existante (événement `open-file`).
- Avec zustand v5, un sélecteur `useApp` ne doit pas renvoyer un nouvel objet à chaque appel (boucle de rendu) : sélectionner des valeurs simples (ex. `barSelection(s)?.from ?? -1`).
- `rtk` (sortie condensée des commandes) écrit `.vitest/` : ignoré par git. Si `vitest` ne donne rien de lisible, relancer avec `rtk proxy npx vitest run`.
- Import MIDI : `src/import/midi.ts` (`readMidiPart` lit le fichier, `importMidiPart` découpe, `addImport` / `projectFromImport`). Fichier lu par la commande Rust `read_binary_file` (réponse binaire `tauri::ipc::Response`, pas de JSON). Les notes inconnues du kit deviennent un élément `note_<n>` (libellé traduit `kit.midiNote`). Les vélocités importées restent des nombres MIDI bruts. Un projet importé est « non enregistré » (`savedProject = null`).
- Batterie électronique : Rust `src-tauri/src/midi.rs` (midir, une entrée ouverte à la fois, chaque message envoyé à la page par l'événement `midi-message`). Côté TS : `src/platform/midi.ts` (repli Web MIDI dans le navigateur), `src/input/midiMap.ts` (table par défaut : notes GM + bords/cercles Roland/Alesis/Yamaha ; `elementForMidiNote` = notes apprises, puis table, puis note MIDI du kit), `src/store/midiStore.ts` (préférences hors projet, `localStorage` `tchak.midiInput`), `src/ui/useMidiDrums.ts`. L'heure d'une frappe est `performance.now()` à la réception (latence IPC de quelques ms non compensée). Charley : on se fie aux notes envoyées par le module (fermé/ouvert selon la pédale) ; le CC4 (mi-ouvert) n'est pas encore utilisé, faute d'élément « mi-ouvert » et de module pour vérifier le sens du CC.
- Partition : `src/notation/drumNotation.ts` (pur, testé) écrit chaque mesure en deux voix (mains hampes en haut, pieds hampes en bas), temps par temps (un temps commence toujours par une note ou un silence), durées pointées, triolets/sextolets seulement en x/4 et x/2 et seulement sur les temps qui en ont besoin, grilles triolet affichées en doubles croches dans les autres métriques, frappes hors grille ramenées à la case la plus proche. Positions : GC fa4, CC do5, toms mi5/ré5/la4, charley sol5 (x, « o » si ouvert), ride fa5, crash la5, pédale ré4. `src/notation/renderScore.ts` dessine avec VexFlow (`vexflow/bravura` : police Bravura embarquée, rien n'est téléchargé), `src/export/musicxml.ts` écrit le MusicXML 4.0 (divisions = 960, durées réelles + `time-modification` pour les triolets, répétitions écrites en entier). La vue partition est chargée à la demande (`React.lazy`, VexFlow ≈ 1 Mo).
- Moteur : `PlaybackSnapshot.sequence` = suite de `{ pattern, repeat }` (le morceau, ou le pattern courant seul) ; `locate()` donne section/répétition/position pour l'affichage.
