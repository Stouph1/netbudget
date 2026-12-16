import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOGS } from "../i18n";
import { resolveAdviceText } from "../types/advice";
import { FIGURES, applyFigures, currentFigure, sanitizeFigures, setLiveFigures } from "./figures";

const LANGS = Object.keys(CATALOGS) as (keyof typeof CATALOGS)[];

// Toutes les écritures possibles d'un nombre dans les catalogues.
function spellings(n: number): string[] {
  const [int, dec] = n.toFixed(2).split(".");
  const out: string[] = [];
  for (const d of [",", "."]) {
    for (const th of [" ", " ", " ", ",", ".", ""]) {
      if (th !== d) out.push(int.replace(/\B(?=(\d{3})+(?!\d))/g, th) + d + dec);
    }
  }
  return out;
}

afterEach(() => setLiveFigures(null));

describe("table des montants officiels", () => {
  it("chaque montant est bien écrit dans les huit langues de ses cartes", () => {
    for (const [id, fig] of Object.entries(FIGURES)) {
      for (const card of fig.cards) {
        for (const lang of LANGS) {
          const text = Object.entries(CATALOGS[lang])
            .filter(([key]) => key.startsWith(`adv.${card}.`))
            .map(([, value]) => value)
            .join(" ");
          const found = spellings(fig.inText).some((s) => text.includes(s));
          expect(`${id}/${card}/${lang}: ${found}`).toBe(`${id}/${card}/${lang}: true`);
        }
      }
    }
  });

  it("aucune autre carte ne cite ce montant sans être déclarée", () => {
    for (const [id, fig] of Object.entries(FIGURES)) {
      const cards = new Set<string>();
      for (const [key, value] of Object.entries(CATALOGS.fr)) {
        if (key.startsWith("adv.") && spellings(fig.inText).some((s) => value.includes(s))) {
          cards.add(key.split(".")[1]);
        }
      }
      expect([id, [...cards].sort()]).toEqual([id, [...fig.cards].sort()]);
    }
  });

  it("la table publiée sur le site est la même que celle de l'app", () => {
    const published = readFileSync(join(__dirname, "../../../website/public/figures.json"), "utf8");
    const bundled = readFileSync(join(__dirname, "figures.json"), "utf8");
    expect(JSON.parse(published)).toEqual(JSON.parse(bundled));
  });
});

describe("mise à jour d'un montant à l'affichage", () => {
  it("ne touche à rien tant que le montant n'a pas changé", () => {
    const text = CATALOGS.fr["adv.hand-aah.body"];
    expect(applyFigures(text, "hand-aah")).toBe(text);
  });

  it("corrige le montant dans le format de chaque langue", () => {
    setLiveFigures({ aah: { value: 1060.5, asOf: "2027-04" } });
    expect(resolveAdviceText("adv.hand-aah.fig.0.value", (k) => CATALOGS.fr[k])).toBe("1 060,50 €/mois");
    expect(resolveAdviceText("adv.hand-aah.fig.0.value", (k) => CATALOGS.en[k])).toBe("€1,060.50/month");
    for (const lang of LANGS) {
      const body = resolveAdviceText("adv.hand-aah.body", (k) => CATALOGS[lang][k]);
      expect(spellings(1041.59).some((s) => body.includes(s))).toBe(false);
      expect(spellings(1060.5).some((s) => body.includes(s))).toBe(true);
    }
  });

  it("ne corrige que les cartes déclarées", () => {
    setLiveFigures({ ajpp: { value: 70, asOf: "2027-04" } });
    expect(applyFigures("jusqu'à 66,64 € par jour", "hand-aah")).toBe("jusqu'à 66,64 € par jour");
    expect(applyFigures("jusqu'à 66,64 € par jour", "hand-ajpp")).toBe("jusqu'à 70,00 € par jour");
  });

  it("laisse un nombre plus long qui contient le montant", () => {
    setLiveFigures({ ajpp: { value: 70, asOf: "2027-04" } });
    expect(applyFigures("soit 1 066,64 € et 66,645", "hand-ajpp")).toBe("soit 1 066,64 € et 66,645");
  });

  it("ignore une table publiée plus ancienne que celle de l'app", () => {
    setLiveFigures({ aah: { value: 1000, asOf: "2025-04" } });
    expect(currentFigure("aah")?.value).toBe(FIGURES.aah.value);
  });
});

describe("garde-fou sur la table reçue du réseau", () => {
  it("garde un montant plausible", () => {
    expect(sanitizeFigures({ aah: { value: 1060.5, asOf: "2027-04" } })).toEqual({
      aah: { value: 1060.5, asOf: "2027-04" },
    });
  });
  it("rejette un montant absurde, un identifiant inconnu ou une date mal écrite", () => {
    expect(sanitizeFigures({ aah: { value: 104159, asOf: "2027-04" } })).toEqual({});
    expect(sanitizeFigures({ aah: { value: "1060", asOf: "2027-04" } })).toEqual({});
    expect(sanitizeFigures({ inconnu: { value: 10, asOf: "2027-04" } })).toEqual({});
    expect(sanitizeFigures({ aah: { value: 1060, asOf: "avril 2027" } })).toEqual({});
    expect(sanitizeFigures(null)).toEqual({});
  });
});
