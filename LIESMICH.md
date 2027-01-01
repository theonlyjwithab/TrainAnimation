# Übungsbild-Editor

Stellt eine trainierende Figur dar und erzeugt daraus Standbild und Animation je Übung. Läuft nur auf
diesem Rechner, ohne Konto und ohne Server im Netz. Stand: sieben Übungen (Bizeps Curls, Kniebeugen,
Liegestütze, Unterarmstütz, Bankdrücken, Klimmzüge, Latzug) und MCP-Schnittstelle für Claude.

## Starten
Nötig sind Node.js (ab 22.12) und Chrome oder Edge. Firefox und Safari sind nicht geprüft.

1. Einmal `npm install`
2. `npm start` öffnet den Editor unter http://localhost:5180

## Bedienen
- **Haltung:** Start- oder Endposition wählen, dann die Regler. Unmögliche Winkel nimmt der Editor nicht an.
- **Ziehen:** In „Haltung ziehen“ liegen Griffe an Händen, Ellbogen, Füßen, Knien und Hüfte. Bewegt wird quer
  zum Blick; für die dritte Richtung auf „Vorne“, „Seite“ oder „Hinten“ wechseln. Bei „Beide Seiten“ macht die
  andere Seite gespiegelt mit. Dieser Blick ist nur zum Arbeiten und ändert die Ausgabe nicht.
- **Stange:** Fassen die Hände eine Stange, zieht man sie an einer Hand. An der Klimmzugstange zieht man stattdessen
  die Hüfte hoch. Griffweite und Griff stehen in der Karte „Haltung“.
- **Körperbau und Kleidung** (Karte „Aussehen“): schlank bis kräftig, Schultern, Hüfte und Größe je Figur, dazu Hosenlänge
  und Oberteil der Frau. Gilt für alle Übungen; Haltungen, Griffe, Bank und Sitz passen sich an. Danach neu ausgeben.
- **Neue Übung:** Kopie einer vorhandenen unter neuem Namen. Stand, Rückenlage, Sitz, Stütz und Hang kommen von dort.
  Gelöschte Übungen liegen in `uebungen/papierkorb`.
- **Festhalten:** Eckige, orange Griffe stehen während der ganzen Bewegung fest. Füße sind es von Anfang an.
- **Spiegeln:** eine Seite auf die andere übertragen oder tauschen, immer in Start- und Endposition.
- **Blick der Ausgabe:** in „Bild wie ausgegeben“ im Bild ziehen dreht, Mausrad zoomt. Der Ausschnitt passt immer für die ganze Bewegung.
- **Rückgängig:** Knopf oder Strg+Z, solange der Editor läuft. Gespeichert wird jede Änderung sofort.
- **Alle neu ausgeben:** rechnet alle Übungen neu und zeigt alt und neu nebeneinander. Erst „Übernehmen“
  ersetzt die Dateien in `ausgabe/`.
- Ohne Fenster: `npm run ausgeben` (ersetzt sofort) oder `npm run ausgeben -- --pruefen` (legt nur nach
  `ausgabe/neu`). Nicht gleichzeitig mit einer Ausgabe im Editor starten, beide nutzen diesen Ordner. Einzelne: `npm run ausgeben -- bizeps-curls`. Anderer Browser: Pfad in `CHROME_PATH`.

## Claude über MCP
Claude benutzt dieselben Befehle wie die Oberfläche und sieht sich das Ergebnis als Bild an.
- **Claude Code:** im Projektordner starten, die Schnittstelle steht in `.mcp.json`; beim ersten Mal zustimmen.
- **Claude Desktop:** in der Konfiguration unter `mcpServers` eintragen, mit vollem Pfad:
  `"uebungsbild-editor": { "command": "node", "args": ["<Ordner>/scripts/mcp.mjs"] }`
- Läuft der Editor schon, erscheinen Claudes Änderungen dort sofort, und Rückgängig gilt für beide. Sonst startet
  Claude ihn selbst; er endet dann auch mit Claude.
- Von Claude ausgegebene Bilder warten unter „Neue Bilder prüfen“, bis du sie übernimmst.

## Aufbau
| Ort | Inhalt |
| --- | --- |
| `uebungen/*.json` | je Übung eine Datei: Haltung, Bewegung, Muskeln, Geräte, Kamera |
| `figur/aussehen.json` | Farben, Muskelmasse, Licht, Bildgröße; gilt für alle Übungen |
| `ausgabe/` | fertige Bilder; mit `trainwiseId` in der Übung steht die ID vor dem Dateinamen |
| `src/kern/befehle.js` | **alle** Änderungen als Befehle. Editor und MCP benutzen dieselben |
| `src/kern/uebung.js` | Aufbau der Übung, Gelenke mit Grenzen, Bewegung, Dateinamen |
| `src/figur/` | Körper, Verformung, Griff, Anpassen der Haltung an die Figur (`haltung.js`) |
| `src/bild/` | Zeichnen mit three.js, Geräte (`geraete.js`), animiertes WebP |
| `scripts/mcp.mjs` | MCP-Schnittstelle |
| `src/figur/form.js`, `daten/*-formen.bin`, `daten/masse.js` | Körperbau: Formen aus MakeHuman und gemessene Auflage |
| `werkzeug/` | nur wenn sich die Figur selbst ändert: `formen.py` (braucht die Skripte aus `quelle/`), dann `node werkzeug/messen.mjs` |
| `server/` | speichert Dateien, führt Befehle aus, Rückgängig |

**Haltung:** Arme sind als Richtungen von Ober- und Unterarm gespeichert, Füße und
festgehaltene Hände als Punkte in Körpermaßen, nicht als Knochenwinkel. `src/figur/pose.js` rechnet beides um und
läuft auch auf dem Server. Deshalb passt dieselbe Übung für Mann und Frau. Die Finger legen
sich rechnerisch an den Griff, und der Arm spreizt sich so weit ab, dass die Hantel nirgends anstößt.

**Befehl von außen** (bei laufendem Editor, erscheint dort sofort):
`curl -X POST localhost:5180/api/befehl/bizeps-curls -H "content-type: application/json" -d '{"command":"setJoint","joint":"elbow","value":120,"pose":"end"}'`
Fürs Aussehen steht `aussehen` statt der Übung. Die Befehle sind in `befehle.js` beschrieben.

## Prüfen
`npm test` prüft Befehle, Ziehen, Festhalten, Spiegeln, Speicher, Zeitablauf und WebP-Aufbau. Bilder bitte ansehen.

## Fehlt noch
- Übungsliste aus TrainWise einlesen (Muskeln, IDs)
- Haltungen einzeln als Vorlage speichern (bisher: ganze Übung kopieren)
- Gelöster Fuß, der in Start und Ende am Boden steht, aber versetzt ist, gleitet dazwischen statt zu schreiten
- Hantel und Stange weichen Kopf, Rumpf und Beinen aus, bei der Stange auf dem Rücken auch die Arme. Sonst Arm gegen Körper, Beine gegeneinander und Körper gegen Box
  prüft niemand.
- Muskeln der Startübungen sind von Claude gewählt, bis die TrainWise-Liste da ist.
- Lizenzen: Figur aus MakeHuman 1.3 (CC0), three.js (MIT), MCP-SDK (MIT).
