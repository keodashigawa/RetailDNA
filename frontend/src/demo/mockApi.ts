/**
 * In-browser stand-in for the FastAPI backend, used ONLY by the static demo build (VITE_DEMO=1, GitHub Pages).
 * Answers every /api path the UI calls with responses shaped like the real contract, computed from the
 * synthetic world in ./world.ts. No case data is involved.
 */
import type {
  DnaPoint,
  Forecast,
  ModelBreakdown,
  ModelReport,
  OutletDetail,
  OutletFilters,
  OutletProduct,
  OutletRow,
  Overview,
  Paged,
  PlanRow,
  ProductCategory,
  ProductDetail,
  ProductRow,
  ProductStatus,
  Recommendation,
  RepDetail,
  RepRow,
  RiskResponse,
  SegmentsResponse,
  SimulateRequest,
  SimulateResponse,
  SupervisorDetail,
  SupervisorRow,
} from "@/types/api";
import type {
  CommercialBlock,
  CommercialIndex,
  DnsQualityData,
  DnsStats,
  FrontierData,
  FrontierPoint,
  IntervalsQualityData,
  OptimizeData,
  OptimizeRequest,
  OptimizeRow,
  ReplayData,
  SeasonData,
} from "@/types/commercial";
import {
  CAND_BY_REP,
  CAT_DESC,
  CAT_LABEL,
  DISTRICTS,
  GROUPS,
  LOCALITIES,
  MONTHS,
  NEW_BY_REP,
  NEW_SET,
  OUTLETS,
  PAIRS,
  REPS,
  SKUS,
  SUPERVISORS,
  avg3,
  isCandidate,
  outletById,
  pairsByOutlet,
  pairsBySku,
  potential,
  r0,
  r2,
  repById,
  skuById,
  type Outlet,
  type Pair,
  type Sku,
} from "./world";

export class MockHttpError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail);
  }
}
const notFound = (what: string) => new MockHttpError(404, `${what} не найден (демо-данные)`);
const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ");
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const quant = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const SYN = "Демо-версия: синтетические данные, сгенерированные в браузере; не данные кейса и не результаты модели.";

/* ---------- row builders ---------- */
const isCurrent = (p: Pair) => p.state === "stocked" || p.state === "verify";
const outletAgg = new Map<string, { units: number; amount: number; kg: number; n: number; top: string | null }>();
for (const o of OUTLETS) {
  const cur = (pairsByOutlet.get(o.outlet_id) ?? []).filter(isCurrent);
  const byG: Record<string, number> = {};
  let units = 0, amount = 0, kg = 0;
  for (const p of cur) {
    const u = avg3(p.hist);
    units += u;
    amount += u * p.s.price_kzt;
    kg += u * p.s.weight_kg;
    byG[p.s.group] = (byG[p.s.group] ?? 0) + u * p.s.price_kzt;
  }
  const top = Object.entries(byG).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  outletAgg.set(o.outlet_id, { units: r2(units), amount: r2(amount), kg: r2(kg), n: cur.length, top });
}

function outletRow(o: Outlet): OutletRow {
  const a = outletAgg.get(o.outlet_id)!;
  const pairs = pairsByOutlet.get(o.outlet_id) ?? [];
  const recs = pairs.filter((p) => NEW_SET.has(p));
  return {
    outlet_id: o.outlet_id,
    type: o.type,
    district: o.district,
    locality: o.locality,
    area_m2: o.area_m2,
    checkouts: o.checkouts,
    is_key_account: o.is_key_account,
    opened_at: o.opened_at,
    is_new: o.is_new,
    rep_id: o.rep.rep_id,
    rep_name: o.rep.rep_name,
    supervisor_id: o.rep.supervisor_id,
    n_skus: a.n,
    units_month: a.units,
    amount_month: a.amount,
    kg_month: a.kg,
    top_group: a.top,
    potential_amount: r2(sum(recs.map((p) => p.units * p.s.price_kzt))),
    n_opportunities: recs.length,
    n_dns: pairs.filter((p) => p.state === "dns").length,
  };
}

const typeMedian = new Map<string, number>();
for (const t of new Set(OUTLETS.map((o) => o.type))) typeMedian.set(t, median(OUTLETS.filter((o) => o.type === t).map((o) => outletAgg.get(o.outlet_id)!.units)));

function quantiles(units: number) {
  return { p10_units: r2(units * 0.42), p50_units: r2(units * 0.93), p90_units: r2(units * 1.95) };
}
function drivers(p: Pair): string[] {
  const peers = (pairsBySku.get(p.s.sku_id) ?? []).filter((q) => q.o.type === p.o.type);
  const stockedShare = peers.filter(isCurrent).length / Math.max(1, peers.length);
  const peerMed = median(peers.filter(isCurrent).map((q) => avg3(q.hist)));
  const ratio = outletAgg.get(p.o.outlet_id)!.units / Math.max(1, typeMedian.get(p.o.type) ?? 1);
  const inGroup = (pairsByOutlet.get(p.o.outlet_id) ?? []).filter((q) => isCurrent(q) && q.s.group === p.s.group).length;
  return [
    p.o.is_new ? "Новая точка: прогноз по похожим точкам того же типа и района" : `Точка берёт товары в ${ratio.toFixed(1).replace(".", ",")}× от типичной точки этого типа`,
    `В точках типа «${p.o.type}» товар стоит в ${Math.round(stockedShare * 100)}% случаев, отгрузки ~${Math.round(peerMed)} шт/мес`,
    `Точка уже берёт ${inGroup} тов. группы «${p.s.group}»`,
  ];
}
function reason(p: Pair): string {
  return `${p.s.name} в ${p.o.type} ${p.o.outlet_id}: ждём ~${Math.round(p.units)} шт/мес (~${fmt(p.units * p.s.price_kzt)} ₸); партия ${p.s.min_pack} шт уходит за 2 мес с вероятностью ~${Math.round(p.p_pack * 100)}% (оценка, не гарантия).`;
}
let rankOf = new Map<Pair, number>();
{
  const all = [...NEW_SET].sort((a, b) => b.ev - a.ev);
  rankOf = new Map(all.map((p, i) => [p, i + 1]));
}
function rec(p: Pair, rank?: number): Recommendation {
  const amount = r0(p.units * p.s.price_kzt);
  return {
    rank: rank ?? rankOf.get(p) ?? 0,
    rep_id: p.o.rep.rep_id,
    rep_name: p.o.rep.rep_name,
    outlet_id: p.o.outlet_id,
    outlet_type: p.o.type,
    district: p.o.district,
    locality: p.o.locality,
    is_new_outlet: p.o.is_new,
    sku_id: p.s.sku_id,
    sku_name: p.s.name,
    group: p.s.group,
    units: p.units,
    amount_kzt: amount,
    kg: r2(p.units * p.s.weight_kg),
    price_kzt: p.s.price_kzt,
    min_pack: p.s.min_pack,
    packs_2m: r2((2 * p.units) / p.s.min_pack),
    p_pack: p.p_pack,
    expected_value_kzt: p.ev,
    risk: p.risk,
    category: p.category,
    category_label: CAT_LABEL[p.category],
    reason: reason(p),
    drivers: drivers(p),
    ...quantiles(p.units),
    commercial_state: "place",
    commercial_state_ru: "Поставить",
  };
}
function planRow(p: Pair, action: PlanRow["action"]): PlanRow {
  const units = action === "new" ? p.units : avg3(p.hist);
  const lastMonths = p.hist.slice().reverse().findIndex((v) => v > 0);
  const why =
    action === "current"
      ? `Регулярные отгрузки: ~${Math.round(units)} шт/мес за последние 3 мес`
      : action === "do_not_sell"
        ? `Нет отгрузок ${lastMonths < 0 ? 12 : lastMonths} мес при обычном ритме заказа ~${p.interval_days ?? 30} дн — не повторять поставку`
        : action === "verify"
          ? "Пропущен последний месяц при регулярном ритме — уточнить остаток на полке перед заказом"
          : reason(p);
  return {
    rep_id: p.o.rep.rep_id,
    outlet_id: p.o.outlet_id,
    outlet_type: p.o.type,
    sku_id: p.s.sku_id,
    sku_name: p.s.name,
    group: p.s.group,
    action,
    units: r2(units),
    amount_kzt: r0(r2(units) * p.s.price_kzt),
    kg: r2(r2(units) * p.s.weight_kg),
    reason: why,
    risk: action === "new" ? p.risk : action === "do_not_sell" ? "high" : action === "verify" ? "medium" : null,
    last_shipment: p.last_shipment,
    n_shipments: action === "new" ? null : p.n_shipments,
    ...(action === "verify" ? { commercial_state: "check" as const, commercial_state_ru: "Проверить", check_kind: "stock" as const } : {}),
    ...(action === "do_not_sell" ? { commercial_state: "stop" as const, commercial_state_ru: "Остановить" } : {}),
    ...(action === "current" ? { commercial_state: "continue" as const, commercial_state_ru: "Продолжать" } : {}),
  };
}

