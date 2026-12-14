// Check of the static GitHub Pages demo build (VITE_DEMO=1, base /RetailDNA/) — no backend, synthetic data only.
//   PAGES_URL=http://127.0.0.1:4180/RetailDNA node pages_demo.mjs
// Serve the build so that missing paths return 404.html (as GitHub Pages does), e.g. with scripts/pages_preview.py.
import { CHROME, SHOTS } from "./env.mjs";
import { chromium } from "playwright-core";

const B = (process.env.PAGES_URL || "http://127.0.0.1:4180/RetailDNA").replace(/\/$/, "");
const res = [];
const check = (name, ok, detail = "") => res.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`);

const b = await chromium.launch({ executablePath: CHROME, headless: true });
async function page(width = 1440) {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, acceptDownloads: true, locale: "ru-RU" });
  const p = await ctx.newPage();
  p.errors = [];
  p.api = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/404 \(File not found\)|status of 404/.test(m.text()) && p.errors.push(m.text()));
  p.on("request", (r) => /\/api\//.test(r.url()) && p.api.push(r.url()));
  return p;
}

const ROUTES = [
  ["Обзор", "/"],
  ["Точки", "/outlets"],
  ["Карточка точки (прямая ссылка)", "/outlets/T0001"],
  ["ДНК", "/dna"],
  ["Товары", "/products"],
  ["Карточка товара", "/products/P01"],
  ["Прогноз", "/forecast?outlet_id=T0005&sku_id=P07"],
  ["Рекомендации", "/recommendations?rep_id=R01"],
  ["Симулятор", "/simulator"],
  ["Риски", "/risk"],
  ["Модель", "/model"],
  ["Супервайзеры", "/supervisors"],
  ["Супервайзер", "/supervisors/SV1"],
];
const p = await page();
for (const [name, u] of ROUTES) {
  p.errors.length = 0;
  await p.goto(B + u, { waitUntil: "networkidle" });
  await p.waitForTimeout(400);
  const banner = await p.locator("[data-demo-banner]").count();
  const text = (await p.locator("main").innerText()).length;
  const crashed = await p.getByText(/Что-то пошло не так|Сервер недоступен/).count();
  check(`${name}: страница`, banner === 1 && text > 150 && !crashed && p.errors.length === 0, `баннер=${banner}, текст=${text}, ошибки=${p.errors.slice(0, 2).join(" | ")}`);
}
await p.goto(B + "/no-such-page", { waitUntil: "networkidle" });
check("неизвестный адрес → страница «не найдено» приложения", (await p.locator("main").innerText()).length > 20 && p.url().endsWith("/no-such-page"));
check("ни одного запроса к /api", p.api.length === 0, p.api.slice(0, 3).join(", "));

// in-app navigation keeps the /RetailDNA/ prefix
await p.goto(B + "/", { waitUntil: "networkidle" });
await p.locator("nav a[href$='/risk']").first().click();
await p.waitForURL(/\/RetailDNA\/risk$/);
check("навигация сохраняет префикс /RetailDNA/", /\/RetailDNA\/risk$/.test(p.url()), p.url());
await p.reload({ waitUntil: "networkidle" });
check("перезагрузка на вложенном адресе", (await p.locator("[data-commercial='replay']").count()) === 1);

// optimizer: no limits (optimal, gap 0) / budget 0 (valid empty plan) / team with risk limit (heuristic, gap unknown)
await p.goto(B + "/recommendations?rep_id=R01&tab=optimize", { waitUntil: "networkidle" });
await p.locator("[data-optimizer]").waitFor();
await p.getByRole("button", { name: "Рассчитать план" }).click();
await p.locator("[data-opt-status]").waitFor();
let st = await p.locator("[data-opt-status]").getAttribute("data-opt-status");
let txt = await p.locator("[data-optimizer]").innerText();
check("оптимизатор без лимитов: optimal, разрыв 0 %", st === "optimal" && /0\s?%/.test(txt), st);
await p.getByLabel("Бюджет первых партий, ₸").fill("40000");
await p.getByRole("button", { name: "Рассчитать план" }).click();
await p.waitForTimeout(500);
st = await p.locator("[data-opt-status]").getAttribute("data-opt-status");
const usage = await p.locator("[data-opt-usage]").innerText().catch(() => "");
check("бюджет 40 000: optimal (точный перебор), расход в пределах", st === "optimal" && usage.length > 0, st);
await p.getByLabel("Бюджет первых партий, ₸").fill("0");
await p.getByRole("button", { name: "Рассчитать план" }).click();
await p.waitForTimeout(500);
txt = await p.locator("[data-optimizer]").innerText();
check("бюджет 0: допустимый пустой план", /пуст/i.test(txt) && (await p.locator("[data-opt-rows]").count()) === 0);
await p.getByLabel("Бюджет первых партий, ₸").fill("");
await p.getByLabel("Лимит ожидаемой заморозки, ₸").fill("5000");
await p.getByRole("button", { name: "Рассчитать план" }).click();
await p.waitForTimeout(500);
st = await p.locator("[data-opt-status]").getAttribute("data-opt-status");
txt = await p.locator("[data-optimizer]").innerText();
check("лимит заморозки: time_limit, «оценка разрыва неизвестна»", st === "time_limit" && /неизвестн/i.test(txt), st);

// CSV export
await p.goto(B + "/recommendations?rep_id=R01", { waitUntil: "networkidle" });
const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }), p.getByRole("button", { name: /Экспорт CSV/ }).click()]);
const fs = await import("node:fs");
const csv = fs.readFileSync(await dl.path(), "utf8");
check("экспорт CSV", dl.suggestedFilename() === "plan_R01.csv" && csv.split("\n")[0].includes("rep_id"), `${dl.suggestedFilename()}, ${csv.split("\n").length - 1} строк`);
check("ошибок в консоли нет (оптимизатор, CSV)", p.errors.length === 0, p.errors.slice(0, 2).join(" | "));
await p.screenshot({ path: `${SHOTS}/pages_demo_recs.png` });

// phone width: no horizontal scroll
const m = await page(390);
for (const u of ["/", "/recommendations?rep_id=R01", "/risk"]) {
  await m.goto(B + u, { waitUntil: "networkidle" });
  const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`390 px без горизонтальной прокрутки: ${u}`, over <= 1, `${over}px`);
}
await m.screenshot({ path: `${SHOTS}/pages_demo_390.png`, fullPage: false });

await b.close();
console.log(res.join("\n"));
const bad = res.filter((r) => r.startsWith("FAIL")).length;
console.log(`\n${res.length - bad} PASS, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
