# AGENTS.md — règles et mémoire du projet Tchak

## Règles de travail (imposées par l'utilisateur)
- **Tout en local.** Aucun artifact / page / doc en ligne (pas de claude-artifacts, Claude Docs, etc.). Les livrables de travail (plans, maquettes, notes) vont dans `.cache/`.
- **`.cache/` n'est jamais versionné** (dans `.gitignore`) : il reste sur cet ordinateur uniquement ; ne jamais commiter ni pousser son contenu. Tout ce qu'on partage en local (conception, plans, maquettes) va dedans.
- **Fichiers : uniquement les outils de base** Read / Write / Edit. Pas de Python, sed, scripts ou autre outil « fancy » pour lire/écrire/modifier des fichiers (évite les demandes de permission).
- **Git : compte `MrGrabazu` uniquement** pour commit et push.
  - Config locale du dépôt : `user.name = MrGrabazu`, `user.email = 342569694+MrGrabazu@users.noreply.github.com`, `credential.username = MrGrabazu`.
  - Remote : `https://MrGrabazu@github.com/MrGrabazu/tchak.git` (le nom d'utilisateur dans l'URL force Git Credential Manager à prendre le compte MrGrabazu).
  - ⚠ Sur cette machine, le compte `gh` actif et l'identité git globale sont ceux du **travail** (kevin-limelife) : ne jamais les utiliser ici. Vérifier `git config user.name` avant chaque commit.
- Langue : français.

## Projet
- Spec : `.cache/Tchak - conception.md` (v0.2). App desktop de composition batterie : grille, patterns, morceau, export MIDI.
- Plan proposé : `.cache/PLAN.md`. Maquettes cliquables : `.cache/maquettes/index.html`.
- Stack prévue : Tauri 2 + React + TypeScript + Vite ; moteur Web Audio d'abord derrière une interface `Engine`, Rust (cpal/midir/midly) en v2.

## Décisions en attente de validation (cf. `.cache/PLAN.md` §5)
- Modèle en **ticks** (PPQ 960) au lieu de `step` + `stepsPerBeat`.
- Modificateur ghost (`Alt` problématique sous Windows / AltGr AZERTY).
- Clavier AZERTY, métronome en 6/8, langue de l'UI, marque de batterie électronique.