/* ---------- products ---------- */
const productRows = new Map<string, ProductRow>();
for (const s of SKUS) {
  const list = pairsBySku.get(s.sku_id)!;
  const cur = list.filter(isCurrent);
  const units = sum(cur.map((p) => avg3(p.hist)));
  const pot = list.filter(isCandidate);
  const trend = MONTHS.map((_, m) => r2(sum(list.map((p) => p.hist[m]))));
  productRows.set(s.sku_id, {
    sku_id: s.sku_id,
    name: s.name,
    group: s.group,
    price_kzt: s.price_kzt,
    weight_kg: s.weight_kg,
    min_pack: s.min_pack,
    n_outlets: cur.length,
    coverage: r2((cur.length / OUTLETS.length) * 1000) / 1000,
    units_month: r2(units),
    amount_month: r2(units * s.price_kzt),
    avg_units_per_outlet: r2(units / Math.max(1, cur.length)),
    potential_outlets: pot.length,
    potential_amount: r2(sum(pot.map((p) => p.units * s.price_kzt))),
    n_dns: list.filter((p) => p.state === "dns").length,
    val_n: list.filter((p) => p.state === "validation").length,
    val_logmae: r2(0.42 + 0.2 * ((s.pop * 7) % 1)) ,
    trend,
  });
}

function categoriesFor(s: Sku): ProductCategory[] {
  const list = pairsBySku.get(s.sku_id)!;
  return ["KA", "A", "B", "C", "D"].map((code) => {
    const ps = list.filter((p) => p.category === code);
    const pots = ps.map(potential);
    const types: Record<string, number> = {};
    ps.forEach((p) => (types[p.o.type] = (types[p.o.type] ?? 0) + 1));
    const ex = [...ps].sort((a, b) => Math.abs(potential(a) - median(pots)) - Math.abs(potential(b) - median(pots)))[0];
    return {
      code,
      label: CAT_LABEL[code],
      description: CAT_DESC[code],
      n_outlets: ps.length,
      median_potential: r2(median(pots)),
      example_outlet: ex?.o.outlet_id ?? "",
      p25: r2(quant(pots, 0.25)),
      p75: r2(quant(pots, 0.75)),
      share_stocked: r2(ps.filter(isCurrent).length / Math.max(1, ps.length)),
      top_type: Object.entries(types).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "",
    };
  });
}

/* ---------- reps / supervisors ---------- */
function repRow(r: (typeof REPS)[number]): RepRow {
  const outs = OUTLETS.filter((o) => o.rep.rep_id === r.rep_id);
  const ps = outs.flatMap((o) => pairsByOutlet.get(o.outlet_id)!);
  const cur = ps.filter((p) => p.state === "stocked");
  const nw = NEW_BY_REP.get(r.rep_id)!;
  return {
    rep_id: r.rep_id,
    rep_name: r.rep_name,
    supervisor_id: r.supervisor_id,
    n_outlets: outs.length,
    current_units: r2(sum(cur.map((p) => avg3(p.hist)))),
    current_amount: r0(sum(cur.map((p) => avg3(p.hist) * p.s.price_kzt))),
    current_kg: r2(sum(cur.map((p) => avg3(p.hist) * p.s.weight_kg))),
    n_new: nw.length,
    new_units: r2(sum(nw.map((p) => p.units))),
    new_amount: r0(sum(nw.map((p) => p.units * p.s.price_kzt))),
    new_kg: r2(sum(nw.map((p) => p.units * p.s.weight_kg))),
    n_dns: ps.filter((p) => p.state === "dns").length,
    n_verify: ps.filter((p) => p.state === "verify").length,
    risk: {
      low: nw.filter((p) => p.risk === "low").length,
      medium: nw.filter((p) => p.risk === "medium").length,
      high: nw.filter((p) => p.risk === "high").length,
    },
  };
}
function repDetail(id: string): RepDetail {
  const r = repById.get(id);
  if (!r) throw notFound(`ТП ${id}`);
  const ps = OUTLETS.filter((o) => o.rep.rep_id === id).flatMap((o) => pairsByOutlet.get(o.outlet_id)!);
  return {
    rep: repRow(r),
    current: ps.filter((p) => p.state === "stocked").map((p) => planRow(p, "current")),
    new: NEW_BY_REP.get(id)!.map((p) => rec(p)),
    do_not_sell: ps.filter((p) => p.state === "dns").map((p) => planRow(p, "do_not_sell")),
    verify: ps.filter((p) => p.state === "verify").map((p) => planRow(p, "verify")),
    candidates: CAND_BY_REP.get(id)!.map((p) => rec(p)),
  };
}
function supRow(sv: string): SupervisorRow {
  const reps = REPS.filter((r) => r.supervisor_id === sv).map(repRow);
  return {
    supervisor_id: sv,
    n_reps: reps.length,
    n_outlets: sum(reps.map((r) => r.n_outlets)),
    current_amount: sum(reps.map((r) => r.current_amount)),
    new_amount: sum(reps.map((r) => r.new_amount)),
    new_units: r2(sum(reps.map((r) => r.new_units))),
    n_new: sum(reps.map((r) => r.n_new)),
    n_dns: sum(reps.map((r) => r.n_dns)),
    risk: { low: sum(reps.map((r) => r.risk.low)), medium: sum(reps.map((r) => r.risk.medium)), high: sum(reps.map((r) => r.risk.high)) },
  };
}

/* ---------- outlets ---------- */
const OUTLET_ROWS = OUTLETS.map(outletRow);
function outlets(q: Record<string, string>): Paged<OutletRow> {
  let rows = OUTLET_ROWS;
  const s = (q.search ?? "").trim().toLowerCase();
  if (s) rows = rows.filter((r) => [r.outlet_id, r.type, r.district, r.locality, r.rep_name].some((v) => v.toLowerCase().includes(s)));
  for (const k of ["type", "district", "locality", "rep_id", "supervisor_id"] as const) if (q[k]) rows = rows.filter((r) => r[k] === q[k]);
  if (q.key_account) rows = rows.filter((r) => r.is_key_account === (q.key_account === "1"));
  if (q.is_new) rows = rows.filter((r) => r.is_new === (q.is_new === "1"));
  if (q.group) rows = rows.filter((r) => r.top_group === q.group);
  const key = (q.sort ?? "amount_month") as keyof OutletRow;
  const dir = q.order === "asc" ? 1 : -1;
  rows = [...rows].sort((a, b) => {
    const x = a[key], y = b[key];
    if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
    return String(x ?? "").localeCompare(String(y ?? ""), "ru") * dir;
  });
  const page = Math.max(1, Number(q.page ?? 1));
  const size = Math.max(1, Math.min(500, Number(q.page_size ?? 25)));
  return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size };
}

