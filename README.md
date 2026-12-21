# YT2MD

Extension navigateur (Chrome Manifest V3 & Firefox Manifest V2 ≥ 140) construite avec [WXT](https://wxt.dev/) pour copier la transcription de n'importe quelle vidéo ou Short YouTube en Markdown propre, sans injecter de bouton dans le DOM YouTube.

## Utilisation

- **Raccourci clavier** : `Ctrl+Shift+X`
- **Clic sur l'icône** : copie immédiate de la vidéo ou du Short de l'onglet actif
- **Menu contextuel (clic droit)** :
  - Sur une page YouTube : *Copier la transcription YouTube en Markdown*
  - Sur un lien ou une miniature YouTube (depuis YouTube ou n'importe quel site) : *Copier la transcription de cette vidéo en Markdown* (sans ouvrir la vidéo)

## Développement & Build

```bash
npm install
npm run check          # typecheck + tests + builds Chrome & Firefox
npm run typecheck      # Vérification TypeScript strict
npm test               # Suite Vitest + jsdom
npm run build          # Build Chrome MV3 -> .output/chrome-mv3
npm run build:firefox  # Build Firefox MV2 -> .output/firefox-mv2
npm run zip            # Archive Chrome
npm run zip:firefox    # Archive Firefox
```
