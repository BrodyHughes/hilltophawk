"use client";

import { useEffect, useMemo, useState } from "react";
import styles from "./bracket.module.css";

type Seeding = "seeded" | "listed" | "random";

type Saved = {
  title: string;
  text: string;
  seeding: Seeding;
  // Bracket slots in play order: entrant index into `names`, or null for a bye.
  slots: (number | null)[] | null;
  names: string[];
  picks: Record<string, number>;
};

const STORAGE_KEY = "hth-bracket";
const MAX_ENTRANTS = 64;

const SAMPLE = [
  "Ozark Mountain Daredevils",
  "Gas station fried chicken",
  "The Buffalo River",
  "Walmart Museum",
  "Crystal Bridges",
  "Eureka Springs",
  "Tontitown Grape Festival",
  "Hogs fans calling it in",
].join("\n");

const EMPTY: Saved = { title: "", text: "", seeding: "seeded", slots: null, names: [], picks: {} };

/** Standard tournament order for a bracket of `size`: 1 v 16, 8 v 9, ... */
function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildSlots(count: number, seeding: Seeding): (number | null)[] {
  let size = 2;
  while (size < count) size *= 2;
  if (seeding === "seeded") {
    return seedOrder(size).map((s) => (s <= count ? s - 1 : null));
  }
  // Listed / random: fill in order, but spread byes so no two meet each other.
  const ids = Array.from({ length: count }, (_, i) => i);
  const order = seeding === "random" ? shuffle(ids) : ids;
  const byes = size - count;
  const slots: (number | null)[] = [];
  let k = 0;
  for (let m = 0; m < size / 2; m++) {
    slots.push(order[k++] ?? null);
    slots.push(m < byes ? null : (order[k++] ?? null));
  }
  return slots;
}

function roundName(round: number, rounds: number): string {
  const left = rounds - round;
  if (left === 1) return "Final";
  if (left === 2) return "Semifinals";
  if (left === 3) return "Quarterfinals";
  return `Round of ${2 ** left}`;
}

type Match = { key: string; a: number | null; b: number | null; winner: number | null; bye: boolean };

function resolve(slots: (number | null)[], picks: Record<string, number>): Match[][] {
  const rounds: Match[][] = [];
  let entrants = slots;
  let r = 0;
  while (entrants.length > 1) {
    const matches: Match[] = [];
    for (let m = 0; m < entrants.length / 2; m++) {
      const a = entrants[2 * m];
      const b = entrants[2 * m + 1];
      const key = `${r}-${m}`;
      // A bye only exists in the first round; later empty spots are undecided.
      const bye = r === 0 && (a === null) !== (b === null);
      let winner: number | null = null;
      if (bye) winner = a ?? b;
      else if (a !== null && b !== null && (picks[key] === a || picks[key] === b)) winner = picks[key];
      matches.push({ key, a, b, winner, bye });
    }
    rounds.push(matches);
    entrants = matches.map((x) => x.winner);
    r++;
  }
  return rounds;
}

