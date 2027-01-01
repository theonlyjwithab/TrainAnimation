# 3D-Avatar: Arbeitsstand der Bildvorschläge

- Grundfigur: MakeHuman, CC0 ("All core assets are shared under Creative Commons, CC0",
  https://static.makehumancommunity.org/about/license.html). Formen (`targets.npz`) aus dem PyPI-Paket
  `makehuman` 1.3.2; Grundnetz, Skelett, Haare und Augenbrauen aus dem Ubuntu-Paket
  `makehuman-data` 1.1.1, dessen Dateiköpfe noch AGPL nennen. Vor dem Einbau in TrainWise diese
  Dateien aus der aktuellen offiziellen Ausgabe (CC0) nehmen.
- `muscles.py`: 11 Muskelgruppen (plus graue Nebenmuskeln) als Flächen auf der Figur.
- `bake.py` -> `t_muscle.png` (Höhe, Faser, Rand), `t_group.png` (Gruppe * 20).
- `figs.py`/`poses.py`/`one.py`: Wachstum je Gruppe, Skelett, Posen; `look.js`: Darstellung (three.js).
- Reihenfolge: `run.sh bake.py`, `run.sh prep.py`, `run.sh one.py`, dann `look.js` mit esbuild bündeln.

## Prototyp (2026-12-29)

`run.sh export.py` erzeugt `figur.bin` (für die Seite als Base64-Stücke in `figur-daten.json`) und `figur.json` (Figur, Muskelgewichte, Skelett, Posen aus `poses2.py`).
Die Seite selbst liegt in `../prototyp/`; `shots.mjs` und `ui.mjs` machen Prüfbilder.

## Einbau in TrainWise (2026-12-29)

- Grundnetz und Skelett kommen jetzt aus der offiziellen Ausgabe MakeHuman v1.3.0 auf GitHub (CC0 steht im
  Dateikopf): `base.obj`, `rigs/default.mhskel`, `rigs/default_weights.mhw` nach `/tmp/mhneu/` laden, dann
  `run.sh obj2npz.py`. Die Dateien sind inhaltlich gleich wie im Ubuntu-Paket.
- `run.sh export.py` schreibt `proto/figur.bin` und `figur.json`. Fürs Repository werden sie mit
  `fuer-app.py` in `pwa/src/assets/avatar/` zerlegt (body/male/female.bin, figure.json, relief.webp).
