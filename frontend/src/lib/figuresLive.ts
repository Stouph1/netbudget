// Rafraîchissement des montants officiels, sans dire à personne qui l'on est.
//
// Même contrat que inflationLive.ts : l'app télécharge LA TABLE, entière, un
// fichier statique identique pour tout le monde, sans paramètre ni en-tête
// d'identification. Le serveur ne peut rien déduire de la situation de qui
// appelle (handicap, enfants…) : le tri se fait sur l'appareil.
//
// On n'attend jamais le réseau pour afficher, l'échec est silencieux, et on
// ne rafraîchit qu'une fois par semaine.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { sanitizeFigures, setLiveFigures, type LiveFigures } from "./figures";

const KEY = "netbudget:figures";
const URL = "https://www.netbudget.app/figures.json";
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 12000;

type Cached = { fetchedAt: string; figures: LiveFigures };

async function readCache(): Promise<Cached | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Cached>;
    if (typeof parsed.fetchedAt !== "string") return null;
    return { fetchedAt: parsed.fetchedAt, figures: sanitizeFigures(parsed.figures) };
  } catch {
    return null;
  }
}

async function fetchFigures(): Promise<LiveFigures | null> {
  try {
    const res = await fetch(URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return null;
    const body = (await res.json()) as { figures?: unknown };
    const figures = sanitizeFigures(body.figures);
    return Object.keys(figures).length ? figures : null;
  } catch {
    return null;
  }
}

/** À appeler une fois au démarrage. Ne rejette jamais. */
export async function loadFigures(now: Date = new Date()): Promise<void> {
  const cached = await readCache();
  if (cached && Object.keys(cached.figures).length) setLiveFigures(cached.figures);

  const age = cached ? now.getTime() - Date.parse(cached.fetchedAt) : Infinity;
  if (Number.isFinite(age) && age < REFRESH_AFTER_MS) return;

  const figures = await fetchFigures();
  if (!figures) return;

  setLiveFigures(figures);
  try {
    await AsyncStorage.setItem(
      KEY,
      JSON.stringify({ fetchedAt: now.toISOString(), figures } satisfies Cached),
    );
  } catch {
    // Le rafraîchissement repartira au prochain lancement.
  }
}