function outletDetail(id: string): OutletDetail {
  const o = outletById.get(id);
  if (!o) throw notFound(`Точка ${id}`);
  const row = outletRow(o);
  const ps = pairsByOutlet.get(id)!;
  const recs = ps.filter((p) => NEW_SET.has(p)).sort((a, b) => b.ev - a.ev);
  const hist = MONTHS.map((m, i) => ({ month: m, units: r2(sum(ps.map((p) => p.hist[i]))), amount_kzt: r0(sum(ps.map((p) => p.hist[i] * p.s.price_kzt))), kind: "historical" as const }));
  const fUnits = row.units_month + sum(recs.map((p) => p.units));
  const fAmount = row.amount_month + sum(recs.map((p) => p.units * p.s.price_kzt));
  const monthly = [...hist, ...["2027-01", "2027-02"].map((m) => ({ month: m, units: r2(fUnits), amount_kzt: r0(fAmount), kind: "forecast" as const }))];
  const peers = OUTLETS.filter((x) => x.type === o.type && x.outlet_id !== id);
  const share = (ol: Outlet, g: string) => {
    const a = outletAgg.get(ol.outlet_id)!.amount;
    const gA = sum((pairsByOutlet.get(ol.outlet_id) ?? []).filter((p) => isCurrent(p) && p.s.group === g).map((p) => avg3(p.hist) * p.s.price_kzt));
    return a > 0 ? gA / a : 0;
  };
  const groups = GROUPS.map((g) => ({
    group: g,
    amount_kzt: r0(sum(ps.filter((p) => isCurrent(p) && p.s.group === g).map((p) => avg3(p.hist) * p.s.price_kzt))),
    share: r2(share(o, g) * 1000) / 1000,
    peer_share: r2((sum(peers.map((x) => share(x, g))) / Math.max(1, peers.length)) * 1000) / 1000,
  }));
  const dna: DnaPoint[] = groups.map((g) => {
    const idx = Math.round((g.share / Math.max(0.01, g.peer_share)) * 100);
    return { group: g.group, index: idx, label: idx >= 120 ? "сильнее похожих" : idx <= 80 ? "слабее похожих" : "как у похожих" };
  });
  const statusOf = (p: Pair): ProductStatus =>
    p.state === "stocked" ? "current" : p.state === "dns" ? "do_not_sell" : p.state === "verify" ? "verify" : p.state === "validation" ? "validation" : NEW_SET.has(p) ? "recommended" : isCandidate(p) ? "opportunity" : "not_recommended";
  const products: OutletProduct[] = ps.map((p) => {
    const st = statusOf(p);
    const hist = st === "current" || st === "do_not_sell" || st === "verify";
    const units = hist ? avg3(p.hist) : st === "validation" ? 0 : p.units;
    return {
      sku_id: p.s.sku_id,
      sku_name: p.s.name,
      group: p.s.group,
      price_kzt: p.s.price_kzt,
      min_pack: p.s.min_pack,
      status: st,
      units: r2(units),
      amount_kzt: r0(units * p.s.price_kzt),
      kind: hist ? "historical" : "forecast",
      category: p.category,
      category_label: CAT_LABEL[p.category],
      risk: hist ? (st === "do_not_sell" ? "high" : st === "verify" ? "medium" : null) : st === "validation" ? null : p.risk,
      last_shipment: p.last_shipment,
      n_shipments: p.n_shipments,
      reason: st === "recommended" ? reason(p) : st === "opportunity" ? "Потенциал есть, но в план ТП не вошло (лимит 15 новых на ТП)" : st === "not_recommended" ? "Ожидаемая польза отрицательна: высок риск не продать первую упаковку" : st === "validation" ? "Пара из проверочной выборки — в план не ставится" : planRow(p, st === "current" ? "current" : st).reason,
      p_pack: hist || st === "validation" ? null : p.p_pack,
    };
  });
  const similar = peers
    .map((x) => ({ x, d: Math.abs(Math.log(x.scale / o.scale)) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 6)
    .map(({ x, d }) => ({ outlet_id: x.outlet_id, type: x.type, district: x.district, similarity: r2(Math.max(0.5, 0.98 - d * 0.4)), amount_month: outletAgg.get(x.outlet_id)!.amount, n_skus: outletAgg.get(x.outlet_id)!.n }));
  const risks = [
    ...(o.is_new ? [{ sku_id: null, sku_name: null, kind: "new_outlet", message: "Новая точка: истории отгрузок мало, прогноз опирается на похожие точки" }] : []),
    ...ps.filter((p) => p.state === "dns").map((p) => ({ sku_id: p.s.sku_id, sku_name: p.s.name, kind: "do_not_sell", message: planRow(p, "do_not_sell").reason })),
    ...ps.filter((p) => p.state === "verify").map((p) => ({ sku_id: p.s.sku_id, sku_name: p.s.name, kind: "verify", message: planRow(p, "verify").reason })),
  ];
  const active = hist.filter((h) => h.units > 0);
  return {
    outlet: {
      ...row,
      months_active: active.length,
      first_shipment: active.length ? `${active[0].month}-05` : null,
      order_interval_days: median(ps.filter((p) => p.interval_days).map((p) => p.interval_days!)) || null,
    },
    monthly,
    groups,
    dna,
    products,
    recommendations: recs.map((p) => rec(p)),
    similar,
    risks,
  };
}

/* ---------- forecast / simulate ---------- */
function pairOf(outletId: string, skuId: string): Pair {
  const o = outletById.get(outletId);
  if (!o) throw notFound(`Точка ${outletId}`);
  const s = skuById.get(skuId);
  if (!s) throw notFound(`Товар ${skuId}`);
  return (pairsByOutlet.get(outletId) ?? []).find((p) => p.s.sku_id === skuId)!;
}
function forecast(outletId: string, skuId: string): Forecast {
  const p = pairOf(outletId, skuId);
  const stocked = isCurrent(p) || p.state === "dns";
  const peers = (pairsBySku.get(skuId) ?? []).filter((q) => q.o.outlet_id !== outletId);
  const sameType = peers.filter((q) => q.o.type === p.o.type);
  const catPeers = peers.filter((q) => q.category === p.category);
  const groupIdx = (i: number) => r2(sum((pairsByOutlet.get(outletId) ?? []).filter((q) => q.s.group === p.s.group).map((q) => q.hist[i])) / 6);
  const amount = r0(p.units * p.s.price_kzt);
  const reasons = p.risk === "high" ? ["Первая упаковка может не уйти за 2 месяца", "Мало похожих точек с этим товаром"] : p.risk === "medium" ? ["Спрос близок к размеру упаковки"] : [];
  return {
    outlet: outletRow(p.o),
    product: productRows.get(skuId)!,
    status: stocked ? "stocked" : p.state === "validation" ? "validation" : NEW_SET.has(p) ? "recommended" : "eligible",
    current: stocked ? { units: avg3(p.hist), amount_kzt: r0(avg3(p.hist) * p.s.price_kzt), n_shipments: p.n_shipments, last_shipment: p.last_shipment } : null,
    prediction: stocked
      ? null
      : {
          units: p.units,
          amount_kzt: amount,
          kg: r2(p.units * p.s.weight_kg),
          low: r2(p.units * 0.55),
          high: r2(p.units * 1.6),
          packs_2m: r2((2 * p.units) / p.s.min_pack),
          min_pack: p.s.min_pack,
          p_pack: p.p_pack,
          risk: p.risk,
          risk_reasons: reasons,
          kind: "forecast",
          expected_value_kzt: p.ev,
          ...quantiles(p.units),
        },
    explanation: {
      summary: stocked ? `Товар уже отгружается в точку: ~${Math.round(avg3(p.hist))} шт/мес за последние 3 мес.` : reason(p),
      drivers: drivers(p).map((text, i) => ({ label: ["Масштаб точки", "Похожие точки", "Доля группы"][i], value: "", effect: (i === 0 && p.o.scale < 1 ? "down" : "up") as "up" | "down", text })),
    },
    evidence: {
      category: p.category,
      category_label: CAT_LABEL[p.category],
      category_median: r2(median(catPeers.map(potential))),
      same_type_median: r2(median(sameType.map(potential))),
      stocked_peers_median: r2(median(sameType.filter(isCurrent).map((q) => avg3(q.hist)))),
      similar_outlets: sameType
        .filter(isCurrent)
        .sort((a, b) => Math.abs(Math.log(a.o.scale / p.o.scale)) - Math.abs(Math.log(b.o.scale / p.o.scale)))
        .slice(0, 5)
        .map((q) => ({ outlet_id: q.o.outlet_id, type: q.o.type, units: avg3(q.hist), similarity: r2(Math.max(0.5, 0.97 - Math.abs(Math.log(q.o.scale / p.o.scale)) * 0.4)) })),
    },
    history: MONTHS.map((m, i) => ({ month: m, outlet_units: p.hist[i], group_units: groupIdx(i) })),
    validation_actual: p.state === "validation" ? { units: r2(p.units * (0.7 + ((p.s.pop * 13) % 0.6))) } : null,
  };
}
function simulate(body: SimulateRequest): SimulateResponse {
  const o = outletById.get(body.outlet_id);
  if (!o) throw notFound(`Точка ${body.outlet_id}`);
  const row = outletRow(o);
  const items = body.sku_ids.map((id) => {
    const p = pairOf(o.outlet_id, id);
    const eligible = p.state === "eligible";
    const cost = p.s.min_pack * p.s.price_kzt;
    return {
      sku_id: p.s.sku_id,
      sku_name: p.s.name,
      group: p.s.group,
      units: eligible ? p.units : 0,
      amount_kzt: eligible ? r0(p.units * p.s.price_kzt) : 0,
      kg: eligible ? r2(p.units * p.s.weight_kg) : 0,
      min_pack: p.s.min_pack,
      packs_2m: eligible ? r2((2 * p.units) / p.s.min_pack) : 0,
      p_pack: eligible ? p.p_pack : null,
      risk: p.risk,
      eligible,
      note: eligible ? (p.ev > 0 ? "Сценарий: ожидаемая польза положительна" : "Сценарий: риск не продать первую упаковку выше пользы") : p.state === "validation" ? "Пара из проверочной выборки" : "Товар уже отгружается в точку",
      kind: "scenario" as const,
      min_pack_cost_kzt: cost,
      expected_value_kzt: eligible ? p.ev : 0,
    };
  });
  const el = items.filter((i) => i.eligible);
  return {
    outlet: row,
    baseline: { units_month: row.units_month, amount_month: row.amount_month, kg_month: row.kg_month, n_skus: row.n_skus, kind: "historical" },
    items,
    totals: {
      units: r2(sum(el.map((i) => i.units))),
      amount_kzt: r0(sum(el.map((i) => i.amount_kzt))),
      kg: r2(sum(el.map((i) => i.kg))),
      expected_value_kzt: r0(sum(el.map((i) => i.expected_value_kzt ?? 0))),
      high_risk: el.filter((i) => i.risk === "high").length,
      min_pack_cost_kzt: r0(sum(el.map((i) => i.min_pack_cost_kzt ?? 0))),
    },
    disclaimer: `Сценарий «что если», а не план. ${SYN}`,
  };
}

/* ---------- overview / meta / model ---------- */
const MODEL_SUMMARY = { logmae: 0.512, ratio_x: 1.669, baseline_logmae: 0.947, baseline_ratio_x: 2.578, wape: 0.497, within30: 0.351 };
function overview(): Overview {
  const cur = PAIRS.filter((p) => p.state === "stocked");
  const all = [...NEW_SET];
  const monthly = MONTHS.map((m, i) => ({
    month: m,
    units: r0(sum(PAIRS.map((p) => p.hist[i]))),
    amount_kzt: r0(sum(PAIRS.map((p) => p.hist[i] * p.s.price_kzt))),
    kg: r2(sum(PAIRS.map((p) => p.hist[i] * p.s.weight_kg))),
    active_outlets: OUTLETS.filter((o) => pairsByOutlet.get(o.outlet_id)!.some((p) => p.hist[i] > 0)).length,
  }));
  const histAmount = sum(monthly.map((m) => m.amount_kzt));
  const groups = GROUPS.map((g) => {
    const ps = PAIRS.filter((p) => p.s.group === g);
    const amount = sum(ps.map((p) => sum(p.hist) * p.s.price_kzt));
    return {
      group: g,
      amount_kzt: r0(amount),
      units: r0(sum(ps.map((p) => sum(p.hist)))),
      share: amount / histAmount,
      n_skus: SKUS.filter((s) => s.group === g).length,
      coverage: r2(new Set(ps.filter(isCurrent).map((p) => p.o.outlet_id)).size / OUTLETS.length),
    };
  });
  const types = [...new Set(OUTLETS.map((o) => o.type))].map((t) => {
    const os = OUTLETS.filter((o) => o.type === t);
    const amount = sum(os.map((o) => sum(pairsByOutlet.get(o.outlet_id)!.map((p) => sum(p.hist) * p.s.price_kzt))));
    return { type: t, n_outlets: os.length, amount_kzt: r0(amount), share: amount / histAmount };
  });
  const elig = PAIRS.filter((p) => p.state === "eligible");
  return {
    kpis: {
      outlets: OUTLETS.length,
      active_outlets: monthly[11].active_outlets,
      skus: SKUS.length,
      reps: REPS.length,
      hist_amount_kzt: r0(histAmount),
      hist_units: r0(sum(monthly.map((m) => m.units))),
      hist_kg: r2(sum(monthly.map((m) => m.kg))),
      monthly_avg_amount_kzt: r0(histAmount / 12),
      current_pairs: cur.length,
      rec_new_count: all.length,
      rec_new_amount_kzt: r0(sum(all.map((p) => p.units * p.s.price_kzt))),
      rec_new_units: r2(sum(all.map((p) => p.units))),
      rec_new_kg: r2(sum(all.map((p) => p.units * p.s.weight_kg))),
      dns_count: PAIRS.filter((p) => p.state === "dns").length,
      verify_count: PAIRS.filter((p) => p.state === "verify").length,
    },
    monthly,
    groups,
    outlet_types: types,
    risk: (["low", "medium", "high"] as const).map((r) => {
      const ps = elig.filter((p) => p.risk === r);
      return { risk: r, count: ps.length, amount_kzt: r0(sum(ps.map((p) => p.units * p.s.price_kzt))) };
    }),
    top_opportunities: [...NEW_SET].sort((a, b) => b.ev - a.ev).slice(0, 10).map((p) => rec(p)),
    model: MODEL_SUMMARY,
  };
}
const META = {
  product_name: "RETAIL DNA",
  tagline: "Демо на синтетических данных",
  version: "demo",
  history_start: "2025-12-01",
  history_end: "2026-11-30",
  forecast_period: "Январь–Февраль 2027",
  placement_month: "Декабрь 2026",
  counts: { outlets: OUTLETS.length, skus: SKUS.length, reps: REPS.length, supervisors: SUPERVISORS.length, shipment_rows_raw: 0, shipment_rows_clean: 0 },
  generated_at: "2026-12-14T00:00:00",
};
META.counts.shipment_rows_clean = sum(PAIRS.map((p) => p.n_shipments));
META.counts.shipment_rows_raw = META.counts.shipment_rows_clean + 37;

const mm = (logmae: number, wape: number) => ({ logmae, wape, within30: r2(0.62 - logmae * 0.5), pred_actual: r2(1.02 - logmae * 0.08) });
function model(): ModelReport {
  const br = (k: "group" | "type" | "segment", v: string, i: number): ModelBreakdown => ({ [k]: v, n: 120 + i * 37, model: mm(r2(0.45 + i * 0.03), r2(0.44 + i * 0.02)), baseline: mm(r2(0.88 + i * 0.04), r2(0.71 + i * 0.02)) });
  return {
    selected: "ensemble",
    generated_at: "2026-12-14T00:00:00",
    models: [
      { name: "baseline", label: "Медиана похожих точек", description: "Медиана отгрузок товара в точках того же типа", ...mm(0.947, 0.712), ratio_x: 2.578, n: 1840 },
      { name: "lgbm", label: "Градиентный бустинг", description: "Одна модель бустинга на признаках точки и товара", ...mm(0.531, 0.508), ratio_x: 1.701, n: 1840 },
      { name: "ensemble", label: "Ансамбль", description: "Среднее двух моделей бустинга (демо)", ...mm(0.512, 0.497), ratio_x: 1.669, n: 1840 },
    ],
    by_group: GROUPS.map((g, i) => br("group", g, i)),
    by_type: ["сеть", "супермаркет", "минимаркет", "киоск", "АЗС"].map((t, i) => br("type", t, i)),
    by_outlet_age: [br("segment", "действующие точки", 0), br("segment", "новые точки", 4)],
    largest_errors: PAIRS.filter((p) => p.state === "validation")
      .slice(0, 8)
      .map((p, i) => ({ outlet_id: p.o.outlet_id, sku_id: p.s.sku_id, sku_name: p.s.name, type: p.o.type, actual: r2(p.units * (i % 2 ? 4 : 0.15)), pred: p.units, abs_log_err: r2(1.2 + (8 - i) * 0.15), comment: i % 2 ? "Разовая крупная поставка" : "Товар почти не заказывали" })),
    selection_bias: { stocked_median: 18.4, new_median_forecast: 9.7, ratio: 0.53, note: "Демо-значения" },
    segmentation: {
      k_comparison: [3, 4, 5, 6].map((k) => ({ k, s2_logmae: r2(0.61 - (k === 4 ? 0.06 : 0.02 * (k - 3))) , within_cv: r2(0.62 - k * 0.05) })),
      chosen_k: 4,
      stability: { ari_mean: 0.91, ari_min: 0.84, runs: 5 },
    },
    feature_importance: [
      ["outlet_scale", "Масштаб точки", 0.24],
      ["peer_units", "Отгрузки у похожих точек", 0.19],
      ["group_share", "Доля группы в точке", 0.14],
      ["sku_coverage", "Покрытие товара", 0.12],
      ["type", "Тип точки", 0.1],
      ["price", "Цена", 0.08],
      ["district", "Район", 0.07],
      ["rhythm", "Ритм заказов", 0.06],
    ].map(([feature, label, importance]) => ({ feature: feature as string, label: label as string, importance: importance as number })),
    data_quality: { source: "синтетический генератор (демо)", outlets: OUTLETS.length, skus: SKUS.length, months: 12 },
    p_pack_calibration: ["0–0,2", "0,2–0,4", "0,4–0,6", "0,6–0,8", "0,8–1"].map((bin, i) => ({ bin, predicted: r2(0.1 + i * 0.2), observed: r2(0.08 + i * 0.205 + (i === 2 ? 0.03 : 0)), n: 80 + i * 40 })),
    p_pack_brier: 0.142,
    p_pack_brier_constant: 0.231,
    notes: [SYN, "Все метрики на этой странице — иллюстрация интерфейса, а не результат обучения модели."],
  };
}

/* ---------- risk ---------- */
function risk(q: Record<string, string>): RiskResponse {
  const kind = (q.kind ?? "do_not_sell") as "do_not_sell" | "verify" | "pack_risk" | "low_demand";
  const dns = PAIRS.filter((p) => p.state === "dns");
  const ver = PAIRS.filter((p) => p.state === "verify");
  const pack = PAIRS.filter((p) => p.state === "eligible" && p.ev > 0 && p.risk === "high").sort((a, b) => b.units * b.s.price_kzt - a.units * a.s.price_kzt);
  const low = PAIRS.filter((p) => p.state === "stocked" && avg3(p.hist) < p.s.min_pack / 2);
  const rows: (PlanRow | Recommendation)[] =
    kind === "do_not_sell" ? dns.map((p) => planRow(p, "do_not_sell")) : kind === "verify" ? ver.map((p) => planRow(p, "verify")) : kind === "pack_risk" ? pack.map((p) => rec(p)) : low.map((p) => ({ ...planRow(p, "current"), risk: "medium" as const, reason: `Средние отгрузки ~${avg3(p.hist)} шт/мес — меньше половины упаковки (${p.s.min_pack} шт)` }));
  const page = Math.max(1, Number(q.page ?? 1));
  const size = Math.max(1, Number(q.page_size ?? 25));
  return {
    summary: { do_not_sell: dns.length, verify: ver.length, pack_risk: pack.length, low_demand: low.length, frozen_amount_kzt: r0(sum(dns.map((p) => p.s.min_pack * p.s.price_kzt))) },
    irregular_products: SKUS.map((s) => {
      const ps = pairsBySku.get(s.sku_id)!.filter((p) => p.state !== "eligible" && p.state !== "validation");
      return { sku_id: s.sku_id, name: s.name, group: s.group, stale_share: r2(ps.filter((p) => p.state === "dns").length / Math.max(1, ps.length)), cv_interval: r2(0.3 + (s.pop % 0.5)), n_pairs: ps.length };
    })
      .sort((a, b) => b.stale_share - a.stale_share)
      .slice(0, 8),
    items: { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size },
  };
}

/* ---------- segments ---------- */
function segments(id: string): SegmentsResponse {
  const s = skuById.get(id);
  if (!s) throw notFound(`Товар ${id}`);
  const cats = categoriesFor(s);
  return {
    sku_id: id,
    name: s.name,
    categories: cats,
    k_comparison: [3, 4, 5, 6].map((k) => ({ k, within_cv: r2(0.62 - k * 0.05), s2_logmae: r2(0.61 - (k === 4 ? 0.06 : 0.02 * (k - 3))) })),
    distribution: cats.map((c) => {
      const pots = pairsBySku.get(id)!.filter((p) => p.category === c.code).map(potential);
      return { code: c.code, n: pots.length, min: r2(Math.min(...pots, 0)), median: r2(median(pots)), max: r2(Math.max(...pots, 0)) };
    }),
  };
}
function productDetail(id: string): ProductDetail {
  const s = skuById.get(id);
  if (!s) throw notFound(`Товар ${id}`);
  const list = pairsBySku.get(id)!;
  const outletsOf = (sid: string) => new Set(pairsBySku.get(sid)!.filter(isCurrent).map((p) => p.o.outlet_id));
  const mine = outletsOf(id);
  const related = SKUS.filter((x) => x.sku_id !== id)
    .map((x) => {
      const other = outletsOf(x.sku_id);
      const both = [...mine].filter((o) => other.has(o)).length;
      const co = both / Math.max(1, mine.size);
      return { sku_id: x.sku_id, name: x.name, lift: r2(co / Math.max(0.01, other.size / OUTLETS.length)), co_share: r2(co) };
    })
    .sort((a, b) => b.lift - a.lift)
    .slice(0, 5);
  const val = list.filter((p) => p.state === "validation");
  const stockedMed = median(list.filter(isCurrent).map((p) => avg3(p.hist)));
  const newMed = median(list.filter((p) => p.state === "eligible").map((p) => p.units));
  return {
    product: productRows.get(id)!,
    monthly: MONTHS.map((m, i) => ({ month: m, units: r2(sum(list.map((p) => p.hist[i]))), amount_kzt: r0(sum(list.map((p) => p.hist[i] * s.price_kzt))), n_outlets: list.filter((p) => p.hist[i] > 0).length })),
    by_type: [...new Set(OUTLETS.map((o) => o.type))].map((t) => {
      const ps = list.filter((p) => p.o.type === t);
      return {
        type: t,
        n_outlets: ps.filter(isCurrent).length,
        coverage: r2(ps.filter(isCurrent).length / Math.max(1, ps.length)),
        median_units: r2(median(ps.filter(isCurrent).map((p) => avg3(p.hist)))),
        forecast_median_new: r2(median(ps.filter((p) => p.state === "eligible").map((p) => p.units))),
      };
    }),
    categories: categoriesFor(s),
    related,
    top_new_outlets: list.filter((p) => NEW_SET.has(p)).sort((a, b) => b.ev - a.ev).slice(0, 10).map((p) => rec(p)),
    forecast_quality: { n: val.length, logmae: productRows.get(id)!.val_logmae, wape: r2(productRows.get(id)!.val_logmae * 0.95), bias: -0.04, baseline_logmae: r2(productRows.get(id)!.val_logmae + 0.4) },
    selection_bias: { stocked_median: r2(stockedMed), new_median_forecast: r2(newMed), ratio: r2(newMed / Math.max(0.01, stockedMed)) },
  };
}

/* ---------- commercial blocks (synthetic, labelled as demo) ---------- */
function block<T>(provenance: "historical" | "forecast" | "scenario", headline: string, data: T, notes: string[] = [], assumptions: string[] = []): CommercialBlock<T> {
  return { available: true, provenance, status: "accepted", headline_ru: headline, notes_ru: [...notes, SYN], assumptions_ru: assumptions, source: "демо-генератор в браузере", data };
}
const dstats = (prec: number, n: number): DnsStats => ({
  pairs_checked: n,
  outlets_checked: Math.round(n * 0.6),
  precision_pairs: prec,
  false_refusal_share_pairs: r2(1 - prec),
  precision_outlets: r2(prec - 0.03),
  false_refusal_share_outlets: r2(1 - prec + 0.03),
  outlets_all_correct_share: r2(prec - 0.12),
  false_refusals: Math.round(n * (1 - prec)),
  false_refusal_kzt: Math.round(n * (1 - prec) * 5200),
  recall_dead: r2(prec - 0.2),
  ci95: { precision_pairs: [r2(prec - 0.03), r2(prec + 0.03)], precision_outlets: [r2(prec - 0.06), r2(prec)], recall_dead: [r2(prec - 0.25), r2(prec - 0.15)] },
});
function replay(): CommercialBlock<ReplayData> {
  const pol = (label_ru: string, placements: number, frozen: number, ship: number) => ({ label_ru, placements, frozen_kzt: frozen, shipments_kzt: ship, utility_kzt: ship * 0.35 - frozen });
  const rep = pol("Как ставили ТП", 640, 3_150_000, 21_400_000);
  const mdl = pol("Фильтр модели", 470, 1_420_000, 19_800_000);
  const grp = pol("Правило по группе", 520, 2_300_000, 20_100_000);
  return block("historical", "Фильтр модели убрал бы ~55% замороженных денег, сохранив ~93% отгрузок (демо)", {
    period_ru: "июнь–ноябрь 2026 (синтетика)",
    history: {
      n_placements: 640,
      fail_share: 0.27,
      frozen_kzt: 3_150_000,
      by_group: GROUPS.map((g, i) => ({ group: g, n: 100 + i * 20, fail_share: r2(0.18 + i * 0.04), frozen_kzt: 400_000 + i * 120_000 })),
      by_cohort: ["2026-06", "2026-07", "2026-08", "2026-09"].map((c, i) => ({ cohort: c, n: 140 + i * 10, fail_share: r2(0.3 - i * 0.02) })),
    },
    filter: { auc: 0.74, threshold: 0.5, frozen_removed_share: 0.55, sales_kept_share: 0.93, placements_kept_share: 0.73, ci95: { auc: [0.7, 0.78], frozen_removed_share: [0.47, 0.62], sales_kept_share: [0.9, 0.95] } },
    money: { rep_policy: rep, model_filter: mdl, group_rule: grp, utility_gain_kzt: r0(mdl.utility_kzt - rep.utility_kzt), utility_gain_ci95_kzt: [900_000, 2_300_000] },
    by_group: GROUPS.map((g, i) => ({ group: g, n: 100 + i * 20, auc: r2(0.7 + i * 0.015), frozen_removed_share: r2(0.48 + i * 0.03), sales_kept_share: r2(0.95 - i * 0.01) })),
    threshold_curve: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((t) => ({ threshold: t, frozen_removed_share: r2(0.2 + (t - 0.3) * 1.4), sales_kept_share: r2(0.99 - (t - 0.3) ** 2 * 1.2), placements_kept_share: r2(0.92 - (t - 0.3) * 0.9) })),
    criterion: { auc_min: 0.65, frozen_removed_min: 0.3, sales_kept_min: 0.9, passed: true },
    reproducibility: { command: "демо: генерируется в браузере", verified_clean_checkout: false, commit: null, runtime_s: 0 },
  }, ["Ретроспектива: что было бы, если бы постановки фильтровались моделью."], ["Стоимость заморозки = упаковка × цена"]);
}
function dnsQuality(): CommercialBlock<DnsQualityData> {
  const base = dstats(0.86, 420);
  return block("historical", "Список «не продавать» подтверждался в ~86% пар (демо)", {
    faq_criterion_ru: "Пара считается верно остановленной, если за следующие 2 месяца отгрузок не было.",
    observed: {
      ...base,
      cutoffs: ["2026-06", "2026-07", "2026-08", "2026-09"],
      horizon_months: 2,
      by_cutoff: ["2026-06", "2026-07", "2026-08", "2026-09"].map((c, i) => ({ ...dstats(r2(0.83 + i * 0.01), 100 + i * 5), cutoff: c })),
      by_reason: [
        { reason: "single", reason_ru: "Разовая поставка", pairs: 160, precision_pairs: 0.9 },
        { reason: "dead", reason_ru: "Заказы прекратились", pairs: 190, precision_pairs: 0.85 },
        { reason: "no_net", reason_ru: "Нет в сети", pairs: 70, precision_pairs: 0.79 },
      ],
      by_group: GROUPS.map((g, i) => ({ group: g, pairs: 70 + i * 8, precision_pairs: r2(0.82 + i * 0.015) })),
      by_type: ["сеть", "супермаркет", "минимаркет", "киоск", "АЗС"].map((t, i) => ({ type: t, pairs: 50 + i * 20, precision_pairs: r2(0.8 + i * 0.02) })),
      baselines: { starter_10w: dstats(0.71, 420), random_stocked_pair: { share_below_min_pack: 0.22 } },
    },
    current_list: { provenance: "forecast", stocked_rows: PAIRS.filter((p) => p.state === "dns").length, trap_rows: 9, stocked_by_reason: { single: 20, dead: 31, no_net: 6 }, expected_precision_pairs_estimate: 0.85, estimate_note_ru: "Оценка по прошлым срезам, не факт." },
    forecast_only: { provenance: "forecast", pairs: 64, outlets: 41, expected_correct_share: 0.8, p_pack_mean: 0.31 },
    arithmetic_check: { rows: PAIRS.filter((p) => p.state === "dns").length, amount_errors: 0, kg_errors: 0 },
    rules_compare: {
      rules: {
        R0: { rule_ru: "Текущее правило", all_cutoffs: dstats(0.86, 420), holdout_2026_08_09: dstats(0.85, 205) },
        R1: { rule_ru: "Пауза перед остановкой", all_cutoffs: dstats(0.9, 380), holdout_2026_08_09: dstats(0.89, 190) },
        R2: { rule_ru: "Только разовые поставки", all_cutoffs: dstats(0.92, 210), holdout_2026_08_09: dstats(0.9, 104) },
      },
      choice: { rule: "R1", why_ru: "Выше точность при почти той же полноте (демо)." },
      reduction_vs_R0_kzt: { R1: 210_000, R2: 380_000, note_ru: "₸ — стоимость ошибочных отказов, не выручка." },
      criterion_ru: "Точность по парам на отложенных срезах.",
      caveats_ru: ["Экспериментальный ретроспективный результат."],
    },
  });
}
function intervals(): CommercialBlock<IntervalsQualityData> {
  return block("forecast", "P10–P90 накрывает ~78% фактов при номинале 80% (демо)", {
    nominal: 0.8,
    coverage: 0.78,
    below_p10: 0.12,
    above_p90: 0.1,
    pinball: { units: { p10: 1.9, p50: 4.1, p90: 3.2 }, log: { p10: 0.11, p50: 0.25, p90: 0.17 } },
    by_group: GROUPS.map((g, i) => ({ group: g, coverage: r2(0.74 + i * 0.02) })),
  });
}
function season(): CommercialBlock<SeasonData> {
  const by = GROUPS.map((g, i) => {
    const avg = 2_400_000 + i * 600_000;
    const sf = r2(1.05 + (i % 3) * 0.06);
    const vf = r2(0.97 - (i % 2) * 0.03);
    return { group: g, season_factor: sf, visit_factor: vf, avg_jun_nov_kzt: avg, dec_kzt: r0(avg * sf * vf), change_share: r2(sf * vf - 1) };
  });
  const a = sum(by.map((b) => b.avg_jun_nov_kzt)), d = sum(by.map((b) => b.dec_kzt));
  return block("scenario", "Декабрь: ожидаемые отгрузки текущего портфеля выше среднего июня–ноября (демо)", { month: "2026-12", rows: PAIRS.filter((p) => p.state === "stocked").length, total: { avg_jun_nov_kzt: a, dec_kzt: d, change_share: r2(d / a - 1) }, by_group: by }, [], ["Сезонный коэффициент — по прошлому декабрю", "Число визитов в декабре как в ноябре"]);
}

/* optimizer: candidate pool = every eligible pair with p ≥ min_p; exact DP for a single rep with a budget only, greedy otherwise */
interface Cand { p: Pair; ev: number; cost: number; frozen: number }
const candOf = (p: Pair): Cand => ({ p, ev: p.ev, cost: p.s.min_pack * p.s.price_kzt, frozen: r0((1 - p.p_pack) * p.s.min_pack * p.s.price_kzt) });
const ALLOWED = new Set(["budget_kzt", "max_risk_kzt", "scope", "min_p", "max_per_rep", "max_per_outlet", "rep_id"]);
function totals(cs: Cand[]) {
  return { placements: cs.length, expected_value_kzt: r0(sum(cs.map((c) => c.ev))), budget_used_kzt: r0(sum(cs.map((c) => c.cost))), expected_risk_kzt: r0(sum(cs.map((c) => c.frozen))) };
}
function greedy(pool: Cand[], cap: number, perOutlet: number | null, budget: number | null, risk: number | null): Cand[] {
  const out: Cand[] = [];
  const byOutlet = new Map<string, number>();
  let b = 0, r = 0;
  const sorted = [...pool].sort((x, y) => (budget != null || risk != null ? y.ev / (y.cost + y.frozen) - x.ev / (x.cost + x.frozen) : y.ev - x.ev));
  for (const c of sorted) {
    if (out.length >= cap) break;
    if (perOutlet != null && (byOutlet.get(c.p.o.outlet_id) ?? 0) >= perOutlet) continue;
    if (budget != null && b + c.cost > budget) continue;
    if (risk != null && r + c.frozen > risk) continue;
    out.push(c);
    b += c.cost;
    r += c.frozen;
    byOutlet.set(c.p.o.outlet_id, (byOutlet.get(c.p.o.outlet_id) ?? 0) + 1);
  }
  return out;
}
/** min_pack ∈ {6, 12, 24}, prices are multiples of 10 ₸ -> every first-pack cost is a multiple of 60 ₸. */
const COST_UNIT = 60;
const exactFits = (pool: Cand[], budget: number) => pool.length <= 250 && budget / COST_UNIT <= 3000;
function knapsack(pool: Cand[], cap: number, budget: number): Cand[] {
  const B = Math.floor(budget / COST_UNIT);
  const w = pool.map((c) => c.cost / COST_UNIT); // every first-pack cost is a multiple of 60 ₸ -> the DP is exact
  const n = pool.length;
  // dp[k][b] = best EV with k items and weight ≤ b
  let dp = Array.from({ length: cap + 1 }, () => new Float64Array(B + 1).fill(-Infinity));
  dp[0].fill(0);
  const take: Uint8Array[][] = [];
  for (let i = 0; i < n; i++) {
    const nd = dp.map((row) => row.slice());
    const t = Array.from({ length: cap + 1 }, () => new Uint8Array(B + 1));
    for (let k = 1; k <= cap; k++)
      for (let b = w[i]; b <= B; b++) {
        const v = dp[k - 1][b - w[i]] + pool[i].ev;
        if (v > nd[k][b]) {
          nd[k][b] = v;
          t[k][b] = 1;
        }
      }
    take.push(t);
    dp = nd;
  }
  let bk = 0;
  for (let k = 0; k <= cap; k++) if (dp[k][B] > dp[bk][B]) bk = k;
  const out: Cand[] = [];
  let k = bk, b = B;
  for (let i = n - 1; i >= 0 && k > 0; i--) {
    if (take[i][k][b]) {
      out.push(pool[i]);
      b -= w[i];
      k--;
    }
  }
  return out;
}
function optimize(body: Record<string, unknown>): CommercialBlock<OptimizeData> {
  for (const k of Object.keys(body)) if (!ALLOWED.has(k)) throw new MockHttpError(422, `Неизвестное поле: ${k}`);
  const req = body as OptimizeRequest;
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const budget = num(req.budget_kzt), riskLim = num(req.max_risk_kzt);
  const minP = req.min_p ?? 0.5, cap = req.max_per_rep ?? 15, perOutlet = num(req.max_per_outlet);
  if ((budget != null && budget < 0) || (riskLim != null && riskLim < 0)) throw new MockHttpError(422, "Лимиты не могут быть отрицательными");
  if (cap < 0 || cap > 15) throw new MockHttpError(422, "max_per_rep должен быть от 0 до 15");
  if (minP < 0 || minP > 1) throw new MockHttpError(422, "min_p должен быть от 0 до 1");
  if (req.rep_id && !repById.has(req.rep_id)) throw notFound(`ТП ${req.rep_id}`);
  const t0 = performance.now();
  const reps = req.rep_id ? [req.rep_id] : REPS.map((r) => r.rep_id);
  const scope = req.rep_id ? "per_rep" : req.scope ?? "per_rep";
  const poolOf = (rid: string) => PAIRS.filter((p) => p.o.rep.rep_id === rid && p.state === "eligible" && p.p_pack >= minP && p.ev > 0).map(candOf);
  let chosen: Cand[] = [];
  let exact = true;
  if (scope === "per_rep") {
    for (const rid of reps) {
      const pool = poolOf(rid);
      if (budget == null && riskLim == null && perOutlet == null) chosen.push(...greedy(pool, cap, null, null, null));
      else if (budget != null && riskLim == null && perOutlet == null && exactFits(pool, budget)) chosen.push(...knapsack(pool, cap, budget));
      else {
        exact = false;
        chosen.push(...greedy(pool, cap, perOutlet, budget, riskLim));
      }
    }
  } else {
    const limited = budget != null || riskLim != null || perOutlet != null;
    exact = !limited;
    const perRepCount = new Map<string, number>();
    const all = reps.flatMap(poolOf);
    for (const c of greedy(all, Number.MAX_SAFE_INTEGER, perOutlet, budget, riskLim)) {
      const n = perRepCount.get(c.p.o.rep.rep_id) ?? 0;
      if (n >= cap) continue;
      perRepCount.set(c.p.o.rep.rep_id, n + 1);
      chosen.push(c);
    }
  }
  chosen = chosen.sort((a, b) => b.ev - a.ev);
  const baseCands = reps.flatMap((r) => NEW_BY_REP.get(r)!).map(candOf);
  const sumT = totals(chosen), baseT = totals(baseCands);
  const official = new Set(baseCands.map((c) => c.p));
  const rankBy = new Map<string, number>();
  const rows: OptimizeRow[] = chosen.map((c) => {
    const k = (rankBy.get(c.p.o.rep.rep_id) ?? 0) + 1;
    rankBy.set(c.p.o.rep.rep_id, k);
    return { rep_id: c.p.o.rep.rep_id, rank: k, outlet_id: c.p.o.outlet_id, sku_id: c.p.s.sku_id, sku_name: c.p.s.name, group: c.p.s.group, outlet_type: c.p.o.type, units: c.p.units, amount_kzt: r0(c.p.units * c.p.s.price_kzt), p_pack: c.p.p_pack, expected_value_kzt: c.ev, first_pack_cost_kzt: c.cost, expected_frozen_kzt: c.frozen, in_official_plan: official.has(c.p) };
  });
  const usageFor = (rid: string | null, cs: Cand[]) => {
    const t = totals(cs);
    return { rep_id: rid, budget_limit_kzt: budget, budget_used_kzt: t.budget_used_kzt, budget_remaining_kzt: budget == null ? null : r0(budget - t.budget_used_kzt), risk_limit_kzt: riskLim, risk_used_kzt: t.expected_risk_kzt, risk_remaining_kzt: riskLim == null ? null : r0(riskLim - t.expected_risk_kzt) };
  };
  const agg = <K extends string>(key: (c: Cand) => string, name: K) =>
    [...new Set(chosen.map(key))].map((v) => {
      const cs = chosen.filter((c) => key(c) === v);
      const t = totals(cs);
      return { [name]: v, n: cs.length, ev_kzt: t.expected_value_kzt, budget_kzt: t.budget_used_kzt, risk_kzt: t.expected_risk_kzt } as { [P in K]: string } & { n: number; ev_kzt: number; budget_kzt: number; risk_kzt: number };
    });
  const savedB = baseT.budget_used_kzt - sumT.budget_used_kzt, lostEv = baseT.expected_value_kzt - sumT.expected_value_kzt, savedR = baseT.expected_risk_kzt - sumT.expected_risk_kzt;
  const status = exact ? "optimal" : "time_limit";
  const notes = exact
    ? ["Демо: точный перебор в браузере (динамическое программирование) — оптимум доказан для этой синтетической задачи."]
    : ["Демо: эвристика в браузере вместо решателя backend; оптимальность не доказана, оценка разрыва неизвестна."];
  return block("scenario", chosen.length ? `Сценарий: ${chosen.length} постановок` : "Сценарий: допустимый пустой план", {
    status,
    feasible: true,
    summary: { ...sumT, solve_ms: Math.max(1, Math.round(performance.now() - t0)), mip_gap: exact ? 0 : null, n_candidates: reps.flatMap(poolOf).length, baseline: baseT },
    tradeoff: {
      n: sumT.placements,
      ev_kzt: sumT.expected_value_kzt,
      budget_kzt: sumT.budget_used_kzt,
      risk_kzt: sumT.expected_risk_kzt,
      ev_lost_per_1000_kzt_budget_saved: savedB > 0 ? r2((lostEv / savedB) * 1000) : null,
      ev_lost_per_1_kzt_risk_reduced: savedR > 0 ? r2(lostEv / savedR) : null,
      added_vs_official: chosen.filter((c) => !official.has(c.p)).length,
      dropped_vs_official: baseCands.filter((c) => !chosen.some((x) => x.p === c.p)).length,
    },
    limits: { budget_kzt: budget, max_risk_kzt: riskLim, scope, min_p: minP, max_per_rep: cap, max_per_outlet: perOutlet },
    limit_usage: budget == null && riskLim == null ? [] : scope === "total" ? [usageFor(null, chosen)] : reps.map((r) => usageFor(r, chosen.filter((c) => c.p.o.rep.rep_id === r))),
    by_rep: agg((c) => c.p.o.rep.rep_id, "rep_id"),
    by_group: agg((c) => c.p.s.group, "group"),
    rows,
  }, notes, ["Стоимость первой партии = упаковка × цена", "Ожидаемая заморозка = (1 − P) × стоимость первой партии", "Ожидаемая польза — оценка, не прибыль и не выручка"]);
}
function frontier(): CommercialBlock<FrontierData> {
  const all = REPS.flatMap((r) => PAIRS.filter((p) => p.o.rep.rep_id === r.rep_id && p.state === "eligible" && p.p_pack >= 0.5 && p.ev > 0).map(candOf));
  const base = totals(REPS.flatMap((r) => NEW_BY_REP.get(r.rep_id)!).map(candOf)).budget_used_kzt;
  const points: FrontierPoint[] = [0, 0.1, 0.2, 0.35, 0.5, 0.65, 0.8, 1].map((f) => {
    const lim = r0(base * f);
    const counts = new Map<string, number>();
    const cs = greedy(all, Number.MAX_SAFE_INTEGER, null, lim, null).filter((c) => {
      const n = counts.get(c.p.o.rep.rep_id) ?? 0;
      if (n >= 15) return false;
      counts.set(c.p.o.rep.rep_id, n + 1);
      return true;
    });
    const t = totals(cs);
    return { fraction: f, budget_limit_kzt: lim, ...t, status: "time_limit", mip_gap: null };
  });
  return block("scenario", "Кривая «бюджет ↔ ожидаемая польза» по всей команде (демо)", { points }, ["Точки посчитаны эвристикой в браузере."]);
}
const COMMERCIAL_INDEX: CommercialIndex = {
  replay: { available: true, status: "accepted", provenance: "historical", headline_ru: "Ретроспектива фильтра (демо)" },
  "dns-quality": { available: true, status: "accepted", provenance: "historical", headline_ru: "Качество списка «не продавать» (демо)" },
  "intervals-quality": { available: true, status: "accepted", provenance: "forecast", headline_ru: "Покрытие P10–P90 (демо)" },
  frontier: { available: true, status: "accepted", provenance: "scenario", headline_ru: "Бюджет ↔ польза (демо)" },
  season: { available: true, status: "accepted", provenance: "scenario", headline_ru: "Сезон декабря (демо)" },
};

/* ---------- CSV ---------- */
function exportCsv(id: string): string {
  const d = repDetail(id);
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["rep_id", "ТП", "outlet_id", "Тип точки", "sku_id", "Товар", "action", "units", "amount_kzt", "kg", "reason"];
  const rows = [
    ...d.current,
    ...d.new.map((r) => ({ ...r, action: "new", outlet_type: r.outlet_type })),
    ...d.do_not_sell,
    ...d.verify,
  ].map((r) => [r.rep_id, d.rep.rep_name, r.outlet_id, r.outlet_type, r.sku_id, r.sku_name, (r as PlanRow).action, r.units, r.amount_kzt, r.kg, r.reason].map(esc).join(","));
  return "﻿" + [head.join(","), ...rows].join("\n");
}

/* ---------- router ---------- */
const filters: OutletFilters = {
  types: [...new Set(OUTLETS.map((o) => o.type))],
  districts: DISTRICTS,
  localities: LOCALITIES,
  groups: GROUPS,
  reps: REPS.map((r) => ({ rep_id: r.rep_id, rep_name: r.rep_name, supervisor_id: r.supervisor_id })),
  supervisors: SUPERVISORS,
};

export function handle(path: string, query: Record<string, string>, method: string, body: unknown): unknown {
  const seg = path.split("?")[0].split("/").filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = seg;
  if (method === "POST") {
    if (a === "simulate") return simulate(body as SimulateRequest);
    if (a === "commercial" && b === "optimize") return optimize((body ?? {}) as Record<string, unknown>);
    throw notFound(`Путь /${seg.join("/")}`);
  }
  switch (a) {
    case "health":
      return { status: "ok", artifacts: true };
    case "meta":
      return META;
    case "overview":
      return overview();
    case "outlets":
      if (!b) return outlets(query);
      if (b === "filters") return filters;
      return outletDetail(b);
    case "products":
      return b ? productDetail(b) : [...productRows.values()];
    case "forecast":
      return forecast(query.outlet_id ?? "", query.sku_id ?? "");
    case "reps":
      if (!b) return REPS.map(repRow);
      if (c === "export.csv") return exportCsv(b);
      return repDetail(b);
    case "risk":
      return risk(query);
    case "model":
      return model();
    case "supervisors":
      if (!b) return SUPERVISORS.map(supRow);
      if (!SUPERVISORS.includes(b)) throw notFound(`Супервайзер ${b}`);
      return {
        supervisor: supRow(b),
        reps: REPS.filter((r) => r.supervisor_id === b).map(repRow),
        top_new: [...NEW_SET].filter((p) => p.o.rep.supervisor_id === b).sort((x, y) => y.ev - x.ev).slice(0, 10).map((p) => rec(p)),
        top_risks: PAIRS.filter((p) => p.state === "dns" && p.o.rep.supervisor_id === b).slice(0, 10).map((p) => planRow(p, "do_not_sell")),
      } satisfies SupervisorDetail;
    case "segments":
      return segments(b ?? "");
    case "commercial":
      if (!b) return COMMERCIAL_INDEX;
      if (b === "replay") return replay();
      if (b === "dns-quality") return dnsQuality();
      if (b === "intervals-quality") return intervals();
      if (b === "season") return season();
      if (b === "optimize" && c === "frontier") return frontier();
      break;
  }
  throw notFound(`Путь /${seg.join("/")}`);
}
