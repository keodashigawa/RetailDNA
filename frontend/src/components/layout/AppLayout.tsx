import { Suspense, useEffect, useState } from "react";
import { useLocation, useNavigate, useOutlet } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Sidebar, NavList, DataPeriod } from "./Sidebar";
import { Topbar } from "./Topbar";
import { PageSkeleton } from "./PageSkeleton";
import { BrandMark, Wordmark } from "./BrandMark";
import { Sheet } from "../ui/sheet";
import { Segmented } from "../ui/segmented";
import { STORAGE } from "@/config/storage";
import { ErrorBoundary } from "../ErrorBoundary";
import { OutletCombobox } from "@/features/outlets/OutletCombobox";
import { LANGS, useI18n } from "@/i18n";
import { DEMO } from "@/services/api";

const KEY = STORAGE.sidebarCollapsed;

function readCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved !== null) return saved === "1";
  } catch {
    /* storage unavailable */
  }
  return window.innerWidth < 1280;
}

export function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const { t, lang, setLang } = useI18n();
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [drawer, setDrawer] = useState(false);

  // Tablets (768–1023 px) get the icon rail; phones get the drawer.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const onChange = () => mq.matches && setCollapsed(true);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setDrawer(false);
  }, [pathname]);

  const toggle = () =>
    setCollapsed((c) => {
      try {
        localStorage.setItem(KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });

  // Animate per top-level section, not per query-string change.
  const sectionKey = pathname.split("/").slice(0, 3).join("/");

  return (
    <div className="flex min-h-screen bg-canvas">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 text-[14px] font-medium text-ink shadow-pop focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t("common.skipToContent")}
      </a>
      <Sidebar collapsed={collapsed} onToggle={toggle} />

      <Sheet open={drawer} onOpenChange={setDrawer} side="left" title={t("nav.menu")} hideHeader className="w-[min(300px,86vw)]">
        <div className="flex h-full flex-col">
          <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-5">
            <BrandMark />
            <Wordmark />
          </div>
          <div className="border-b border-line p-3">
            <OutletCombobox
              placeholder={t("topbar.searchPlaceholder")}
              ariaLabel={t("topbar.searchPlaceholder")}
              clearOnSelect
              onSelect={(o) => navigate(`/outlets/${encodeURIComponent(o.outlet_id)}`)}
            />
          </div>
          <NavList onNavigate={() => setDrawer(false)} idPrefix="drawer" />
          <div className="space-y-3 border-t border-line p-3">
            <DataPeriod />
            <div className="flex items-center justify-between px-1">
              <span className="text-[13px] text-ink-muted">{t("nav.language")}</span>
              <Segmented size="xs" ariaLabel={t("nav.language")} options={LANGS.map((l) => ({ value: l.code, label: l.label }))} value={lang} onChange={setLang} />
            </div>
          </div>
        </div>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {DEMO && (
          <div role="note" data-demo-banner className="border-b border-line bg-scenario-soft px-4 py-1.5 text-[12.5px] leading-snug text-ink-soft sm:px-6 lg:px-8">
            <span className="mr-2 rounded bg-scenario px-1.5 py-px text-[11px] font-semibold uppercase tracking-wide text-white">{t("common.demoBadge")}</span>
            {t("common.demoBanner")}
          </div>
        )}
        <Topbar onOpenMenu={() => setDrawer(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-content flex-1 px-4 py-4 outline-none sm:px-6 sm:py-6 lg:px-8 lg:py-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={sectionKey}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
            >
              <ErrorBoundary resetKey={pathname} lang={lang}>
                <Suspense fallback={<PageSkeleton />}>{outlet}</Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}
