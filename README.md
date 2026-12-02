# 3D-Druck – Website & Projektdateien

Website (Arbeitsname **Schichthaus**) für unser 3D-Druck-Business.

- `docs/` – statische Website, veröffentlicht über GitHub Pages
  - `index.html` – Startseite (Produkt, Anleitung, Material, Über uns, FAQ)
  - `img/` – Produktbilder (KI-Visualisierungen, gekennzeichnet)

## Vor dem offiziellen Start
- Etsy-Link eintragen (`id="buy"` in `docs/index.html`)
- Impressum, Datenschutz, AGB, Widerruf als eigene Seiten
- Markenname final festlegen

Geschäftsplanung und Kalkulation liegen bewusst nicht hier (Repo ist öffentlich), sondern im Google Drive.

## Deployment
- Jetzt: GitHub Pages aus `main` / `docs` → https://faunda-labs.github.io/3D-Druck/
- Später IONOS Deploy Now: Repo verbinden, Projekttyp „Statische Website“, kein Build-Befehl, Ausgabeordner `docs`. Alle Pfade sind relativ, die Seite läuft ohne Änderung unter eigener Domain.
- Bilder: `docs/img/cad/` = direkt aus Fusion, `docs/img/*.jpg` = KI-Visualisierungen auf Basis der Fusion-Bilder (immer mit Label „KI-Visualisierung“).