export function BracketGenerator() {
  const [state, setState] = useState<Saved>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);

  // Restore the last bracket on this device (light convenience only).
  useEffect(() => {
    let saved: Saved | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) saved = { ...EMPTY, ...JSON.parse(raw) };
    } catch {}
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore after hydration
    if (saved) setState(saved);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state, loaded]);

  const lines = useMemo(
    () => state.text.split("\n").map((l) => l.trim()).filter(Boolean),
    [state.text],
  );
  const tooMany = lines.length > MAX_ENTRANTS;
  const canBuild = lines.length >= 2 && !tooMany;

  const rounds = useMemo(
    () => (state.slots ? resolve(state.slots, state.picks) : []),
    [state.slots, state.picks],
  );
  const champion = rounds.length ? rounds[rounds.length - 1][0].winner : null;

  const patch = (p: Partial<Saved>) => setState((s) => ({ ...s, ...p }));

  const generate = () => {
    if (!canBuild) return;
    patch({ names: lines, slots: buildSlots(lines.length, state.seeding), picks: {} });
  };

  const pick = (match: Match, id: number | null) => {
    if (id === null || match.bye || match.a === null || match.b === null) return;
    setState((s) => {
      const picks = { ...s.picks };
      if (picks[match.key] === id) delete picks[match.key];
      else picks[match.key] = id;
      return { ...s, picks };
    });
  };

  const seedLabel = (id: number) => (state.seeding === "random" ? "" : String(id + 1));

  const copyText = async () => {
    const out: string[] = [state.title || "Bracket", ""];
    rounds.forEach((matches, r) => {
      out.push(roundName(r, rounds.length).toUpperCase());
      matches.forEach((m) => {
        if (m.bye) return;
        const n = (id: number | null) => (id === null ? "TBD" : state.names[id]);
        const w = m.winner === null ? "" : `  → ${n(m.winner)}`;
        out.push(`${n(m.a)} vs ${n(m.b)}${w}`);
      });
      out.push("");
    });
    if (champion !== null) out.push(`CHAMPION: ${state.names[champion]}`);
    out.push("", "hilltophawk.online");
    try {
      await navigator.clipboard.writeText(out.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const decided = rounds.flat().filter((m) => !m.bye && m.winner !== null).length;
  const total = rounds.flat().filter((m) => !m.bye).length;

  return (
    <div className={styles.root}>
      <div className="kicker" style={{ marginTop: 28, fontSize: 11, letterSpacing: ".13em", color: "var(--gold)" }}>
        HTH Tools &middot; Unlisted
      </div>
      <h1 className={styles.title}>{state.title.trim() || "Bracket Generator"}</h1>
      <p className={styles.dek}>
        Drop in the contenders, pick a seeding, and settle it one matchup at a time. Nothing leaves your browser.
      </p>

      <section className={styles.setup} aria-label="Bracket setup">
        <label className={styles.field}>
          <span className="eyebrow">Bracket name</span>
          <input
            className={styles.input}
            value={state.title}
            maxLength={80}
            placeholder="Best Thing in Northwest Arkansas"
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>

        <label className={styles.field}>
          <span className={styles.fieldHead}>
            <span className="eyebrow">Contenders, one per line{state.seeding === "seeded" ? " (top seed first)" : ""}</span>
            <span className={`mono-note ${tooMany ? styles.warn : ""}`}>
              {lines.length}/{MAX_ENTRANTS}
            </span>
          </span>
          <textarea
            className={`${styles.input} ${styles.textarea}`}
            value={state.text}
            rows={8}
            placeholder={SAMPLE}
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>

        <div className={styles.controls}>
          <div className={styles.segmented} role="radiogroup" aria-label="Seeding">
            {(
              [
                ["seeded", "Seeded"],
                ["listed", "As listed"],
                ["random", "Random draw"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={state.seeding === value}
                className={state.seeding === value ? styles.segOn : styles.seg}
                onClick={() => patch({ seeding: value })}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={styles.actions}>
            {!state.text && (
              <button type="button" className={styles.ghost} onClick={() => patch({ text: SAMPLE })}>
                Load sample
              </button>
            )}
            <button type="button" className={styles.primary} onClick={generate} disabled={!canBuild}>
              {state.slots ? "Rebuild bracket" : "Build bracket"}
            </button>
          </div>
        </div>
        {tooMany && <p className={styles.warnText}>Max {MAX_ENTRANTS} contenders. Trim a few.</p>}
      </section>

      {rounds.length > 0 && (
        <section aria-label="Bracket">
          <div className={styles.barRow}>
            <span className={styles.stamp}>
              {decided}/{total} matchups decided &middot; click a name to advance it, click again to undo
            </span>
            <div className={styles.actions}>
              <button type="button" className={styles.ghost} onClick={() => patch({ picks: {} })} disabled={!decided}>
                Clear picks
              </button>
              <button type="button" className={styles.ghost} onClick={copyText}>
                {copied ? "Copied" : "Copy as text"}
              </button>
              <button type="button" className={styles.ghost} onClick={() => window.print()}>
                Print
              </button>
            </div>
          </div>

          <div className={`drag-row ${styles.bracket}`} style={{ cursor: "auto" }}>
            {rounds.map((matches, r) => (
              <div key={r} className={styles.round}>
                <div className={styles.roundName}>{roundName(r, rounds.length)}</div>
                <div className={styles.matches}>
                  {matches.map((m) => (
                    <div key={m.key} className={`${styles.match} ${m.bye ? styles.byeMatch : ""}`}>
                      {[m.a, m.b].map((id, i) => {
                        const won = m.winner !== null && m.winner === id;
                        const lost = m.winner !== null && id !== null && m.winner !== id;
                        const clickable = !m.bye && m.a !== null && m.b !== null;
                        return (
                          <button
                            key={i}
                            type="button"
                            disabled={!clickable}
                            aria-pressed={clickable ? won : undefined}
                            className={`${styles.slot} ${won ? styles.won : ""} ${lost ? styles.lost : ""}`}
                            onClick={() => pick(m, id)}
                          >
                            {id === null ? (
                              <span className={styles.empty}>{r === 0 ? "Bye" : "TBD"}</span>
                            ) : (
                              <>
                                {seedLabel(id) && <span className={styles.seed}>{seedLabel(id)}</span>}
                                <span className={styles.name}>{state.names[id]}</span>
                              </>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div className={styles.round}>
              <div className={styles.roundName}>Champion</div>
              <div className={styles.matches}>
                <div className={`${styles.champ} ${champion !== null ? styles.champOn : ""}`}>
                  {champion !== null ? (
                    <>
                      <span className={styles.champLabel}>hth* certified</span>
                      <span className={styles.champName}>{state.names[champion]}</span>
                    </>
                  ) : (
                    <span className={styles.empty}>TBD</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
