import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import "@/i18n";
import { currentLang, switchLang } from "@/i18n";
import {
  Activity,
  Bell,
  BookMarked,
  History,
  Grid3x3,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  Search,
  CalendarClock,
  Settings,
  ShieldCheck,
  Sun,
  TriangleAlert,
} from "lucide-react";
import { api, type HealthResponse, type TopologyResponse } from "@/lib/api";
import { cn, formatUptime } from "@/lib/ops";
import ApprovalModal from "@/components/ApprovalModal";
import { useApprovalPolling, useApprovalSnapshot } from "@/lib/approvalPoller";

const OverviewPage = lazy(() => import("@/pages/OverviewPage"));
const TopologyPage = lazy(() => import("@/pages/TopologyPage"));
const RunbooksPage = lazy(() => import("@/pages/RunbooksPage"));
const MatrixPage = lazy(() => import("@/pages/MatrixPage"));
const IncidentsPage = lazy(() => import("@/pages/IncidentsPage"));
const ApprovalsPage = lazy(() => import("@/pages/ApprovalsPage"));
const AuditPage = lazy(() => import("@/pages/AuditPage"));
const ChatPage = lazy(() => import("@/pages/ChatPage"));
const MonitoringPage = lazy(() => import("@/pages/MonitoringPage"));
const SchedulesPage = lazy(() => import("@/pages/SchedulesPage"));
const RegistrePage = lazy(() => import("@/pages/RegistrePage"));

interface NavItem {
  path: string;
  /** i18n key (common.nav.*) resolved at render time. */
  label: string;
  icon: typeof LayoutDashboard;
}

/** Doubao menu, 9 items: 9 route pages. */
const NAV_ITEMS: NavItem[] = [
  { path: "/chat", label: "common.nav.chat", icon: MessageSquare },
  { path: "/overview", label: "common.nav.overview", icon: LayoutDashboard },
  { path: "/topology", label: "common.nav.topology", icon: Network },
  { path: "/runbooks", label: "common.nav.runbooks", icon: ScrollText },
  { path: "/schedules", label: "common.nav.schedules", icon: CalendarClock },
  { path: "/registre", label: "common.nav.registre", icon: BookMarked },
  { path: "/matrix", label: "common.nav.matrix", icon: Grid3x3 },
  { path: "/incidents", label: "common.nav.incidents", icon: TriangleAlert },
  { path: "/approvals", label: "common.nav.approvals", icon: ShieldCheck },
  { path: "/audit", label: "common.nav.audit", icon: History },
  { path: "/monitoring", label: "common.nav.monitoring", icon: Activity },
];

const NAV_GROUPS: Array<{ id: "operate" | "respond" | "observe"; paths: string[] }> = [
  { id: "operate", paths: ["/chat", "/overview", "/topology", "/runbooks", "/schedules", "/registre", "/matrix"] },
  { id: "respond", paths: ["/incidents", "/approvals"] },
  { id: "observe", paths: ["/audit", "/monitoring"] },
];

const THEME_KEY = "vigil-console-theme";

function useConsoleTheme() {
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch { /* ignore */ }
  }, [dark]);
  const toggle = useCallback(() => setDark((v) => !v), []);
  return { dark, toggle };
}

/** zh | EN language switcher — flips i18n language, persisted to localStorage. */
function LangSwitch() {
  const { t } = useTranslation();
  const lang = currentLang();
  return (
    <button
      type="button"
      onClick={() => switchLang(lang === "zh" ? "en" : "zh")}
      aria-label={t("common.language")}
      title={t("common.language")}
      className="flex h-8 items-center justify-center rounded-md px-1.5 text-xs font-medium text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)] hover:text-[var(--vigil-text)]"
    >
      {lang === "zh" ? t("common.langEn") : t("common.langZh")}
    </button>
  );
}

