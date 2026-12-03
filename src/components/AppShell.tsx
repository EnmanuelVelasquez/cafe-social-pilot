import { Link } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Sparkles,
  Images,
  Zap,
  Settings,
  Store,
  LogOut,
  ShieldCheck,
  Building2,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { useAuthSession } from "@/components/AuthGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { sampleBranches } from "@/lib/data";
import {
  selectActiveBranchById,
  shouldShowBranchSelector,
  useBranchStore,
  useTenantStore,
} from "@/lib/store";
import { supabase } from "@/lib/supabase";
import {
  PLAN_DEFAULT_LIMITS,
  applyWhiteLabelThemeToDocument,
  buildTenantEntryPath,
  filterRowsByEmpresaId,
} from "@/lib/tenant";
import type { Sucursal, TenantRole } from "@/types";

export function AppShell({
  title,
  subtitle,
  action,
  children,
}: {
  title: ReactNode;
  subtitle: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { sucursales, sucursalActiva, setSucursales, setSucursalActiva, resetBranches } =
    useBranchStore();
  const {
    empresaActiva,
    perfilActual,
    empresasDisponibles,
    permisos,
    isTenantResolving,
    initDemoTenantMode,
    switchDemoContext,
  } = useTenantStore();
  const { user, isDemoMode, signOut } = useAuthSession();
  const isGlobalSuperadminView = permisos.rol === "superadmin" && !empresaActiva;

  useEffect(() => {
    if (isDemoMode && !perfilActual) {
      initDemoTenantMode();
    }
  }, [isDemoMode, perfilActual, initDemoTenantMode]);

  useEffect(() => {
    applyWhiteLabelThemeToDocument(empresaActiva?.color_principal);
  }, [empresaActiva?.color_principal]);

  useEffect(() => {
    if (isTenantResolving) return;
    if (isGlobalSuperadminView) {
      if (sucursales.length > 0 || sucursalActiva) {
        resetBranches();
      }
      return;
    }
    if (sucursales.length > 0) return;
    if (!supabase) {
      const targetEmpresaId = empresaActiva?.id ?? "emp-cafe-don-juan";
      const scopedDemo = filterRowsByEmpresaId(sampleBranches, targetEmpresaId);
      const fallback = scopedDemo.length > 0 ? scopedDemo : [];
      if (fallback.length > 0) {
        setSucursales(fallback);
        if (!useBranchStore.getState().sucursalActiva && fallback[0]) {
          setSucursalActiva(fallback[0]);
        }
      }
      return;
    }
    let active = true;
    supabase
      .from("sucursales")
      .select("*")
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        const rawList = data as Sucursal[];
        const lista =
          empresaActiva?.id && rawList.some((s) => Boolean(s.empresa_id))
            ? filterRowsByEmpresaId(rawList, empresaActiva.id)
            : rawList;
        setSucursales(lista);
        if (lista.length > 0 && !useBranchStore.getState().sucursalActiva && lista[0]) {
          setSucursalActiva(lista[0]);
        }
      });
    return () => {
      active = false;
    };
  }, [
    isTenantResolving,
    isGlobalSuperadminView,
    sucursales.length,
    sucursalActiva,
    setSucursales,
    setSucursalActiva,
    resetBranches,
    user?.id,
    empresaActiva?.id,
  ]);

  const navItems = [
    ...(permisos.canOperateContent
      ? [{ to: "/" as const, label: "Contenido", icon: LayoutDashboard }]
      : []),
    ...(permisos.canManageBrand
      ? [{ to: "/marca" as const, label: "Brand Engine", icon: Sparkles }]
      : []),
    ...(permisos.canOperateContent
      ? [{ to: "/activos" as const, label: "Activos", icon: Images }]
      : []),
    ...(permisos.canManageTeamAndBranding || permisos.canViewBillingAndExport
      ? [{ to: "/settings" as const, label: "Ajustes", icon: Settings }]
      : []),
    ...(permisos.canAccessSuperadmin
      ? [{ to: "/superadmin" as const, label: "Superadmin", icon: ShieldCheck }]
      : []),
  ];

  const userInitials = (
    perfilActual?.nombre?.slice(0, 2) ||
    user?.email?.slice(0, 2) ||
    sucursalActiva?.nombre?.slice(0, 2) ||
    "AS"
  ).toUpperCase();

  const planInfo = empresaActiva ? PLAN_DEFAULT_LIMITS[empresaActiva.plan] : null;
  const canSwitchBranches = shouldShowBranchSelector({
    sucursalesCount: sucursales.length,
    rol: permisos.rol,
    hasActiveEmpresa: Boolean(empresaActiva),
  });
  const handleSelectBranch = (branchId: string) => {
    const nextBranch = selectActiveBranchById(sucursales, branchId);
    if (nextBranch) {
      setSucursalActiva(nextBranch);
    }
  };
  const demoSelectionValue =
    permisos.rol === "superadmin"
      ? "superadmin"
      : `${empresaActiva?.id ?? "emp-cafe-don-juan"}::${permisos.rol}`;

  const handleDemoSwitch = (encoded: string) => {
    if (encoded === "superadmin") {
      switchDemoContext({ empresaId: null, rol: "superadmin" });
      return;
    }
    const [empresaId, rol] = encoded.split("::");
    switchDemoContext({
      empresaId: empresaId || null,
      rol: (rol as TenantRole) || "admin",
    });
  };

  return (
    <div className="min-h-screen bg-background pb-20 md:pb-0 md:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r bg-card p-5 md:flex">
        <TenantBrand
          empresaNombre={empresaActiva?.nombre}
          logoUrl={empresaActiva?.logo_url}
          isSuperadmin={permisos.rol === "superadmin" && !empresaActiva}
        />

        {empresaActiva && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[11px]">
              {planInfo?.name ?? empresaActiva.plan}
            </Badge>
            <Badge
              variant={
                empresaActiva.estado === "activa"
                  ? "published"
                  : empresaActiva.estado === "suspendida"
                    ? "error"
                    : "pending"
              }
              className="text-[11px]"
            >
              {empresaActiva.estado === "en_prueba"
                ? "En prueba"
                : empresaActiva.estado === "activa"
                  ? "Activa"
                  : "Suspendida"}
            </Badge>
          </div>
        )}

        <nav className="mt-6 space-y-1">
          {navItems.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: true }}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-primary-soft !text-primary" }}
            >
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </nav>

        <div className="mt-auto space-y-2">
          {canSwitchBranches && (
            <div className="space-y-1.5 rounded-xl border bg-muted/40 p-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Sucursal activa ({sucursales.length})
              </p>
              <BranchSelector
                sucursales={sucursales}
                activeBranchId={sucursalActiva?.id ?? ""}
                onSelectBranchId={handleSelectBranch}
              />
            </div>
          )}

          {isDemoMode && (
            <div className="space-y-1.5 rounded-xl border bg-muted/40 p-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Selector Demo Multiempresa
              </p>
              <Select value={demoSelectionValue} onValueChange={handleDemoSwitch}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {empresasDisponibles.map((emp) => (
                    <SelectItem key={`${emp.id}::admin`} value={`${emp.id}::admin`}>
                      {emp.nombre} · Admin
                    </SelectItem>
                  ))}
                  {empresasDisponibles[0] && (
                    <SelectItem
                      value={`${empresasDisponibles[0].id}::usuario`}
                    >
                      {empresasDisponibles[0].nombre} · Empleado
                    </SelectItem>
                  )}
                  <SelectItem value="superadmin">Superadmin SaaS (/superadmin)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex items-center gap-3 rounded-xl border p-3">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-primary-foreground">
              {userInitials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {empresaActiva?.nombre ??
                  sucursalActiva?.nombre ??
                  (permisos.rol === "superadmin" ? "AutoSocial SaaS" : "Sin empresa")}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {perfilActual?.email ?? user?.email ?? "Modo Demo"} ·{" "}
                <span className="capitalize">{permisos.rol}</span>
              </p>
            </div>
          </div>

          {empresaActiva?.slug && (
            <Link
              to="/e/$slug"
              params={{ slug: empresaActiva.slug }}
              className="block truncate px-1 text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Portal línea blanca: {buildTenantEntryPath(empresaActiva.slug)}
            </Link>
          )}

          {user && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full justify-start text-muted-foreground hover:text-foreground"
              onClick={() => {
                void signOut();
              }}
            >
              <LogOut className="h-4 w-4" /> Cerrar sesión
            </Button>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-card/90 px-4 py-3 backdrop-blur md:hidden">
        <TenantBrand
          empresaNombre={empresaActiva?.nombre}
          logoUrl={empresaActiva?.logo_url}
          isSuperadmin={permisos.rol === "superadmin" && !empresaActiva}
        />
        <div className="flex items-center gap-2">
          {isDemoMode && (
            <Select value={demoSelectionValue} onValueChange={handleDemoSwitch}>
              <SelectTrigger className="h-8 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {empresasDisponibles.map((emp) => (
                  <SelectItem key={`${emp.id}::admin`} value={`${emp.id}::admin`}>
                    {emp.nombre}
                  </SelectItem>
                ))}
                <SelectItem value="superadmin">Superadmin</SelectItem>
              </SelectContent>
            </Select>
          )}
          {user && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                void signOut();
              }}
              aria-label="Cerrar sesión"
            >
              <LogOut className="h-4 w-4" /> Salir
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto min-w-0 max-w-6xl px-4 py-6 md:px-8 md:py-10">
        <div className="mb-6 grid min-w-0 gap-4 sm:flex sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
                {title}
              </h1>
              {empresaActiva && (
                <Badge className="flex items-center gap-1.5" variant="outline">
                  <Building2 className="h-3.5 w-3.5" /> {empresaActiva.nombre}
                </Badge>
              )}
              {!isGlobalSuperadminView &&
                (canSwitchBranches ? (
                  <BranchSelector
                    sucursales={sucursales}
                    activeBranchId={sucursalActiva?.id ?? ""}
                    onSelectBranchId={handleSelectBranch}
                    compact
                  />
                ) : sucursalActiva ? (
                  <Badge className="flex items-center gap-1.5" variant="secondary">
                    <Store className="h-3.5 w-3.5" /> {sucursalActiva.nombre}
                  </Badge>
                ) : (
                  permisos.rol !== "superadmin" && (
                    <Badge className="text-xs text-muted-foreground" variant="outline">
                      Sin sucursal seleccionada
                    </Badge>
                  )
                ))}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          </div>
          {action}
        </div>
        {children}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t bg-card md:hidden">
        {navItems.map((n) => (
          <Link
            key={n.to}
            to={n.to}
            activeOptions={{ exact: true }}
            className="flex flex-col items-center gap-1 py-2.5 text-xs text-muted-foreground"
            activeProps={{ className: "!text-primary" }}
          >
            <n.icon className="h-5 w-5" />
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

function TenantBrand({
  empresaNombre,
  logoUrl,
  isSuperadmin,
}: {
  empresaNombre?: string | null | undefined;
  logoUrl?: string | null | undefined;
  isSuperadmin?: boolean;
}) {
  const label = isSuperadmin
    ? "AutoSocial SaaS"
    : empresaNombre?.trim() || "AutoSocial AI";
  const initials = label.slice(0, 2).toUpperCase();

  return (
    <div className="flex items-center gap-2.5">
      {logoUrl ? (
        <img
          src={logoUrl}
          alt={label}
          className="h-9 w-9 shrink-0 rounded-xl border object-cover"
        />
      ) : (
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand shadow-glow">
          {empresaNombre && !isSuperadmin ? (
            <span className="font-display text-xs font-bold text-primary-foreground">
              {initials}
            </span>
          ) : (
            <Zap className="h-5 w-5 text-primary-foreground" />
          )}
        </div>
      )}
      <div className="min-w-0">
        <span className="block truncate font-display text-base font-bold leading-tight">
          {label}
        </span>
        {empresaNombre && !isSuperadmin && (
          <span className="block text-[10px] font-medium text-muted-foreground">
            Impulsado por AutoSocial AI
          </span>
        )}
      </div>
    </div>
  );
}

function BranchSelector({
  sucursales,
  activeBranchId,
  onSelectBranchId,
  compact = false,
}: {
  sucursales: Sucursal[];
  activeBranchId: string;
  onSelectBranchId: (branchId: string) => void;
  compact?: boolean;
}) {
  return (
    <Select value={activeBranchId} onValueChange={onSelectBranchId}>
      <SelectTrigger
        aria-label="Cambiar sucursal activa"
        className={
          compact
            ? "h-7 w-auto max-w-full gap-1.5 overflow-hidden rounded-full border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground"
            : "h-8 w-full min-w-0 max-w-full gap-1.5 overflow-hidden text-xs"
        }
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <Store className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate">
            <SelectValue placeholder="Selecciona una sucursal" />
          </span>
        </span>
      </SelectTrigger>
      <SelectContent>
        {sucursales.map((branch) => (
          <SelectItem key={branch.id} value={branch.id}>
            {branch.nombre}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
