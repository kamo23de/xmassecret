# xmassecret
Simple riddle as a xmas present

Ein kleines Rätselspiel für den Heiligabend, gemacht für das iPhone. Zum Spielen braucht man das Startwort.

**Achtung, Spoilerschutz:** Alle Rätsel, Lösungen und Botschaften sind verschlüsselt. Jede Lösung ist der Schlüssel zum nächsten Rätsel. Hier im Repo steht deshalb nichts davon im Klartext, und das soll auch so bleiben.

## Technik
- `index.html` ist die fertige Seite, ohne externe Abhängigkeiten. `bilder.bin` enthält verschlüsselte Bilder. Bei jedem Push auf `main` veröffentlicht `.github/workflows/pages.yml` sie über GitHub Actions auf GitHub Pages.
- `src/` enthält Oberfläche, Gestaltung und Schriften.
- `tools/build.mjs` verschlüsselt eine Inhaltsdatei, die außerhalb des Repos liegt, und baut daraus `index.html`:

      npm install
      node tools/build.mjs /pfad/zu/inhalt.mjs

Schriften: Grenze Gotisch und Alegreya Sans (SIL Open Font License).
