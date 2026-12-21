import type { ComponentType, SVGProps } from "react";
import {
  Book, Group, Journal, Page, Search, Settings,
  SidebarCollapse, SidebarExpand, Spark,
} from "iconoir-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { SidebarRecents } from "@/components/layout/SidebarRecents";
import { useAppStore, type AppRoute } from "@/store/useAppStore";

interface NavItem {
  route: AppRoute;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

const PRIMARY_NAV: NavItem[] = [
  { route: "chat", label: "Ассистент", Icon: Spark },
  { route: "documents", label: "Документы", Icon: Page },
  { route: "laws", label: "Законы", Icon: Book },
  { route: "practice", label: "Практика", Icon: Journal },
  { route: "clients", label: "Доверители", Icon: Group },
];

export function Sidebar() {
  const { activeRoute, sidebarCollapsed, setRoute, toggleSidebar, setCommandPaletteOpen } = useAppStore();

  const isNavActive = (route: AppRoute) =>
    activeRoute === route || (route === "documents" && activeRoute === "editor");

  return (
    <aside
      data-testid="app-sidebar"
      style={{ width: sidebarCollapsed ? "56px" : "240px" }}
      className="flex h-full shrink-0 flex-col overflow-hidden border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-[width] duration-[var(--duration-normal)] ease-[var(--ease-harvey)]"
    >
      <div className="flex h-12 shrink-0 items-center justify-between px-3">
        <button
          type="button"
          onClick={() => setRoute("chat")}
          className="flex min-w-0 items-center rounded-[4px] py-1 focus-visible:outline-1 focus-visible:outline-[var(--text-primary)] cursor-pointer"
          aria-label="Legal — Главная"
        >
          <BrandLogo size={20} showWordmark={!sidebarCollapsed} />
        </button>
        {!sidebarCollapsed && (
          <button
            type="button"
            onClick={toggleSidebar}
            title="Свернуть боковую панель (Ctrl+B)"
            aria-label="Свернуть боковую панель"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] cursor-pointer"
          >
            <SidebarCollapse width={16} height={16} strokeWidth={1.5} />
          </button>
        )}
      </div>

      {sidebarCollapsed && (
        <div className="flex justify-center pb-1">
          <button
            type="button"
            onClick={toggleSidebar}
            title="Развернуть боковую панель (Ctrl+B)"
            aria-label="Развернуть боковую панель"
            className="flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] cursor-pointer"
          >
            <SidebarExpand width={16} height={16} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <div className="px-2 pb-2">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="Поиск (Ctrl+K)"
          aria-label="Поиск"
          className={[
            "flex h-8 w-full items-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[13px] font-normal text-[var(--text-muted)] hover:border-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors duration-[var(--duration-fast)] cursor-pointer",
            sidebarCollapsed ? "justify-center px-0" : "justify-between px-2.5",
          ].join(" ")}
        >
          <span className="flex items-center gap-2">
            <Search width={15} height={15} strokeWidth={1.5} />
            {!sidebarCollapsed && <span>Поиск</span>}
          </span>
          {!sidebarCollapsed && (
            <kbd className="rounded-[4px] border border-[var(--border-hairline)] px-1.5 py-0.5 text-[11px] leading-none text-[var(--text-muted)]">
              Ctrl+K
            </kbd>
          )}
        </button>
      </div>

      <nav aria-label="Основная навигация" className="flex flex-col gap-0.5 px-2">
        {PRIMARY_NAV.map(({ route, label, Icon }) => {
          const active = isNavActive(route);
          return (
            <button
              key={route}
              type="button"
              onClick={() => setRoute(route)}
              title={sidebarCollapsed ? label : undefined}
              aria-label={label}
              aria-current={active ? "page" : undefined}
              className={[
                "flex h-8 w-full items-center rounded-[4px] text-[14px] leading-none transition-colors duration-[var(--duration-fast)] cursor-pointer",
                sidebarCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
                active
                  ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
                  : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              ].join(" ")}
            >
              <Icon width={16} height={16} strokeWidth={1.5} className="shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{label}</span>}
            </button>
          );
        })}
      </nav>

      <div className="my-2.5 border-t border-[var(--border-hairline)]" />

      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        <SidebarRecents />
      </div>

      <div className="shrink-0 border-t border-[var(--border-hairline)] p-2">
        <button
          type="button"
          onClick={() => setRoute("settings")}
          title={sidebarCollapsed ? "Настройки" : undefined}
          aria-label="Настройки"
          aria-current={activeRoute === "settings" ? "page" : undefined}
          className={[
            "flex h-8 w-full items-center rounded-[4px] text-[14px] leading-none transition-colors duration-[var(--duration-fast)] cursor-pointer",
            sidebarCollapsed ? "justify-center px-0" : "gap-2.5 px-2.5",
            activeRoute === "settings"
              ? "bg-[var(--bg-hover)] font-medium text-[var(--text-primary)]"
              : "font-normal text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
          ].join(" ")}
        >
          <Settings width={16} height={16} strokeWidth={1.5} className="shrink-0" />
          {!sidebarCollapsed && <span className="truncate">Настройки</span>}
        </button>
      </div>
    </aside>
  );
}
