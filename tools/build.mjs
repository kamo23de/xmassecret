// Baut index.html. Aufruf: node tools/build.mjs <inhalt.mjs>
// Jede Stufe wird mit einem Schlüssel aus dem vorherigen Schlüssel und der vorherigen Lösung verschlüsselt.
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto as c } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const root = new URL("../", import.meta.url);
const lies = (p, enc = "utf8") => readFileSync(new URL(p, root), enc);
const pfad = process.argv[2];
if (!pfad) throw new Error("Bitte die Inhaltsdatei angeben: node tools/build.mjs <inhalt.mjs>");
const { startwort, stufen } = (await import(pathToFileURL(resolve(pfad)))).default;

const RUNDEN = 200000;
const POLSTER = 8192; // gleich große Pakete, damit die Länge nichts verrät
const te = new TextEncoder();
const b64 = (b) => Buffer.from(b).toString("base64");

const app = lies("src/app.js");
const norm = new Function(app.match(/\/\*norm\*\/([\s\S]*?)\/\*ende\*\//)[1] + ";return norm;")();

async function schluessel(vorher, wort, salz) {
  const roh = new Uint8Array([...vorher, ...te.encode(norm(wort))]);
  const k = await c.subtle.importKey("raw", roh, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await c.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salz, iterations: RUNDEN }, k, 256));
}

const pakete = [];
let vorher = new Uint8Array(0);
let wort = startwort;
for (const { loesung, ...inhalt } of stufen) {
  const salz = c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  vorher = await schluessel(vorher, wort, salz);
  const klar = te.encode(JSON.stringify(inhalt));
  const voll = new Uint8Array(Math.ceil(klar.length / POLSTER) * POLSTER).fill(32);
  voll.set(klar);
  const k = await c.subtle.importKey("raw", vorher, "AES-GCM", false, ["encrypt"]);
  pakete.push({ s: b64(salz), i: b64(iv), d: b64(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, voll)) });
  wort = loesung;
}

let css = lies("src/style.css");
for (const f of ["titel", "text", "text-fett"])
  css = css.replace(`url(fonts/${f}.woff2)`, `url(data:font/woff2;base64,${lies(`src/fonts/${f}.woff2`, "base64")})`);

const html = lies("src/template.html")
  .replace("/*CSS*/", () => css)
  .replace("/*DATEN*/", () => `const RUNDEN=${RUNDEN};const PAKETE=${JSON.stringify(pakete)};`)
  .replace("/*APP*/", () => app)
  .replace("%ICON%", () => "data:image/png;base64," + lies("src/icon.png", "base64"));
writeFileSync(new URL("index.html", root), html);
console.log(`index.html gebaut: ${pakete.length} Pakete, ${Math.round(html.length / 1024)} KB`);
