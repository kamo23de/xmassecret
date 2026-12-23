"use strict";
/*norm*/
function norm(s) {
  return s.toUpperCase()
    .replace(/Ä/g, "AE").replace(/Ö/g, "OE").replace(/Ü/g, "UE").replace(/ß|ẞ/g, "SS")
    .normalize("NFD").replace(/^\s*(DER|DIE|DAS|EIN|EINE)\s+/, "").replace(/[^A-Z0-9]/g, "");
}
/*ende*/

const $ = (s, w = document) => w.querySelector(s);
const buehne = $("#buehne");
const SPEICHER = "weihnachtsraetsel";
const bytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

// Spielstand: nur die eingegebenen Wörter. Beim Laden wird damit neu entschlüsselt.
let stand = { worte: [], wahl: null, tipps: 0, notiz: null };
let schluessel = [];
let stufen = [];

function sichern() { try { localStorage.setItem(SPEICHER, JSON.stringify(stand)); } catch {} }

async function oeffnen(nr, wort) {
  const p = PAKETE[nr];
  const vorher = nr ? schluessel[nr - 1] : new Uint8Array(0);
  const roh = new Uint8Array([...vorher, ...new TextEncoder().encode(norm(wort))]);
  const k = await crypto.subtle.importKey("raw", roh, "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(p.s), iterations: RUNDEN }, k, 256));
  const aes = await crypto.subtle.importKey("raw", bits, "AES-GCM", false, ["decrypt"]);
  let klar;
  try { klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(p.i) }, aes, bytes(p.d)); }
  catch { return false; }
  schluessel[nr] = bits;
  stufen[nr] = JSON.parse(new TextDecoder().decode(klar));
  return true;
}

function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function zeige(knoten) {
  buehne.replaceChildren(knoten);
  scrollTo(0, 0);
}

function kopf() {
  const s = stufen.at(-1);
  $("#kopf").hidden = !s;
  if (!s) return;
  const icons = [];
  for (const x of stufen) if (x.fund?.siegel) icons[x.fund.siegel - 1] = x.fund.icon;
  $("#siegel").innerHTML = Array.from({ length: s.anzahl }, (_, i) =>
    `<li class="${icons[i] ? "offen" : ""} ${i + 1 === s.siegel ? "jetzt" : ""}" aria-label="Siegel ${i + 1}${icons[i] ? ", geöffnet" : ""}">${icons[i] || i + 1}</li>`).join("");
}

/* ---------- Eingabe, Prüfung, Tipps ---------- */

let prueft = false;
async function pruefe(wort, meldung, wackler) {
  if (prueft || !norm(wort)) return;
  prueft = true;
  meldung.textContent = "Das Siegel wird geprüft …";
  const nr = stufen.length;
  const ok = await oeffnen(nr, wort);
  prueft = false;
  if (!ok) {
    meldung.textContent = nr ? "Das Siegel hält. Versucht es noch einmal." : "Dieses Startwort passt nicht.";
    wackler.classList.remove("wackeln"); void wackler.offsetWidth; wackler.classList.add("wackeln");
    return;
  }
  stand.worte[nr] = wort; stand.tipps = 0; stand.notiz = null; sichern(); kopf();
  document.activeElement?.blur();
  nr ? botschaft() : raetsel();
}

