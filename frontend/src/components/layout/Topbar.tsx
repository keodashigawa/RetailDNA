import { useLocation, useNavigate } from "react-router-dom";
import { ChevronRight, Menu } from "lucide-react";
import { LANGS, useI18n } from "@/i18n";
import { sectionKeyFor, titleKeyFor } from "@/config/navigation";
import { useHealth } from "@/hooks/queries";
import { OutletCombobox } from "@/features/outlets/OutletCombobox";
import { Segmented } from "../ui/segmented";
import { Tooltip } from "../ui/tooltip";
import { BrandMark } from "./BrandMark";
import { cn } from "@/utils/cn";
import { DEMO } from "@/services/api";

/** Real API state from GET /api/health (polled every 30 s). */
function ApiStatus() {
  const { t } = useI18n();
  const health = useHealth();
  const state = health.isLoading ? "checking" : health.data?.status === "ok" && health.data.artifacts !== false ? "ok" : "down";
  if (DEMO)
    return (
      <Tooltip content={t("topbar.apiDemoHint")}>
        <div role="status" tabIndex={0} data-api-demo className="flex h-8 items-center gap-2 rounded-full border border-scenario/25 bg-scenario-soft px-3 text-[12.5px] font-medium text-scenario">
          <span className="h-2 w-2 rounded-full bg-scenario" aria-hidden />
          <span className="hidden whitespace-nowrap lg:inline">{t("topbar.apiDemo")}</span>
          <span className="sr-only lg:hidden">{t("topbar.apiDemo")}</span>
        </div>
      </Tooltip>
    );
  const label = state === "ok" ? t("topbar.apiOk") : state === "down" ? t("topbar.apiDown") : t("topbar.apiChecking");
  return (
    <Tooltip content={state === "down" ? t("common.apiUnavailable") : t("topbar.provenanceHint")}>
      <div
        role="status"
        tabIndex={0}
        className={cn(
          "flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] font-medium",
          state === "ok" && "border-success/25 bg-success-soft text-success-strong",
          state === "down" && "border-danger/25 bg-danger-soft text-danger-strong",
          state === "checking" && "border-line bg-subtle text-ink-muted",
        )}
      >
        <span className="relative flex h-2 w-2" aria-hidden>
          <span
            className={cn(
              "h-2 w-2 rounded-full",
              state === "ok" ? "bg-success" : state === "down" ? "bg-danger" : "bg-ink-faint",
            )}
          />
        </span>
        <span className="hidden whitespace-nowrap lg:inline">{label}</span>
        <span className="sr-only lg:hidden">{label}</span>
      </div>
    </Tooltip>
  );
}

export function Topbar({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const { t, lang, setLang } = useI18n();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const section = sectionKeyFor(pathname);
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-surface/90 sm:px-6 lg:px-8">
      {onOpenMenu && (
        <button
          type="button"
          onClick={onOpenMenu}
          className="-ml-1 flex h-9 w-9 items-center justify-center rounded-md text-ink-soft hover:bg-subtle hover:text-ink md:hidden"
          aria-label={t("nav.openMenu")}
        >
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      )}
      <BrandMark size={28} className="md:hidden" />
      <nav aria-label={t("nav.breadcrumbs")} className="min-w-0">
        <ol className="flex min-w-0 items-center gap-1.5 text-[14px]">
          {section && (
            <li className="hidden items-center gap-1.5 text-ink-muted sm:flex">
              {t(section)}
              <ChevronRight className="h-3.5 w-3.5 text-ink-faint" aria-hidden />
            </li>
          )}
          <li className="truncate font-semibold text-ink" aria-current="page">
            {t(titleKeyFor(pathname))}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <OutletCombobox
          className="hidden w-[220px] md:block xl:w-[300px]"
          inputClassName="h-9 bg-subtle"
          placeholder={t("topbar.searchPlaceholder")}
          ariaLabel={t("topbar.searchPlaceholder")}
          clearOnSelect
          onSelect={(o) => navigate(`/outlets/${encodeURIComponent(o.outlet_id)}`)}
        />
        <ApiStatus />
        <Segmented
          className="hidden sm:inline-flex"
          size="xs"
          ariaLabel={t("nav.language")}
          options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
          value={lang}
          onChange={setLang}
        />
      </div>
    </header>
  );
}
