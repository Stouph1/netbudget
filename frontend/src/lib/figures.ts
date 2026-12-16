// Montants officiels cités dans les conseils, tenus dans UNE table.
//
// LE PROBLÈME. Un montant revalorisé (AAH, AEEH…) est écrit en toutes lettres
// dans huit catalogues de traduction. Le corriger demandait huit retouches et
// une nouvelle version de l'app ; entre-temps, les versions installées
// affichaient l'ancien chiffre.
//
// LA RÈGLE. `inText` est le nombre tel qu'il est écrit dans les catalogues ;
// `value` est le montant en vigueur. Tant qu'ils sont égaux, rien ne se passe.
// Quand `value` change, le texte est corrigé à l'affichage, dans le format de
// nombre de la langue. On ne touche donc plus aux catalogues pour un chiffre.
//
// `value` vient de la table embarquée, ou de la table publiée sur le site si
// elle est plus récente (voir figuresLive.ts). Un test vérifie que chaque
// `inText` figure bien dans les huit langues des cartes déclarées : sans lui,
// une retouche de texte casserait le remplacement en silence.

import table from "./figures.json";

export type Figure = {
  label: string;
  /** Nombre écrit dans les catalogues de traduction. */
  inText: number;
  /** Montant en vigueur. */
  value: number;
  /** Mois d'entrée en vigueur, "AAAA-MM". */
  asOf: string;
  /** Cartes dont le texte cite ce montant. */
  cards: string[];
};

export const FIGURES: Record<string, Figure> = table.figures;

export type LiveFigures = Record<string, { value: number; asOf: string }>;

let live: LiveFigures | null = null;

/** Posée par figuresLive.ts. `null` : on s'en tient à la table embarquée. */
export function setLiveFigures(next: LiveFigures | null): void {
  live = next;
}

/** Montant en vigueur : la table publiée si elle est plus récente. */
export function currentFigure(id: string): { value: number; asOf: string } | null {
  const base = FIGURES[id];
  if (!base) return null;
  const fresh = live?.[id];
  return fresh && fresh.asOf > base.asOf ? fresh : { value: base.value, asOf: base.asOf };
}

/**
 * Garde-fou sur ce qui arrive du réseau.
 *
 * Une revalorisation bouge un montant de quelques pour cent. Un écart du
 * simple au double signale une erreur d'unité ou de saisie : on garde alors
 * le chiffre embarqué plutôt que d'afficher un montant absurde à quelqu'un
 * qui compte dessus.
 */
export function sanitizeFigures(raw: unknown): LiveFigures {
  const out: LiveFigures = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    const base = FIGURES[id];
    if (!base || typeof entry !== "object" || entry === null) continue;
    const { value, asOf } = entry as Record<string, unknown>;
    if (
      typeof value === "number" &&
      Number.isFinite(value) &&
      value > base.value / 2 &&
      value < base.value * 2 &&
      typeof asOf === "string" &&
      /^\d{4}-\d{2}$/.test(asOf)
    ) {
      out[id] = { value, asOf };
    }
  }
  return out;
}

// Séparateurs de milliers rencontrés dans les catalogues ("" : aucun).
const THOUSANDS = [" ", " ", " ", ",", ".", ""];
const DECIMALS = [",", "."];
const SEPARATORS = THOUSANDS.filter((c) => c !== "");

function format(n: number, thousands: string, decimal: string): string {
  const [int, dec] = n.toFixed(2).split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, thousands) + decimal + dec;
}

const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";

/** Remplace `from` par `to`, sauf s'il est collé à d'autres chiffres. */
function replaceNumber(text: string, from: string, to: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const i = text.indexOf(from, at);
    if (i < 0) return out + text.slice(at);
    const before = text[i - 1];
    const after = text[i + from.length];
    // « 21 041,59 » ou « 1 041,595 » ne sont pas notre montant.
    const glued =
      isDigit(before) ||
      isDigit(after) ||
      (before !== undefined && SEPARATORS.includes(before) && isDigit(text[i - 2]));
    out += text.slice(at, i) + (glued ? from : to);
    at = i + from.length;
  }
}

/**
 * Met à jour, dans un texte de conseil, les montants dont la valeur a changé.
 *
 * `cardId` borne le remplacement aux cartes déclarées : « 66,64 » ailleurs
 * dans le catalogue n'est pas forcément l'AJPP.
 */
export function applyFigures(text: string, cardId: string): string {
  let out = text;
  for (const [id, fig] of Object.entries(FIGURES)) {
    if (!fig.cards.includes(cardId)) continue;
    const now = currentFigure(id);
    if (!now || now.value === fig.inText) continue;
    for (const decimal of DECIMALS) {
      for (const thousands of THOUSANDS) {
        if (thousands === decimal) continue;
        const from = format(fig.inText, thousands, decimal);
        if (out.includes(from)) out = replaceNumber(out, from, format(now.value, thousands, decimal));
      }
    }
  }
  return out;
}