function eingabe(beschriftung) {
  const felder = [].concat(beschriftung);
  const f = el(`<form autocomplete="off">${felder.map((t, i) => `<label for="wort${i || ""}">${t}</label>
    <input id="wort${i || ""}" type="text" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go">`).join("")}
    <p class="meldung" role="status"></p><button class="knopf">Siegel brechen</button></form>`);
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const eingaben = [...f.querySelectorAll("input")], fehlt = eingaben.find((x) => !norm(x.value));
    if (fehlt) return fehlt.focus();
    pruefe(eingaben.map((x) => norm(x.value)).join(" "), $(".meldung", f), eingaben[0]);
  });
  return f;
}

function tipps(liste) {
  const d = el(`<div class="tipps"></div>`);
  const zeichne = () => {
    d.innerHTML = liste.slice(0, stand.tipps).map((t) => `<p>${t}</p>`).join("");
    if (stand.tipps >= liste.length) return;
    const letzter = stand.tipps === liste.length - 1;
    const b = el(`<button type="button" class="tippknopf">${letzter ? "Lösung verraten" : stand.tipps ? "Noch einen Tipp" : "Wir brauchen einen Tipp"}</button>`);
    b.onclick = () => {
      if (letzter && !b.dataset.sicher) { b.dataset.sicher = 1; b.textContent = "Wirklich? Noch einmal tippen für die Lösung"; return; }
      stand.tipps++; sichern(); zeichne();
    };
    d.append(b);
  };
  zeichne();
  return d;
}

/* ---------- Karten für weitere iPhones ---------- */

// Je Karte ein Knopf, der ihren QR-Code einblendet. Es ist immer nur einer offen,
// damit die Kamera nicht den falschen Code erwischt. ersatz(k) zeigt den Inhalt notfalls hier.
function qrKarten(karten, was, ersatz) {
  const alle = karten.filter((k) => k.qr).map((k) => {
    const b = el(`<div class="person geraet"><button type="button"></button><div></div></div>`);
    const [knopf, feld] = b.children;
    b.zu = () => { feld.hidden = true; knopf.setAttribute("aria-expanded", "false"); knopf.textContent = `QR-Code für ${k.name} zeigen`; };
    knopf.onclick = () => {
      const war = !feld.hidden;
      alle.forEach((x) => x.zu());
      if (war) return;
      feld.innerHTML = `<div class="qr" role="img" aria-label="QR-Code für ${k.name}">${k.qr}</div><p>${k.name}, scanne den Code mit der Kamera deines iPhones.</p><button type="button" class="tippknopf">Klappt nicht? ${was} hier zeigen</button>`;
      $(".tippknopf", feld).onclick = () => feld.replaceChildren(el(`<p><b>Nur für ${k.name}</b></p>`), ersatz(k));
      feld.hidden = false; knopf.setAttribute("aria-expanded", "true"); knopf.textContent = `Karte für ${k.name} schließen`;
    };
    b.zu();
    return b;
  });
  return alle;
}

const geheimschrift = (k) => {
  const d = el(`<div><p>${k.text}</p><p class="geheim">${k.geheim}</p></div>`);
  d.append(scheibe());
  return d;
};

/* ---------- Drehscheibe ---------- */

function scheibe() {
  const AZ = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const ring = (r, gr, farbe) => [...AZ].map((c, i) => {
    const a = (i / 26) * 2 * Math.PI;
    return `<text x="${Math.sin(a) * r}" y="${-Math.cos(a) * r}" transform="rotate(${(i / 26) * 360} ${Math.sin(a) * r} ${-Math.cos(a) * r})" text-anchor="middle" dominant-baseline="central" font-size="${gr}" font-weight="800" font-family="Text,sans-serif" fill="${farbe}">${c}</text>`;
  }).join("");
  const d = el(`<div>
    <svg class="rad" viewBox="-170 -170 340 340" role="img" aria-label="Drehscheibe">
      <circle r="166" fill="#ad1f2d"/>${ring(148, 22, "#fff6e6")}
      <g class="innen"><circle r="128" fill="#fffaf0"/>${ring(110, 21, "#26231d")}<circle r="90" fill="#e7d6b4"/><path d="M0-86L9-68H-9Z" fill="#ad1f2d"/></g>
      <text y="-8" text-anchor="middle" font-size="17" font-family="Text,sans-serif" fill="#26231d">außen: geheim</text><text y="16" text-anchor="middle" font-size="17" font-family="Text,sans-serif" fill="#26231d">innen: Klartext</text>
    </svg>
    <div class="drehen"><button type="button" aria-label="Einen Schritt zurück">↺</button><output>0 Schritte</output><button type="button" aria-label="Einen Schritt weiter">↻</button></div></div>`);
  const svg = $("svg", d), innen = $(".innen", d), [zurueck, vor] = d.querySelectorAll(".drehen button");
  let n = 0, griff = null, winkel = 0;
  const stelle = (w) => { innen.setAttribute("transform", `rotate(${w})`); };
  const fest = (k) => { n = ((k % 26) + 26) % 26; winkel = (n * 360) / 26; stelle(winkel); $("output", d).textContent = n === 1 ? "1 Schritt" : `${n} Schritte`; };
  zurueck.onclick = () => fest(n - 1); vor.onclick = () => fest(n + 1);
  const w = (ev) => { const r = svg.getBoundingClientRect(); return (Math.atan2(ev.clientY - r.top - r.height / 2, ev.clientX - r.left - r.width / 2) * 180) / Math.PI; };
  svg.addEventListener("pointerdown", (ev) => { ev.preventDefault(); svg.setPointerCapture(ev.pointerId); griff = w(ev) - winkel; });
  svg.addEventListener("pointermove", (ev) => { if (griff === null) return; winkel = w(ev) - griff; stelle(winkel); });
  for (const e of ["pointerup", "pointercancel"]) svg.addEventListener(e, () => { if (griff === null) return; griff = null; fest(Math.round((winkel * 26) / 360)); });
  return d;
}

/* ---------- Brett zum Anordnen ---------- */

const leer = (s) => s.reihen.map((r) => Array(r.teile.length).fill(null));

function brett(s, plaetze, geaendert) {
  let hand = null; // ausgewähltes Teil: [Reihe, Nummer]
  const n = s.reihen[0].teile.length, flaeche = el(`<div></div>`);
  const inhalt = (t) => (t.farbe ? `<svg viewBox="0 0 40 34" aria-hidden="true"><path d="M20 2L37 31H3Z" fill="${t.farbe}" stroke="#26231d" stroke-width="2" stroke-linejoin="round"/></svg>` : "") + `<span>${t.name}</span>`;
  const zeichne = () => {
    const ziele = el(`<div class="ziele"></div>`), vorrat = el(`<div class="vorraete"></div>`);
    s.reihen.forEach((r, ri) => {
      const z = el(`<div class="reihe ziel"></div>`), v = el(`<div class="reihe vorrat"></div>`);
      plaetze[ri].forEach((t, pi) => {
        const b = el(`<button type="button" aria-label="${r.name}, Platz ${pi + 1}${t === null ? ", leer" : `: ${r.teile[t].name}`}">${t === null ? "" : inhalt(r.teile[t])}</button>`);
        if (hand && hand[0] === ri) b.classList.add("frei");
        b.onclick = () => {
          if (hand && hand[0] === ri) { plaetze[ri][pi] = hand[1]; hand = null; }
          else plaetze[ri][pi] = null;
          geaendert(); zeichne();
        };
        z.append(b);
      });
      r.teile.forEach((t, ti) => {
        const b = el(`<button type="button" aria-pressed="${!!hand && hand[0] === ri && hand[1] === ti}">${inhalt(t)}</button>`);
        b.disabled = plaetze[ri].includes(ti);
        b.onclick = () => { hand = hand && hand[0] === ri && hand[1] === ti ? null : [ri, ti]; zeichne(); };
        v.append(b);
      });
      ziele.append(z); vorrat.append(v);
    });
    ziele.append(el(`<div class="nummern">${Array.from({ length: n }, (_, i) => `<span>${i + 1}</span>`).join("")}</div>`));
    flaeche.replaceChildren(ziele, vorrat);
  };
  zeichne();
  return flaeche;
}

/* ---------- Rätselarten ---------- */

const arten = {
  // Jeder richtige Titel deckt zwei Buchstaben des Lösungsworts auf.
  lieder(s) {
    if (!stand.notiz) stand.notiz = s.lieder.map(() => false);
    const da = stand.notiz;
    const d = el(`<div><div class="wortleiste"></div><ol class="lieder"></ol><p class="meldung" role="status"></p><button type="button" class="knopf">Siegel brechen</button></div>`);
    const liste = $(".lieder", d), knopf = $(":scope > .knopf", d);
    const buchstaben = () => {
      const w = Array(s.laenge).fill("");
      s.lieder.forEach((l, i) => { if (da[i]) for (const [platz, c] of l.gibt) w[platz - 1] = c; });
      return w;
    };
    const leiste = () => {
      $(".wortleiste", d).innerHTML = `<p class="loesungszeile" aria-label="Lösungswort">${buchstaben().map((c) => `<span>${c}</span>`).join("")}</p>`;
      knopf.disabled = !da.every(Boolean);
    };
    const abstand = (x, y) => {
      let v = Array.from({ length: y.length + 1 }, (_, i) => i);
      for (let i = 1; i <= x.length; i++) {
        const n = [i];
        for (let j = 1; j <= y.length; j++) n[j] = Math.min(v[j] + 1, n[j - 1] + 1, v[j - 1] + (x[i - 1] !== y[j - 1]));
        v = n;
      }
      return v[y.length];
    };
    s.lieder.forEach((l, i) => {
      const li = el(`<li><span class="bild">${l.bild}</span></li>`);
      const geloest = () => li.append(el(`<p class="titel">✓ ${l.titel[0]}</p>`));
      if (da[i]) geloest();
      else {
        const f = el(`<form autocomplete="off"><span class="form" aria-hidden="true">${l.form.map((n) => `<span>${"<i></i>".repeat(n)}</span>`).join("")}</span>
          <div class="zeile"><input type="text" aria-label="Titel von Lied ${i + 1}" placeholder="Liedtitel" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="done"><button aria-label="Titel prüfen">OK</button></div><p class="meldung" role="status"></p></form>`);
        f.onsubmit = (e) => {
          e.preventDefault();
          const feld = $("input", f), w = norm(feld.value);
          if (!w) return feld.focus();
          const titel = l.titel.map(norm);
          if (titel.includes(w)) {
            da[i] = true; sichern(); feld.blur(); f.remove(); geloest(); leiste();
            return;
          }
          $(".meldung", f).textContent = titel.some((t) => abstand(t, w) <= 2) ? "Ganz nah dran! Prüft die Schreibweise." : titel.some((t) => w.length > 4 && t.includes(w)) ? "Richtige Spur, aber der Titel ist länger." : "Das ist nicht das gesuchte Lied.";
        };
        li.append(f);
      }
      liste.append(li);
    });
    knopf.onclick = () => pruefe(buchstaben().join(""), $(":scope > .meldung", d), $(".wortleiste", d));
    leiste();
    return d;
  },

  // Jede Person kennt nur ihre eigenen Hinweise, gemeinsam ordnen sie die Teile in Reihen.
  // Karten mit QR-Code öffnen sich auf einem eigenen iPhone (siehe kartenseite).
  karten(s) {
    const d = el(`<div><div class="personen"></div><p><b>${s.frage}</b></p><div class="platzierung"></div>
      <p class="meldung" role="status"></p><button type="button" class="knopf">Siegel brechen</button></div>`);
    $(".personen", d).append(...s.karten.filter((k) => !k.qr).map((k) => el(`<div class="person auf"><b>Deine Hinweise, ${k.name}</b>${k.text}</div>`)),
      ...qrKarten(s.karten, "Hinweise", (k) => el(`<div>${k.text}</div>`)));
    if (!stand.notiz) stand.notiz = leer(s);
    const plaetze = stand.notiz, knopf = $(".knopf", d);
    const sperre = () => { knopf.disabled = plaetze.some((r) => r.includes(null)); };
    $(".platzierung", d).append(brett(s, plaetze, () => { sichern(); sperre(); }));
    sperre();
    knopf.onclick = () => pruefe(plaetze.map((r, ri) => r.map((t) => s.reihen[ri].teile[t].name).join("")).join(""), $(".meldung", d), $(".ziele", d));
    return d;
  },

  fenster(s) {
    const flocke = (f) => {
      let arme = "";
      for (let i = 0; i < f.arme; i++)
        arme += `<path transform="rotate(${(360 / f.arme) * i + f.dreh})" d="M0-15V-46M-8-40L0-31L8-40" />`;
      return `<g transform="translate(${f.x} ${f.y})" fill="none" stroke="#dff1ff" stroke-width="3.4" stroke-linecap="round">${arme}
        <circle r="14" fill="#dff1ff" stroke="none"/><text y="7" text-anchor="middle" font-size="21" font-weight="800" font-family="Text,sans-serif" fill="#17324f" stroke="none">${f.zeichen}</text></g>`;
    };
    const d = el(`<div class="fenster"><svg viewBox="0 0 300 400" aria-hidden="true">${s.flocken.map(flocke).join("")}</svg><canvas></canvas></div>`);
    const c = $("canvas", d), g = c.getContext("2d");
    const eis = document.createElement("canvas");
    requestAnimationFrame(() => {
      const b = c.clientWidth, h = c.clientHeight, q = Math.min(devicePixelRatio || 1, 2);
      c.width = eis.width = b * q; c.height = eis.height = h * q;
      const e = eis.getContext("2d");
      e.scale(q, q); g.scale(q, q);
      e.fillStyle = "#cfe3ee"; e.fillRect(0, 0, b, h);
      e.strokeStyle = "#ffffffb0"; e.lineCap = "round";
      for (let i = 0; i < 260; i++) {
        const x = Math.random() * b, y = Math.random() * h, w = Math.random() * 6.3, l = 8 + Math.random() * 26;
        e.lineWidth = 0.6 + Math.random() * 1.4; e.beginPath();
        for (let k = 0; k < 3; k++) { const a = w + k * 1.05; e.moveTo(x - Math.cos(a) * l / 2, y - Math.sin(a) * l / 2); e.lineTo(x + Math.cos(a) * l / 2, y + Math.sin(a) * l / 2); }
        e.stroke();
      }
      g.drawImage(eis, 0, 0, b, h);
      const finger = new Map();
      const wisch = (a, z) => {
        g.globalCompositeOperation = "destination-out"; g.lineWidth = 46; g.lineCap = "round";
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(z.x + 0.1, z.y); g.stroke();
        g.globalCompositeOperation = "source-over";
      };
      const ort = (ev) => { const r = c.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
      c.addEventListener("pointerdown", (ev) => { ev.preventDefault(); const p = ort(ev); finger.set(ev.pointerId, p); wisch(p, p); });
      c.addEventListener("pointermove", (ev) => { if (!finger.has(ev.pointerId)) return; const p = ort(ev); wisch(finger.get(ev.pointerId), p); finger.set(ev.pointerId, p); });
      for (const n of ["pointerup", "pointercancel"]) addEventListener(n, (ev) => finger.delete(ev.pointerId));
      // Das Fenster friert langsam wieder zu.
      const t = setInterval(() => {
        if (!c.isConnected) return clearInterval(t);
        g.globalAlpha = 0.035; g.drawImage(eis, 0, 0, b, h); g.globalAlpha = 1;
      }, 260);
    });
    return d;
  },

  // Jede Person entschlüsselt ihren Auftrag auf dem eigenen iPhone, die Antworten kommen hier zusammen.
  rad(s) {
    const d = el(`<div class="personen"></div>`);
    d.append(...qrKarten(s.karten, "Aufgabe", geheimschrift));
    return d;
  },

  // Wabenspiel: Erst die Buchstaben von den Karten eintragen, dann Wörter bilden.
  wabe(s) {
    if (!stand.notiz) stand.notiz = { karten: s.karten.map(() => false), funde: [] };
    const notiz = stand.notiz, woerter = new Set(s.woerter.split(" "));
    const d = el(`<div><svg class="wabe" viewBox="-150 -156 300 312"></svg><div class="wabenfeld"></div></div>`);
    const svg = $("svg", d), feld = $(".wabenfeld", d);
    // Platz 0 ist die Mitte, die Buchstaben der Karten liegen reihum.
    let aussen = s.karten.flatMap((k, ki) => [...k.buchstaben].filter((c) => c !== s.mitte).map((c) => [c, ki]));
    const mitteKarte = s.karten.findIndex((k) => k.buchstaben.includes(s.mitte));
    let wort = "", anzeige = null, hinweis = "";
    const ecken = Array.from({ length: 6 }, (_, i) => `${46 * Math.cos((i * Math.PI) / 3)},${46 * Math.sin((i * Math.PI) / 3)}`).join(" ");
    const male = () => {
      const zellen = [[s.mitte, mitteKarte], ...aussen];
      const fertig = notiz.karten.every(Boolean);
      svg.innerHTML = zellen.map(([c, ki], i) => {
        const w = ((i - 1) * Math.PI) / 3 - Math.PI / 2, x = i ? 88 * Math.cos(w) : 0, y = i ? 88 * Math.sin(w) : 0;
        return `<g ${fertig ? `role="button" tabindex="0" aria-label="${c}"` : ""} data-c="${notiz.karten[ki] ? c : ""}" class="${i ? "" : "mitte"}" transform="translate(${x} ${y})"><polygon points="${ecken}"/>${notiz.karten[ki] ? `<text y="12" text-anchor="middle" font-size="34">${c}</text>` : ""}</g>`;
      }).join("");
      if (fertig) svg.querySelectorAll("g").forEach((g) => {
        const tippe = () => { if (wort.length < 18) wort += g.dataset.c; hinweis = ""; schreibe(); };
        g.onclick = tippe;
        g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tippe(); } };
      });
    };
    const schreibe = () => {
      anzeige.innerHTML = [...wort].map((c) => (c === s.mitte ? `<em>${c}</em>` : c)).join("") || "&nbsp;";
      $(".meldung", feld).textContent = hinweis;
    };
    const pruefen = () => {
      const w = wort, alle = new Set(w).size === 7;
      if (!w) return;
      if (s.antworten[w]) hinweis = s.antworten[w];
      else if (w.length < 4) hinweis = "Mindestens vier Buchstaben, bitte.";
      else if (!w.includes(s.mitte)) hinweis = "Die goldene Wabe muss vorkommen.";
      else if (notiz.funde.includes(w)) hinweis = "Das habt ihr schon.";
      else if (woerter.has(w)) {
        notiz.funde.push(w); sichern(); wort = "";
        spiel(alle ? s.alleSieben : notiz.funde.length % 3 === 0 && notiz.funde.length / 3 <= s.vorsprung.length ? "Drei Wörter gesammelt: Ein Buchstabe der Lösung ist da." : "Gutes Wort!");
        return;
      } else if (alle) return pruefe(w, $(".meldung", feld), anzeige);
      else hinweis = "Dieses Wort kennt die Biene nicht.";
      wort = ""; schreibe();
    };
    const spiel = (text = "") => {
      hinweis = text;
      const frei = Math.min(Math.floor(notiz.funde.length / 3), s.vorsprung.length);
      feld.innerHTML = `<p class="wabenwort" aria-live="polite"></p><p class="meldung" role="status"></p>
        <div class="wabenknoepfe"><button type="button">Löschen</button><button type="button">Mischen</button><button type="button">Prüfen</button></div>
        <p class="loesungszeile" aria-label="Lösungswort mit ${s.laenge} Buchstaben">${Array.from({ length: s.laenge }, (_, i) => `<span>${i < frei ? s.vorsprung[i] : ""}</span>`).join("")}</p>
        <p>${notiz.funde.length ? `<b>${notiz.funde.length === 1 ? "1 Wort" : `${notiz.funde.length} Wörter`}:</b> ${notiz.funde.join(", ")}` : "Noch keine Wörter gesammelt."}</p>`;
      anzeige = $(".wabenwort", feld);
      const [weg, misch, ok] = feld.querySelectorAll("button");
      weg.onclick = () => { wort = wort.slice(0, -1); hinweis = ""; schreibe(); };
      misch.onclick = () => { for (let i = aussen.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [aussen[i], aussen[j]] = [aussen[j], aussen[i]]; } male(); };
      ok.onclick = pruefen;
      schreibe();
    };
    const eintragen = () => {
      feld.replaceChildren(...s.karten.map((k, ki) => {
        if (notiz.karten[ki]) return el(`<p><b>${k.name}:</b> alle Buchstaben sind in der Wabe.</p>`);
        const f = el(`<form autocomplete="off"><label for="karte${ki}">Buchstaben von ${k.name}</label>
          <input id="karte${ki}" type="text" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="done"><p class="meldung" role="status"></p><button class="knopf">In die Wabe legen</button></form>`);
        f.onsubmit = (e) => {
          e.preventDefault();
          const sortiert = (t) => [...norm(t)].sort().join("");
          if (sortiert($("input", f).value) !== sortiert(k.buchstaben)) { $(".meldung", f).textContent = `Das passt nicht zu dieser Karte. Es sind ${k.anzahl} Buchstaben.`; return; }
          notiz.karten[ki] = true; sichern(); male();
          notiz.karten.every(Boolean) ? (document.activeElement?.blur(), spiel("Die Wabe ist voll. Los geht’s!")) : eintragen();
        };
        return f;
      }));
    };
    male();
    notiz.karten.every(Boolean) ? spiel() : eintragen();
    return d;
  },

  suchsel(s) {
    const N = s.gitter.length;
    const d = el(`<div><ul class="woerter">${s.woerter.map((w) => `<li data-w="${w}">${w}</li>`).join("")}</ul>
      <div class="gitter" style="grid-template-columns:repeat(${N},1fr)">${s.gitter.map((z) => [...z].map((c) => `<span>${c}</span>`).join("")).join("")}</div></div>`);
    const g = $(".gitter", d), feld = [...g.children];
    let von = null, zuletzt = [];
    const bei = (ev) => {
      const r = g.getBoundingClientRect();
      const x = Math.floor(((ev.clientX - r.left) / r.width) * N), y = Math.floor(((ev.clientY - r.top) / r.height) * N);
      return x < 0 || y < 0 || x >= N || y >= N ? null : [y, x];
    };
    const linie = (a, b) => {
      const dy = b[0] - a[0], dx = b[1] - a[1], l = Math.max(Math.abs(dy), Math.abs(dx));
      // auf die nächste der acht Richtungen einrasten
      const sy = Math.abs(dy) * 2 > l ? Math.sign(dy) : 0, sx = Math.abs(dx) * 2 > l ? Math.sign(dx) : 0;
      const aus = [];
      for (let i = 0; i <= l; i++) { const y = a[0] + sy * i, x = a[1] + sx * i; if (y < 0 || x < 0 || y >= N || x >= N) break; aus.push(y * N + x); }
      return aus;
    };
    const male = (l) => { feld.forEach((f, i) => f.classList.toggle("wahl", l.includes(i))); zuletzt = l; };
    g.addEventListener("pointerdown", (ev) => { ev.preventDefault(); von = bei(ev); if (von) { g.setPointerCapture(ev.pointerId); male(linie(von, von)); } });
    g.addEventListener("pointermove", (ev) => { const z = von && bei(ev); if (z) male(linie(von, z)); });
    const los = () => {
      if (!von) return; von = null;
      const w = zuletzt.map((i) => feld[i].textContent).join(""), r = [...w].reverse().join("");
      const li = [...$(".woerter", d).children].find((x) => !x.className && (x.dataset.w === w || x.dataset.w === r));
      if (li) { li.className = "hab"; zuletzt.forEach((i) => feld[i].classList.add("weg")); }
      male([]);
      if (!$(".woerter li:not(.hab)", d)) g.classList.add("fertig");
    };
    g.addEventListener("pointerup", los); g.addEventListener("pointercancel", los);
    return d;
  },

  kette(s) {
    const n = s.lichter.length;
    const birnen = s.lichter.map((_, i) => {
      const x = 30 + (i * 300) / (n - 1), y = 34 + Math.sin((i / (n - 1)) * Math.PI) * 26;
      return `<g data-i="${i}" role="button" tabindex="0" aria-label="Licht ${i + 1}" transform="translate(${x} ${y})"><rect x="-25" y="-22" width="50" height="96" fill="transparent"/><rect x="-6" y="-4" width="12" height="13" fill="#dba64a"/><path class="birne" d="M0 9C15 14 15 36 0 46C-15 36-15 14 0 9Z"/><text y="66" text-anchor="middle" font-size="15" font-family="Text,sans-serif" fill="#f4e9d2">${i + 1}</text></g>`;
    }).join("");
    const d = el(`<div><svg class="kette" viewBox="0 0 360 140"><path d="M0 18Q180 96 360 18" fill="none" stroke="#6f8f7f" stroke-width="3"/>${birnen}</svg>
      <details><summary>Zeichentafel</summary><ul class="tafel">${s.tafel.map(([b, m]) => `<li><b>${b}</b>${m.replace(/\./g, "● ").replace(/-/g, "▬ ")}</li>`).join("")}</ul></details></div>`);
    let lauf = 0;
    const warte = (ms) => new Promise((r) => setTimeout(r, ms));
    const blinke = async (g) => {
      const ich = ++lauf;
      d.querySelectorAll(".an").forEach((x) => x.classList.remove("an"));
      await warte(250);
      for (const z of s.lichter[g.dataset.i]) {
        if (ich !== lauf) return;
        g.classList.add("an"); await warte(z === "-" ? 1050 : 300);
        if (ich !== lauf) return;
        g.classList.remove("an"); await warte(420);
      }
    };
    d.querySelectorAll("g").forEach((g) => { g.onclick = () => blinke(g); g.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); blinke(g); } }; });
    return d;
  },

  punkte(s) {
    return el(`<ul class="punkte">${s.punkte.map(([i, n]) => `<li><span class="bild">${i}</span><span class="kerzen" aria-label="${n} Kerzen">${"🕯️".repeat(n)}</span></li>`).join("")}</ul>`);
  },
};

/* ---------- Bildschirme ---------- */

function raetsel() {
  const s = stufen.at(-1);
  if (s.finale) return finale();
  const z = el(`<section class="zettel"><h2>${s.titel}</h2>${s.text}</section>`);
  z.append(arten[s.art](s));
  if (s.frage && !s.reihen) z.append(eingabe(s.frage));
  z.append(tipps(s.tipps));
  zeige(z);
}

function botschaft() {
  const s = stufen.at(-1);
  const z = el(`<section class="zettel"><h2>${s.fund.titel}</h2>${s.fund.wort ? `<p class="fund">${s.fund.icon} ${s.fund.wort}</p>` : ""}
    <div class="botschaft">${s.fund.text}</div><button class="knopf">${s.fund.knopf || "Zum nächsten Siegel"}</button></section>`);
  $(".knopf", z).onclick = raetsel;
  zeige(z);
}

function finale() {
  const f = stufen.at(-1).finale;
  const eine = f.karten.length === 1 ? f.karten[0] : f.karten.find((k) => k.id === stand.wahl);
  if (!eine) {
    const z = el(`<section class="zettel"><h2>${f.titel}</h2>${f.text}<div class="umschlaege">${f.karten.map((k) => `<button class="umschlag" data-id="${k.id}">${k.name}</button>`).join("")}</div></section>`);
    z.querySelectorAll(".umschlag").forEach((b) => (b.onclick = () => { stand.wahl = b.dataset.id; sichern(); finale(); }));
    return zeige(z);
  }
  const k = el(`<div class="nachkarte"><section class="karte">${eine.html}</section></div>`);
  if (f.karten.length > 1) {
    const b = el(`<button class="knopf leise">${f.zurueck}</button>`);
    b.onclick = () => { stand.wahl = null; sichern(); finale(); };
    k.append(b);
  }
  zeige(k);
  if (eine.bilder) diashow($(".karte", k), eine.bilder, f.bildschluessel);
  gold();
}

// Die verschlüsselten Bilder laden schon während des Spiels im Hintergrund.
let bilderdatei = null;
function ladeBilder() {
  bilderdatei ??= fetch(BILDER).then((a) => { if (!a.ok) throw new Error(a.status); return a.arrayBuffer(); }).catch(() => { bilderdatei = null; return null; });
  return bilderdatei;
}

// Ersetzt die Zeichnung auf der Karte durch eine Diashow. Ohne Bilder bleibt die Zeichnung stehen.
async function diashow(karte, bilder, schluesselText) {
  const datei = await ladeBilder();
  if (!datei || !karte.isConnected) return;
  let quellen;
  try {
    const k = await crypto.subtle.importKey("raw", bytes(schluesselText), "AES-GCM", false, ["decrypt"]);
    quellen = await Promise.all(bilder.map(async (b) => URL.createObjectURL(new Blob([await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(b.iv) }, k, datei.slice(b.ab, b.bis))], { type: "image/jpeg" }))));
  } catch { return; }
  const d = el(`<figure class="diashow"><div class="bilder">${bilder.map((b, i) => `<img src="${quellen[i]}" alt="${b.ort}">`).join("")}</div>
    <figcaption><span></span><small></small></figcaption><div class="punktreihe">${bilder.map((b, i) => `<button type="button" aria-label="Bild ${i + 1}: ${b.ort}"></button>`).join("")}</div></figure>`);
  const bild = [...d.querySelectorAll("img")], punkt = [...d.querySelectorAll("button")];
  await Promise.all(bild.map((b) => b.decode().catch(() => {})));
  if (!karte.isConnected) return quellen.forEach((q) => URL.revokeObjectURL(q));
  let nr = 0, uhr = null;
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const zeigeBild = (i) => {
    nr = (i + bild.length) % bild.length;
    bild.forEach((b, j) => b.classList.toggle("da", j === nr));
    punkt.forEach((p, j) => p.setAttribute("aria-current", j === nr));
    $("span", d).textContent = bilder[nr].ort;
    $("small", d).textContent = `Foto: ${bilder[nr].foto}`;
    clearTimeout(uhr);
    if (!ruhig) uhr = setTimeout(() => { if (d.isConnected) zeigeBild(nr + 1); else quellen.forEach((q) => URL.revokeObjectURL(q)); }, 4500);
  };
  punkt.forEach((p, i) => (p.onclick = () => zeigeBild(i)));
  const flaeche = $(".bilder", d);
  let von = null;
  flaeche.addEventListener("pointerdown", (e) => { von = e.clientX; });
  flaeche.addEventListener("pointerup", (e) => { if (von === null) return; const w = e.clientX - von; von = null; zeigeBild(nr + (w > 25 ? -1 : 1)); });
  flaeche.addEventListener("pointercancel", () => { von = null; });
  $("svg", karte).replaceWith(d);
  zeigeBild(0);
}

function gold() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  $("#gold")?.remove();
  const c = el(`<canvas id="gold"></canvas>`), g = c.getContext("2d");
  document.body.append(c);
  c.width = innerWidth; c.height = innerHeight;
  const teile = Array.from({ length: 110 }, () => ({ x: Math.random() * c.width, y: -Math.random() * c.height, v: 1.5 + Math.random() * 2.5, w: Math.random() * 6, f: ["#dba64a", "#f4e9d2", "#ad1f2d", "#ffd873"][Math.floor(Math.random() * 4)], r: 3 + Math.random() * 5 }));
  const start = performance.now();
  (function bild(t) {
    g.clearRect(0, 0, c.width, c.height);
    for (const p of teile) {
      p.y += p.v; p.w += 0.05;
      g.save(); g.translate(p.x + Math.sin(p.w) * 14, p.y); g.rotate(p.w); g.fillStyle = p.f; g.fillRect(-p.r / 2, -p.r, p.r, p.r * 2 * Math.abs(Math.cos(p.w))); g.restore();
    }
    if (t - start < 7000 && c.isConnected) requestAnimationFrame(bild); else c.remove();
  })(start);
}

function startbild(hinweis = "") {
  $("#kopf").hidden = true;
  const z = el(`<section class="paket"><h1>Ein Paket mit sieben Siegeln</h1>
    <svg viewBox="0 0 300 220" aria-hidden="true"><path d="M20 60L150 30L280 60V180L150 212L20 180Z" fill="#b98a54"/><path d="M20 60L150 92V212L20 180Z" fill="#a67845"/><path d="M20 60L150 30L280 60L150 92Z" fill="#cda06a"/>
      <path d="M85 45L215 76V196M215 45L85 76V196" fill="none" stroke="#f4e9d2" stroke-width="5"/><path d="M85 45L215 76V196M215 45L85 76V196" fill="none" stroke="#ad1f2d" stroke-width="5" stroke-dasharray="7 7"/>
      <path d="M150 60C120 20 90 34 104 48C114 58 138 60 150 60C180 20 210 34 196 48C186 58 162 60 150 60" fill="none" stroke="#ad1f2d" stroke-width="6"/>
      ${[[52, 100], [52, 145], [118, 118], [118, 164], [182, 118], [182, 164], [248, 122]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="#7d1220"/><circle cx="${x}" cy="${y}" r="10" fill="#ad1f2d"/>`).join("")}</svg></section>`);
  const f = eingabe("Startwort");
  $(".knopf", f).textContent = "Paket hervorholen";
  $(".meldung", f).textContent = hinweis;
  $(".meldung", f).style.color = "#ffd873";
  z.append(f);
  zeige(z);
  return f;
}

$("#albumknopf").onclick = () => {
  const d = $("#album");
  const funde = stufen.filter((s) => s.fund && !s.finale).map((s) => s.fund);
  d.innerHTML = `<h2>Eure Fundstücke</h2>${funde.length ? `<ul>${funde.map((f) => `<li>${f.wort ? `<b>${f.icon} ${f.wort}</b><br>` : ""}${f.text}</li>`).join("")}</ul>` : "<p>Noch leer. Brecht das erste Siegel.</p>"}
    <button class="knopf" data-zu>Schließen</button><button class="tippknopf" data-neu>Spiel von vorn beginnen</button>`;
  $("[data-zu]", d).onclick = () => d.close();
  $("[data-neu]", d).onclick = (e) => {
    if (!e.target.dataset.sicher) { e.target.dataset.sicher = 1; e.target.textContent = "Wirklich? Noch einmal tippen, dann ist alles weg"; return; }
    try { localStorage.removeItem(SPEICHER); } catch {}
    d.close(); stand = { worte: [], wahl: null, tipps: 0, notiz: null }; schluessel = []; stufen = [];
    los();
  };
  d.showModal();
};

// Eigene Seite für Mitspielende: zeigt nur die Karte, deren Schlüssel im Link steht.
// Der Spielstand auf diesem Gerät bleibt unberührt.
async function kartenseite(nr, schluesselText) {
  $("#kopf").hidden = true;
  let s;
  try {
    const roh = bytes(schluesselText.replace(/-/g, "+").replace(/_/g, "/"));
    const k = await crypto.subtle.importKey("raw", roh, "AES-GCM", false, ["decrypt"]);
    s = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(KARTEN[nr].i) }, k, bytes(KARTEN[nr].d))));
  } catch {
    return zeige(el(`<section class="zettel"><h2>Diese Karte klemmt</h2><p>Scanne den QR-Code bitte noch einmal.</p></section>`));
  }
  const z = el(`<section class="zettel"><h2>${s.titel}</h2></section>`);
  if (s.art === "rad") {
    z.append(el(`<p><b>${s.name}, das ist dein Auftrag.</b> Die Geheimschrift nennt einen Ort. Dreh die innere Scheibe im Uhrzeigersinn und lies von außen nach innen.</p>`), geheimschrift(s));
    const f = el(`<form autocomplete="off"><label for="ort">Dein Ort</label><input id="ort" type="text" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="go"><p class="meldung" role="status"></p><button class="knopf">Prüfen</button></form>`);
    f.onsubmit = (e) => {
      e.preventDefault();
      const w = norm($("input", f).value);
      if (!w) return $("input", f).focus();
      if (w !== norm(s.ort)) { $(".meldung", f).textContent = "Das stimmt noch nicht. Prüf die Schritte und jeden Buchstaben."; return; }
      document.activeElement?.blur();
      f.replaceWith(el(`<div class="richtig"><p class="fund">✓ ${s.ort}</p><p><b>Richtig!</b> Gebt dieses Wort auf dem iPhone mit dem Paket ein. Lauft erst los, wenn ihr beide Orte habt.</p></div>`));
    };
    z.append(f);
    return zeige(z);
  }
  const ablage = `${SPEICHER}-karte-${nr}`;
  let plaetze = leer(s);
  try { plaetze = JSON.parse(localStorage.getItem(ablage)) || plaetze; } catch {}
  z.append(el(`<div class="personen"><div class="person auf"><b>Deine Hinweise, ${s.name}</b>${s.text}</div></div>`),
    el(`<p>Erzähl den anderen, was du weißt. Hier kannst du für dich ausprobieren, was passt. Die gemeinsame Lösung kommt auf das iPhone mit dem Paket.</p>`),
    el(`<p><b>${s.frage}</b></p>`),
    brett(s, plaetze, () => { try { localStorage.setItem(ablage, JSON.stringify(plaetze)); } catch {} }));
  zeige(z);
}

function startAusLink() {
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return ""; }
}

async function los() {
  if (!globalThis.crypto?.subtle) return startbild("Bitte öffnet die Seite über https in Safari.");
  const karte = location.hash.match(/^#karte=(\d+)\.([\w-]+)$/);
  if (karte) return kartenseite(+karte[1], karte[2]);
  try { stand = { ...stand, ...JSON.parse(localStorage.getItem(SPEICHER) || "{}") }; } catch {}
  const worte = stand.worte;
  for (let i = 0; i < worte.length && i < PAKETE.length; i++)
    if (!(await oeffnen(i, worte[i]))) { stand.worte = worte.slice(0, i); stand.tipps = 0; stand.notiz = null; break; }
  setTimeout(ladeBilder, 1500);
  if (stufen.length) { kopf(); return raetsel(); }
  const f = startbild();
  $("input", f).value = startAusLink();
}
addEventListener("hashchange", () => location.reload());
los();
