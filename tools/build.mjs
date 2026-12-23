// Baut index.html. Aufruf: node tools/build.mjs <inhalt.mjs>
// Jede Stufe wird mit einem Schlüssel aus dem vorherigen Schlüssel und der vorherigen Lösung verschlüsselt.
import { readFileSync, writeFileSync } from "node:fs";
import { webcrypto as c } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import QRCode from "qrcode";

const root = new URL("../", import.meta.url);
const lies = (p, enc = "utf8") => readFileSync(new URL(p, root), enc);
const pfad = process.argv[2];
if (!pfad) throw new Error("Bitte die Inhaltsdatei angeben: node tools/build.mjs <inhalt.mjs>");
const { startwort, adresse, stufen } = (await import(pathToFileURL(resolve(pfad)))).default;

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

function gepolstert(objekt, groesse) {
  const klar = te.encode(JSON.stringify(objekt));
  const voll = new Uint8Array(Math.ceil(klar.length / groesse) * groesse).fill(32);
  voll.set(klar);
  return voll;
}

// Karten für weitere iPhones: Jede hat einen eigenen Schlüssel, der nur in ihrem QR-Code steht.
// Der Schlüssel hängt am Startwort und bleibt deshalb bei jedem Bauen gleich.
const karten = [];
for (const stufe of stufen)
  for (const karte of stufe.karten ?? []) {
    if (!karte.eigenesGeraet) continue;
    const roh = new Uint8Array(await c.subtle.digest("SHA-256", te.encode(`karte|${startwort}|${karte.name}`))).slice(0, 16);
    const k = await c.subtle.importKey("raw", roh, "AES-GCM", false, ["encrypt"]);
    const iv = c.getRandomValues(new Uint8Array(12));
    const inhalt = { name: karte.name, text: karte.text, titel: stufe.titel, frage: stufe.frage, reihen: stufe.reihen };
    const link = `${adresse}#karte=${karten.length}.${Buffer.from(roh).toString("base64url")}`;
    karten.push({ i: b64(iv), d: b64(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, gepolstert(inhalt, 4096))) });
    karte.qr = await QRCode.toString(link, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
  }

const pakete = [];
let vorher = new Uint8Array(0);
let wort = startwort;
for (const { loesung, ...inhalt } of stufen) {
  const salz = c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  vorher = await schluessel(vorher, wort, salz);
  const k = await c.subtle.importKey("raw", vorher, "AES-GCM", false, ["encrypt"]);
  pakete.push({ s: b64(salz), i: b64(iv), d: b64(await c.subtle.encrypt({ name: "AES-GCM", iv }, k, gepolstert(inhalt, POLSTER))) });
  wort = loesung;
}

let css = lies("src/style.css");
for (const f of ["titel", "text", "text-fett"])
  css = css.replace(`url(fonts/${f}.woff2)`, `url(data:font/woff2;base64,${lies(`src/fonts/${f}.woff2`, "base64")})`);

const html = lies("src/template.html")
  .replace("/*CSS*/", () => css)
  .replace("/*DATEN*/", () => `const RUNDEN=${RUNDEN};const PAKETE=${JSON.stringify(pakete)};const KARTEN=${JSON.stringify(karten)};`)
  .replace("/*APP*/", () => app)
  .replace("%ICON%", () => "data:image/png;base64," + lies("src/icon.png", "base64"));
writeFileSync(new URL("index.html", root), html);
console.log(`index.html gebaut: ${pakete.length} Pakete, ${Math.round(html.length / 1024)} KB`);