export default function App() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { dark, toggle } = useConsoleTheme();

  // Header data: env label (first cluster) + API health + uptime
  const [headerMeta, setHeaderMeta] = useState<{ env: string; apiOk: boolean; uptime: string; version: string; authRequired: boolean }>({
    env: "",
    apiOk: true,
    uptime: "-",
    version: "",
    authRequired: false,
  });
  useEffect(() => {
    let alive = true;
    Promise.all([api.getHealth().catch(() => null), api.getTopology().catch(() => null)])
      .then(([health, topo]) => {
        if (!alive) return;
        const h = health as HealthResponse | null;
        const topoResp = topo as TopologyResponse | null;
        setHeaderMeta({
          apiOk: h?.ok !== false,
          uptime: formatUptime(h?.uptime_seconds),
          version: h?.version ?? "",
          authRequired: h?.auth_required === true,
          env:
            topoResp && topoResp.ok && topoResp.data && topoResp.data.clusters.length > 0
              ? topoResp.data.clusters[0].name
              : "",
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Pending approval count (header badge + bell badge; batch 34: live via global polling)
  const approvalPoll = useApprovalPolling();

  // Sidebar: 60px icons-only by default, expandable to 200px
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem("vigil-sidebar-collapsed");
      if (saved === "0") return false;
      if (saved === "1") return true;
    } catch { /* ignore */ }
    return typeof window !== "undefined" ? window.innerWidth < 1024 : true;
  });
  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("vigil-sidebar-collapsed", next ? "1" : "0");
      } catch { /* ignore */ }
      return next;
    });
  }, []);

  // Global search (Enter jumps to topology with q)
  const [globalQuery, setGlobalQuery] = useState("");
  const goSearch = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      const q = globalQuery.trim();
      navigate(q ? `/topology?q=${encodeURIComponent(q)}` : "/topology");
    },
    [globalQuery, navigate],
  );

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden">
      {/* Top header (h-14, Doubao layout) */}
      {/* 顶栏的 backdrop-filter 会建立 stacking context；不显式抬高层级时，
          下拉菜单（设置/审批铃）会被后面渲染的页面卡片（.page-header > * 的 z-index）
          盖住。z-40 低于抽屉/模态（z-50 及以上），只压过普通页面内容。 */}
      <header className="app-header relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--vigil-border)] px-4">
        <div className="flex w-[220px] shrink-0 items-center gap-2">
          <button type="button" onClick={() => navigate("/overview")} className="flex items-center gap-2.5" aria-label="Vigil">
            <span className="flex size-8 items-center justify-center rounded-[10px] bg-[var(--vigil-accent-bg)] ring-1 ring-[var(--vigil-border)]">
              <img src="/favicon.png" alt="" className="size-4 rounded" />
            </span>
            <span className="flex flex-col items-start leading-none">
              <span className="text-[15px] font-semibold tracking-tight" style={{ color: "var(--vigil-text)" }}>
                Vigil
              </span>
              <span className="mt-1 hidden text-[8px] font-semibold uppercase tracking-[0.18em] text-[var(--vigil-muted)] sm:block">
                Ops console
              </span>
            </span>
          </button>
          {headerMeta.env && (
            <span className="hidden text-sm text-[var(--vigil-muted)] md:inline">{headerMeta.env}</span>
          )}
        </div>

        <form onSubmit={goSearch} className="relative hidden w-full max-w-xl flex-1 sm:block">
          <div className="flex h-8 items-center gap-2 rounded-md border border-[var(--vigil-border)] bg-[var(--vigil-muted-bg)] px-3 transition-[border-color,box-shadow] ease-out duration-150 focus-within:border-[var(--vigil-primary)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--vigil-primary)_22%,transparent)]">
            <Search className="size-3.5 shrink-0 text-[var(--vigil-muted)]" />
            <input
              value={globalQuery}
              onChange={(e) => setGlobalQuery(e.target.value)}
              placeholder={t("common.searchPlaceholder")}
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-[var(--vigil-text)] outline-none placeholder:text-[var(--vigil-muted)]/60"
            />
          </div>
        </form>

        <div className="ml-auto flex items-center gap-3 text-sm">
          {/* API healthy */}
          <span
            className={cn("vigil-badge vigil-header-meta hidden lg:inline-flex", headerMeta.apiOk ? "text-[var(--vigil-ok)]" : "text-[var(--vigil-error)]")}
            title={t("common.apiHealthTitle")}
          >
            <span className={cn("vigil-status-dot", headerMeta.apiOk ? "dot-ok" : "dot-error")} />
            API {headerMeta.apiOk ? "Healthy" : "Degraded"}
          </span>

          {/* Pending approvals (click → approval center) */}
          <button
            type="button"
            onClick={() => navigate("/approvals")}
            title={t("common.approvalsBadgeTitle")}
            className="vigil-badge vigil-header-meta hidden lg:inline-flex hover:bg-[var(--vigil-muted-bg)]"
          >
            Approvals {approvalPoll.total}
          </button>

          {/* Agent uptime */}
          <span className="vigil-badge vigil-header-meta hidden lg:inline-flex">Agent upt: {headerMeta.uptime}</span>

          {/* Light/dark toggle */}
          <button
            type="button"
            onClick={toggle}
            aria-label={dark ? t("common.themeToLight") : t("common.themeToDark")}
            title={dark ? t("common.themeToLight") : t("common.themeToDark")}
            className="flex size-8 items-center justify-center rounded-md text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)]"
          >
            {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>

          {/* zh/EN language switch (persisted to localStorage) */}
          <LangSwitch />

          {/* Approval notifications (bell + count badge + dropdown, jumps to approval center) */}
          <ApprovalBell />

          {/* Settings menu (theme + version, no upstream-pages entry) */}
          <SettingsMenu dark={dark} onToggleTheme={toggle} authRequired={headerMeta.authRequired} />
        </div>
      </header>

      <div className="flex min-h-0 min-w-0 flex-1">
        {/* Left narrow sidebar (60px icons-only by default, expandable to 200px) */}
        <aside
          className={cn(
            "app-sidebar flex shrink-0 flex-col border-r border-[var(--vigil-border)] py-3",
            collapsed ? "w-[60px]" : "w-[220px]",
          )}
        >
          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-2">
            {NAV_GROUPS.map((group) => (
              <div key={group.id} className="flex flex-col gap-0.5">
                {!collapsed && (
                  <div className="px-2 pb-1 pt-2 text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--vigil-muted)]">
                    {t(`common.navGroup.${group.id}`)}
                  </div>
                )}
                {NAV_ITEMS.filter((item) => group.paths.includes(item.path)).map((item) => {
                  const active = pathname === item.path || pathname.startsWith(item.path + "/");
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      title={collapsed ? t(item.label) : undefined}
                      onClick={() => {
                        // Clicking the active nav item = back to overview.
                        if (active) navigate("/overview");
                      }}
                      className={cn(
                        "flex h-9 items-center rounded-[9px]",
                        "transition-[background-color,color,box-shadow] ease-out duration-150",
                        collapsed ? "mx-auto w-10 justify-center" : "w-full gap-2.5 px-2.5",
                        active
                          ? "bg-gradient-to-r from-[var(--vigil-primary)]/14 to-transparent text-[var(--vigil-primary)] shadow-[inset_3px_0_0_var(--vigil-primary)]"
                          : "text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)] hover:text-[var(--vigil-text)]",
                      )}
                    >
                      <Icon className="size-[18px] shrink-0" />
                      {!collapsed && <span className="truncate text-[13px] font-medium">{t(item.label)}</span>}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="flex flex-col items-center gap-1.5 pt-2">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label={collapsed ? t("common.sidebarExpand") : t("common.sidebarCollapse")}
              className="flex size-8 items-center justify-center rounded-md text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)]"
            >
              {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </button>
            {/* task28 P0.2：侧栏页脚版本行（版本读自 /api/status，不进 i18n 硬编码） */}
            {headerMeta.version ? (
              <span
                data-testid="sidebar-version"
                title={headerMeta.version}
                className={cn(
                  "font-mono text-[10px] leading-none text-[var(--vigil-muted)]",
                  collapsed && "sr-only",
                )}
              >
                v{headerMeta.version}
              </span>
            ) : null}
          </div>
        </aside>

        {/* Main content */}
        <main className="vigil-app-bg flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <Suspense
              fallback={
                <div className="flex min-h-[40vh] items-center justify-center text-sm text-[var(--vigil-muted)]">
                  {t("common.loading")}
                </div>
              }
            >
              <Routes>
                <Route path="/" element={<Navigate to="/overview" replace />} />
                <Route path="/chat" element={<ChatPage />} />
                <Route path="/overview" element={<OverviewPage />} />
                <Route path="/topology" element={<TopologyPage />} />
                <Route path="/runbooks" element={<RunbooksPage />} />
                <Route path="/schedules" element={<SchedulesPage />} />
                <Route path="/registre" element={<RegistrePage />} />
                <Route path="/matrix" element={<MatrixPage />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/approvals" element={<ApprovalsPage />} />
                <Route path="/audit" element={<AuditPage />} />
                <Route path="/monitoring" element={<MonitoringPage />} />
                <Route path="*" element={<Navigate to="/overview" replace />} />
              </Routes>
            </Suspense>
          </div>
        </main>
      </div>

      {/* Global approval modal (batch 34): visible on any route; decisions independent of chat-page approval cards */}
      <ApprovalModal />
    </div>
  );
}

/** Approval notifications: bell + count badge; the dropdown lists pending approvals and jumps to the approval center. */
function ApprovalBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // Batch 34: bell badge/dropdown hooked to the global polling snapshot, reflecting pending approvals live.
  const poll = useApprovalSnapshot();
  const count = poll.total;
  const items = poll.approvals.slice(0, 5);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      const el = ref.current;
      if (el && !el.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("common.bellAria")}
        title={t("common.bellTitle", { n: count })}
        aria-expanded={open}
        className="relative flex size-8 items-center justify-center rounded-md text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)]"
      >
        <Bell className="size-4" />
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-semibold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-80 rounded-md border border-[var(--vigil-border)] bg-[var(--vigil-card)] p-1 shadow-[var(--vigil-shadow)]">
          <div className="px-2.5 py-1.5 text-[11px] font-medium tracking-wide text-[var(--vigil-muted)]">
            {t("common.bellHeading", { n: count })}
          </div>
          {items.length === 0 ? (
            <div className="px-2.5 py-3 text-center text-xs text-[var(--vigil-muted)]">{t("common.bellEmpty")}</div>
          ) : (
            items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate("/approvals");
                  setOpen(false);
                }}
                className="flex w-full flex-col gap-0.5 rounded px-2.5 py-1.5 text-left hover:bg-[var(--vigil-muted-bg)]"
              >
                <span className="truncate font-mono text-xs text-[var(--vigil-text)]">{item.command}</span>
                <span className="text-[11px] text-[var(--vigil-muted)]">
                  {item.env ? `${item.env} · ` : ""}
                  {item.grade ? `L${item.grade} · ` : ""}
                  {item.id}
                </span>
              </button>
            ))
          )}
          <div className="mt-1 border-t border-[var(--vigil-border)] pt-1">
            <button
              type="button"
              onClick={() => {
                navigate("/approvals");
                setOpen(false);
              }}
              className="vigil-link w-full px-2.5 py-1 text-left text-xs"
            >
              {t("common.bellOpen")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SettingsMenu({ dark, onToggleTheme, authRequired }: { dark: boolean; onToggleTheme: () => void; authRequired: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const [version, setVersion] = useState<string>("-");

  useEffect(() => {
    api.getStatus().then((st) => {
      if (st.version) setVersion(st.version);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      const el = ref.current;
      if (el && !el.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={t("common.settingsAria")}
        aria-expanded={open}
        title={t("common.settingsTitle")}
        className="flex size-8 items-center justify-center rounded-md text-[var(--vigil-muted)] hover:bg-[var(--vigil-muted-bg)]"
      >
        <Settings className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-52 rounded-md border border-[var(--vigil-border)] bg-[var(--vigil-card)] p-1 shadow-[var(--vigil-shadow)]">
          <div className="px-2.5 py-1.5 text-[11px] font-medium tracking-wide text-[var(--vigil-muted)]">
            {t("common.settings")}
          </div>
          <MenuRow
            label={dark ? t("common.themeMenuDark") : t("common.themeMenuLight")}
            onClick={() => {
              onToggleTheme();
              setOpen(false);
            }}
          />
          <MenuRow label={t("common.versionLabel", { version })} onClick={() => setOpen(false)} />
          {authRequired && (
            <>
              <div className="my-1 border-t border-[var(--vigil-border)]" />
              <form method="post" action={`${typeof window !== "undefined" ? window.__VIGIL_BASE_PATH__ ?? "" : ""}/auth/logout`}>
                <button
                  type="submit"
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-sm text-[var(--vigil-error)] hover:bg-[var(--vigil-muted-bg)]"
                >
                  <LogOut className="size-3.5" />
                  {t("common.logout")}
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function MenuRow({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center rounded px-2.5 py-1.5 text-left text-sm text-[var(--vigil-text)] hover:bg-[var(--vigil-muted-bg)]"
    >
      {label}
    </button>
  );
}
