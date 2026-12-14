import type {
  Forecast,
  Health,
  Meta,
  ModelReport,
  OutletDetail,
  OutletFilters,
  OutletQuery,
  OutletRow,
  Overview,
  Paged,
  ProductDetail,
  ProductRow,
  RepDetail,
  RepRow,
  RiskKind,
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
  FrontierData,
  IntervalsQualityData,
  OptimizeData,
  OptimizeRequest,
  ReplayData,
  SeasonData,
} from "@/types/commercial";
import { translate, type TKey } from "@/i18n";
import { formatLang } from "@/utils/format";

/** Messages created on the client follow the current UI language; `detail` texts from the API are shown as sent. */
const tr = (key: TKey, vars?: Record<string, string | number>) => translate(formatLang(), key, vars);

export const API_BASE = "/api";

/** Static demo build (GitHub Pages): no backend — answers come from the synthetic in-browser generator. */
export const DEMO = import.meta.env.VITE_DEMO === "1";

async function demoCall(path: string, method: string, params?: Params, body?: unknown): Promise<unknown> {
  const { handle, MockHttpError } = await import("@/demo/mockApi");
  const query: Record<string, string> = {};
  Object.entries(params ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") query[k] = typeof v === "boolean" ? (v ? "1" : "0") : String(v);
  });
  try {
    return handle(path, query, method, body === undefined ? undefined : JSON.parse(JSON.stringify(body)));
  } catch (e) {
    if (e instanceof MockHttpError) throw new ApiError(e.status, e.detail);
    throw e;
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type Params = Record<string, string | number | boolean | null | undefined>;

export function buildQuery(params?: Params): string {
  if (!params) return "";
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    sp.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
  });
  const s = sp.toString();
  return s ? `?${s}` : "";
}

interface RequestOptions {
  params?: Params;
  method?: "GET" | "POST";
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (DEMO) {
    if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    return (await demoCall(path, opts.method ?? "GET", opts.params, opts.body)) as T;
  }
  const url = `${API_BASE}${path}${buildQuery(opts.params)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers: opts.body !== undefined ? { "Content-Type": "application/json", Accept: "application/json" } : { Accept: "application/json" },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError(0, tr("errors.serverDown"));
  }
  if (!res.ok) {
    let detail = tr("errors.http", { status: res.status });
    try {
      const data = await res.json();
      if (typeof data?.detail === "string") detail = data.detail;
      else if (Array.isArray(data?.detail)) detail = data.detail.map((d: { msg?: string }) => d?.msg ?? "").filter(Boolean).join("; ") || detail;
    } catch {
      /* non-JSON error body (e.g. proxy 502/504) */
      if (res.status >= 502 && res.status <= 504) detail = tr("errors.serverDown");
    }
    throw new ApiError(res.status, detail);
  }
  const ct = res.headers.get("content-type") ?? "";
  if (!ct.includes("json")) {
    throw new ApiError(res.status, tr("errors.notJson"));
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

export const api = {
  health: (signal?: AbortSignal) => request<Health>("/health", { signal }),
  meta: (signal?: AbortSignal) => request<Meta>("/meta", { signal }),
  overview: (signal?: AbortSignal) => request<Overview>("/overview", { signal }),

  outlets: (q: OutletQuery, signal?: AbortSignal) => request<Paged<OutletRow>>("/outlets", { params: { ...q }, signal }),
  outletFilters: (signal?: AbortSignal) => request<OutletFilters>("/outlets/filters", { signal }),
  outlet: (id: string, signal?: AbortSignal) => request<OutletDetail>(`/outlets/${enc(id)}`, { signal }),

  products: (signal?: AbortSignal) => request<ProductRow[]>("/products", { signal }),
  product: (id: string, signal?: AbortSignal) => request<ProductDetail>(`/products/${enc(id)}`, { signal }),

  forecast: (outletId: string, skuId: string, signal?: AbortSignal) =>
    request<Forecast>("/forecast", { params: { outlet_id: outletId, sku_id: skuId }, signal }),

  simulate: (body: SimulateRequest) => request<SimulateResponse>("/simulate", { method: "POST", body }),

  reps: (signal?: AbortSignal) => request<RepRow[]>("/reps", { signal }),
  rep: (id: string, signal?: AbortSignal) => request<RepDetail>(`/reps/${enc(id)}`, { signal }),
  repExportUrl: (id: string) => `${API_BASE}/reps/${enc(id)}/export.csv`,

  risk: (q: { kind?: RiskKind; page?: number; page_size?: number }, signal?: AbortSignal) =>
    request<RiskResponse>("/risk", { params: q, signal }),

  model: (signal?: AbortSignal) => request<ModelReport>("/model", { signal }),

  supervisors: (signal?: AbortSignal) => request<SupervisorRow[]>("/supervisors", { signal }),
  supervisor: (id: string, signal?: AbortSignal) => request<SupervisorDetail>(`/supervisors/${enc(id)}`, { signal }),

  segments: (skuId: string, signal?: AbortSignal) => request<SegmentsResponse>(`/segments/${enc(skuId)}`, { signal }),

  /* Commercial blocks v1.5 (API_COMMERCIAL.md). A missing endpoint (404) = block not available. */
  commercial: (signal?: AbortSignal) => request<CommercialIndex>("/commercial", { signal }),
  replay: (signal?: AbortSignal) => request<CommercialBlock<ReplayData>>("/commercial/replay", { signal }),
  dnsQuality: (signal?: AbortSignal) => request<CommercialBlock<DnsQualityData>>("/commercial/dns-quality", { signal }),
  intervalsQuality: (signal?: AbortSignal) => request<CommercialBlock<IntervalsQualityData>>("/commercial/intervals-quality", { signal }),
  season: (signal?: AbortSignal) => request<CommercialBlock<SeasonData>>("/commercial/season", { signal }),
  frontier: (signal?: AbortSignal) => request<CommercialBlock<FrontierData>>("/commercial/optimize/frontier", { signal }),
  optimize: (body: OptimizeRequest, signal?: AbortSignal) =>
    request<CommercialBlock<OptimizeData>>("/commercial/optimize", { method: "POST", body, signal }),
};

/** Download a file from the API, surfacing errors as ApiError. */
export async function downloadFile(url: string, filename: string): Promise<void> {
  if (DEMO && url.startsWith(API_BASE)) {
    const csv = String(await demoCall(url.slice(API_BASE.length), "GET"));
    saveBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), filename);
    return;
  }
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new ApiError(0, tr("errors.serverDown"));
  }
  if (!res.ok) {
    let detail = tr("errors.http", { status: res.status });
    try {
      const d = await res.json();
      if (typeof d?.detail === "string") detail = d.detail;
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, detail);
  }
  saveBlob(await res.blob(), filename);
}

function saveBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
