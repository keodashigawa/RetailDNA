/**
 * Synthetic demo world for the static GitHub Pages build (VITE_DEMO=1).
 *
 * Everything here is GENERATED from a fixed seed: outlets, products, reps, shipments, forecasts and metrics are
 * invented and have no relation to the case data. Nothing from xcelerate-metrix-case/, artifacts/ or submission/
 * is read or bundled. Shapes follow src/types/api.ts so the real UI renders unchanged.
 */
import type { Risk } from "@/types/api";

/* ---------- deterministic RNG ---------- */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261214);
const normal = () => {
  const u = Math.max(rnd(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
};
const logn = (sigma: number) => Math.exp(sigma * normal());
const pickW = <T,>(items: [T, number][]): T => {
  const tot = items.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * tot;
  for (const [v, w] of items) {
    r -= w;
    if (r <= 0) return v;
  }
  return items[items.length - 1][0];
};
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const r0 = (x: number) => Math.round(x);

/* ---------- calendar ---------- */
export const MONTHS = ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
const SEASON = [1.18, 0.9, 0.92, 0.97, 1.0, 1.04, 1.08, 1.1, 1.05, 1.0, 0.98, 1.02];

/* ---------- dictionaries (invented) ---------- */
export const GROUPS = ["Снеки", "Напитки", "Шоколад", "Импульс", "Бакалея"];
const SKU_NAMES: Record<string, string[]> = {
  Снеки: ["Чипсы картофельные 90 г", "Сухарики ржаные 60 г", "Попкорн солёный 100 г", "Арахис жареный 50 г", "Крекер сырный 120 г", "Семечки 150 г"],
  Напитки: ["Вода питьевая 0,5 л", "Сок яблочный 1 л", "Лимонад 1,5 л", "Холодный чай 0,5 л", "Морс клюквенный 1 л", "Квас 1,5 л"],
  Шоколад: ["Шоколад молочный 90 г", "Шоколад горький 100 г", "Шоколад с орехом 200 г", "Батончик нуга 50 г", "Конфеты ассорти 250 г", "Шоколад белый 90 г"],
  Импульс: ["Жевательная резинка мята", "Леденцы лимонные", "Мармелад 70 г", "Вафли 40 г", "Драже фруктовое", "Печенье-сэндвич 36 г"],
  Бакалея: ["Макароны 400 г", "Рис 800 г", "Гречка 900 г", "Мука 2 кг", "Сахар 1 кг", "Овсяные хлопья 500 г"],
};
const PRICE: Record<string, [number, number]> = { Снеки: [220, 650], Напитки: [160, 900], Шоколад: [380, 1900], Импульс: [90, 420], Бакалея: [350, 1400] };
const TYPES: [string, number, number][] = [
  // type, share, scale
  ["сеть", 0.06, 7],
  ["супермаркет", 0.14, 3],
  ["минимаркет", 0.4, 1],
  ["киоск", 0.25, 0.45],
  ["АЗС", 0.15, 0.7],
];
export const DISTRICTS = ["Район 1", "Район 2", "Район 3", "Район 4", "Район 5", "Район 6"];
export const LOCALITIES = ["город", "пригород", "село"];
const LETTERS = "АБВГДЕЖИКЛМН";

export interface Sku {
  sku_id: string;
  name: string;
  group: string;
  price_kzt: number;
  weight_kg: number;
  min_pack: number;
  pop: number;
}
export interface Rep {
  rep_id: string;
  rep_name: string;
  supervisor_id: string;
}
export interface Outlet {
  outlet_id: string;
  type: string;
  district: string;
  locality: string;
  area_m2: number | null;
  checkouts: number | null;
  is_key_account: boolean;
  opened_at: string | null;
  is_new: boolean;
  rep: Rep;
  scale: number;
  aff: Record<string, number>;
  firstMonth: number;
}
export type PairState = "stocked" | "dns" | "verify" | "eligible" | "validation";
export interface Pair {
  o: Outlet;
  s: Sku;
  state: PairState;
  /** stocked: monthly history (units); others: zeros */
  hist: number[];
  n_shipments: number;
  last_shipment: string | null;
  interval_days: number | null;
  /** forecast for non-stocked pairs */
  units: number;
  p_pack: number;
  ev: number;
  risk: Risk;
  category: string;
}

/* ---------- generation ---------- */
export const SKUS: Sku[] = [];
GROUPS.forEach((g, gi) =>
  SKU_NAMES[g].forEach((name, i) => {
    const [lo, hi] = PRICE[g];
    const price = Math.round((lo + (hi - lo) * rnd()) / 10) * 10;
    SKUS.push({
      sku_id: `P${String(gi * 6 + i + 1).padStart(2, "0")}`,
      name,
      group: g,
      price_kzt: price,
      weight_kg: r2(g === "Бакалея" ? 0.4 + rnd() * 1.6 : 0.04 + rnd() * 0.5),
      min_pack: pickW<number>([[6, 3], [12, 4], [24, 2]]),
      pop: logn(0.55),
    });
  }),
);

export const REPS: Rep[] = Array.from({ length: 12 }, (_, i) => ({
  rep_id: `R${String(i + 1).padStart(2, "0")}`,
  rep_name: `Агент ${LETTERS[i]}`,
  supervisor_id: `SV${Math.floor(i / 4) + 1}`,
}));
export const SUPERVISORS = ["SV1", "SV2", "SV3"];

const N_OUT = 360;
export const OUTLETS: Outlet[] = Array.from({ length: N_OUT }, (_, i) => {
  const t = pickW(TYPES.map(([n, w]) => [n, w] as [string, number]));
  const scale = TYPES.find((x) => x[0] === t)![2] * logn(0.45);
  const isNew = rnd() < 0.05;
  const firstMonth = isNew ? 10 + Math.floor(rnd() * 2) : rnd() < 0.08 ? Math.floor(rnd() * 8) : 0;
  const rep = REPS[Math.floor(i / (N_OUT / REPS.length))];
  const aff: Record<string, number> = {};
  GROUPS.forEach((g) => (aff[g] = logn(0.5) * (t === "АЗС" && g === "Бакалея" ? 0.3 : 1)));
  return {
    outlet_id: `T${String(i + 1).padStart(4, "0")}`,
    type: t,
    district: DISTRICTS[Math.floor(i / (N_OUT / DISTRICTS.length))],
    locality: pickW<string>([["город", 6], ["пригород", 3], ["село", 2]]),
    area_m2: t === "киоск" ? null : r0((t === "сеть" ? 900 : t === "супермаркет" ? 400 : t === "АЗС" ? 60 : 90) * logn(0.3)),
    checkouts: t === "сеть" ? 4 + Math.floor(rnd() * 8) : t === "супермаркет" ? 2 + Math.floor(rnd() * 3) : 1,
    is_key_account: t === "сеть",
    opened_at: isNew ? `${MONTHS[firstMonth]}-0${1 + Math.floor(rnd() * 8)}` : null,
    is_new: isNew,
    rep,
    scale,
    aff,
    firstMonth,
  };
});

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export function riskOf(p: number): Risk {
  return p >= 0.8 ? "low" : p >= 0.6 ? "medium" : "high";
}

export const PAIRS: Pair[] = [];
for (const o of OUTLETS) {
  for (const s of SKUS) {
    const d = 4.5 * o.scale * s.pop * o.aff[s.group] * (0.85 + 0.3 * rnd());
    const pStock = sigmoid(Math.log(d) - 0.6 + (o.is_key_account ? 1.5 : 0));
    const stocked = !o.is_new && rnd() < pStock;
    const hist = MONTHS.map(() => 0);
    let state: PairState = "eligible";
    let n_shipments = 0;
    let last: string | null = null;
    let interval: number | null = null;
    if (stocked) {
      state = "stocked";
      const start = Math.max(o.firstMonth, rnd() < 0.12 ? Math.floor(rnd() * 9) : 0);
      const roll = rnd();
      const stopAt = roll < 0.03 ? 6 + Math.floor(rnd() * 3) : 12; // stopped ordering -> do not sell
      if (stopAt < 12) state = "dns";
      else if (roll < 0.05) state = "verify";
      for (let m = start; m < stopAt; m++) {
        const skip = rnd() < (d < 3 ? 0.2 : 0.05);
        hist[m] = skip ? 0 : r2(d * SEASON[m] * logn(0.22));
      }
      if (state === "verify") hist[11] = 0;
      const active = hist.filter((v) => v > 0).length;
      n_shipments = active * (d > 40 ? 4 : d > 10 ? 2 : 1);
      const lastIdx = hist.map((v, i) => (v > 0 ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
      last = lastIdx >= 0 ? `${MONTHS[lastIdx]}-${String(10 + Math.floor(rnd() * 18)).padStart(2, "0")}` : null;
      interval = active ? r0(30 / (d > 40 ? 4 : d > 10 ? 2 : 1) * (0.8 + 0.4 * rnd())) : null;
      if (!active) state = "dns";
    } else if (!o.is_new && rnd() < 0.03) {
      state = "validation";
    }
    const units = r2(d * 0.72 * (o.is_new ? 0.8 : 1));
    const p = Math.min(0.995, Math.max(0.03, sigmoid(1.5 * Math.log((2 * units) / s.min_pack) + 0.2)));
    const amount = units * s.price_kzt;
    const ev = r0(p * 2 * amount * 0.35 - (1 - p) * s.min_pack * s.price_kzt);
    PAIRS.push({ o, s, state, hist, n_shipments, last_shipment: last, interval_days: interval, units, p_pack: Math.round(p * 1000) / 1000, ev, risk: riskOf(p), category: "" });
  }
}

/* ---------- categories per SKU (KA = key accounts, others A–D by quantile of potential) ---------- */
export const CAT_LABEL: Record<string, string> = {
  KA: "Ключевые клиенты (сети)",
  A: "Высокий потенциал",
  B: "Выше среднего",
  C: "Средний потенциал",
  D: "Низкий потенциал",
};
export const CAT_DESC: Record<string, string> = {
  KA: "Сетевые точки, решения по ассортименту принимаются централизованно.",
  A: "Крупные точки с сильной долей группы — ожидаемые отгрузки выше всех.",
  B: "Точки с устойчивым спросом на группу выше медианы.",
  C: "Типичные точки; спрос близок к медиане.",
  D: "Небольшие точки или слабая доля группы; ставить осторожно.",
};
export const pairsBySku = new Map<string, Pair[]>();
export const pairsByOutlet = new Map<string, Pair[]>();
for (const p of PAIRS) {
  (pairsBySku.get(p.s.sku_id) ?? pairsBySku.set(p.s.sku_id, []).get(p.s.sku_id)!).push(p);
  (pairsByOutlet.get(p.o.outlet_id) ?? pairsByOutlet.set(p.o.outlet_id, []).get(p.o.outlet_id)!).push(p);
}
export const potential = (p: Pair) => (p.state === "stocked" || p.state === "verify" ? avg3(p.hist) : p.units);
for (const list of pairsBySku.values()) {
  const rest = list.filter((p) => !p.o.is_key_account).sort((a, b) => potential(b) - potential(a));
  rest.forEach((p, i) => {
    const q = i / rest.length;
    p.category = q < 0.15 ? "A" : q < 0.4 ? "B" : q < 0.7 ? "C" : "D";
  });
  list.filter((p) => p.o.is_key_account).forEach((p) => (p.category = "KA"));
}

export function avg3(h: number[]): number {
  return r2((h[9] + h[10] + h[11]) / 3);
}
export const outletById = new Map(OUTLETS.map((o) => [o.outlet_id, o]));
export const skuById = new Map(SKUS.map((s) => [s.sku_id, s]));
export const repById = new Map(REPS.map((r) => [r.rep_id, r]));

/* ---------- per-rep plan: ≤ 15 new placements by expected value ---------- */
export const isCandidate = (p: Pair) => p.state === "eligible" && p.p_pack >= 0.5 && p.ev > 0;
export const NEW_BY_REP = new Map<string, Pair[]>();
export const CAND_BY_REP = new Map<string, Pair[]>();
for (const r of REPS) {
  const cands = PAIRS.filter((p) => p.o.rep.rep_id === r.rep_id && isCandidate(p)).sort((a, b) => b.ev - a.ev);
  NEW_BY_REP.set(r.rep_id, cands.slice(0, 15));
  CAND_BY_REP.set(r.rep_id, cands.slice(15, 30));
}
export const NEW_SET = new Set([...NEW_BY_REP.values()].flat());
