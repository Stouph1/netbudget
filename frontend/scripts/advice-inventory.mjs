#!/usr/bin/env node
// Inventaire des conseils du Coach pour la revue annuelle.
//
//   node scripts/advice-inventory.mjs            → rapport lisible
//   node scripts/advice-inventory.mjs --json     → données brutes
//   node scripts/advice-inventory.mjs --on 2027-01-01
//
// Répond à trois questions : quels conseils l'app va MASQUER (validUntil
// dépassé à la date donnée), lesquels citent une année dans leur texte, et
// lesquels n'ont pas été relus depuis longtemps. Ne modifie rien.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const engine = readFileSync(join(root, "src/lib/adviceEngine.ts"), "utf8");
const fr = readFileSync(join(root, "src/i18n/locales/fr.ts"), "utf8");

const args = process.argv.slice(2);
const onIdx = args.indexOf("--on");
const on = onIdx >= 0 ? args[onIdx + 1] : new Date().toISOString().slice(0, 10);
const year = on.slice(0, 4);
const previousYear = String(Number(year) - (on.slice(5) < "07-01" ? 1 : 0));

// Textes français par carte : "adv.<id>.<champ>": "…"
const texts = new Map();
for (const m of fr.matchAll(/"adv\.([a-z0-9-]+)\.[^"]+":\s*"((?:[^"\\]|\\.)*)"/g)) {
  texts.set(m[1], (texts.get(m[1]) ?? "") + " " + m[2]);
}

// Une carte = un bloc qui commence par `    id: "…"` au niveau du catalogue.
const starts = [...engine.matchAll(/^ {4}id: "([^"]+)",$/gm)];
const cards = starts.map((m, i) => {
  const block = engine.slice(m.index, starts[i + 1]?.index ?? engine.length);
  const pick = (re) => block.match(re)?.[1];
  const countriesRaw = pick(/^ {4}countries: (\[[^\]]*\]|"all"),$/m);
  const text = texts.get(m[1]) ?? "";
  return {
    id: m[1],
    category: pick(/\bcategory: "([^"]+)"/) ?? "?",
    countries: countriesRaw ? countriesRaw.replace(/[\[\]" ]/g, "") : "FR",
    validUntil: pick(/\bvalidUntil: "([^"]+)"/) ?? null,
    lastVerified: pick(/\blastVerified: "([^"]+)"/) ?? null,
    yearMentions: (text.match(/\b20\d\d\b/g) ?? []).filter((y) => y <= previousYear && y >= "2024").length,
  };
});

const hidden = cards.filter((c) => c.validUntil && on > c.validUntil);
const dated = cards.filter((c) => c.yearMentions > 0);
const staleBefore = new Date(Date.parse(on) - 365 * 864e5).toISOString().slice(0, 10);
const stale = cards.filter((c) => c.lastVerified && c.lastVerified < staleBefore);

if (args.includes("--json")) {
  console.log(JSON.stringify({ on, cards, hidden: hidden.map((c) => c.id) }, null, 2));
  process.exit(0);
}

const by = (list, key) => {
  const out = {};
  for (const c of list) for (const k of String(c[key]).split(",")) out[k] = (out[k] ?? 0) + 1;
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
};
const line = (pairs) => pairs.map(([k, n]) => `${k} ${n}`).join(", ");

console.log(`Inventaire des conseils au ${on}`);
console.log(`${cards.length} conseils au catalogue (${line(by(cards, "countries"))})`);
console.log("");
console.log(`MASQUÉS par l'app à cette date (validUntil dépassé) : ${hidden.length}`);
console.log(`  par pays : ${line(by(hidden, "countries")) || "aucun"}`);
console.log(`  par thème : ${line(by(hidden, "category")) || "aucun"}`);
for (const c of hidden) console.log(`  - ${c.id}  [${c.countries}] ${c.category}, échéance ${c.validUntil}, ${c.lastVerified ? "relu le " + c.lastVerified : "jamais daté"}`);
console.log("");
console.log(`Citent ${previousYear} ou avant dans leur texte français : ${dated.length} conseils`);
console.log(`  dont sans échéance (restent affichés tels quels) : ${dated.filter((c) => !c.validUntil).length}`);
for (const c of dated.filter((c) => !c.validUntil)) console.log(`  - ${c.id}  [${c.countries}] ${c.category}, ${c.yearMentions} mention(s), ${c.lastVerified ? "relu le " + c.lastVerified : "jamais daté"}`);
console.log("");
console.log(`Relus il y a plus d'un an (avant le ${staleBefore}) : ${stale.length}`);
