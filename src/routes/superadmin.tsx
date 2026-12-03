import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import {
  Ban,
  Building2,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useTenantStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import {
  DEFAULT_TENANT_COLOR,
  PLAN_DEFAULT_LIMITS,
  TENANT_THEME_PRESETS,
  buildNewEmpresaRecord,
  buildTenantEntryPath,
  normalizeTenantConfig,
  normalizeTenantSlug,
} from "@/lib/tenant";
import type { Empresa, TenantPlan, TenantStatus } from "@/types";

export const Route = createFileRoute("/superadmin")({
  head: () => ({
    meta: [
      { title: "Panel Superadmin — AutoSocial AI" },
      {
        name: "description",
        content: "Administración global de empresas, planes, módulos y consumo IA.",
      },
    ],
  }),
  component: SuperadminDashboard,
});

interface TenantLiveMetrics {
  sucursales: number;
  activos: number;
  publicaciones: number;
  iaEstimada: number;
}

function SuperadminDashboard() {
  const {
    permisos,
    isTenantResolving,
    empresasDisponibles,
    demoBranchesPool,
    demoMetricsByEmpresa,
    setEmpresasDisponibles,
    updateEmpresaLocal,
    addEmpresaDemo,
  } = useTenantStore();

  const [statusFilter, setStatusFilter] = useState<"todas" | TenantStatus>("todas");
  const [liveMetrics, setLiveMetrics] = useState<Record<string, TenantLiveMetrics>>({});
  const [isLoading, setIsLoading] = useState(false);

  // Formulario de alta rápida de empresa (Parte 6)
  const [newNombre, setNewNombre] = useState("");
  const [newNit, setNewNit] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newPlan, setNewPlan] = useState<TenantPlan>("emprendedor");
  const [newColor, setNewColor] = useState(DEFAULT_TENANT_COLOR);
  const [newAdminNombre, setNewAdminNombre] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  const loadTenantsFromSupabase = async () => {
    if (!supabase || !permisos.canAccessSuperadmin) return;
    setIsLoading(true);
    try {
      const [empRes, sucRes, actRes, pubRes] = await Promise.all([
        supabase.from("empresas").select("*").order("created_at", { ascending: false }),
        supabase.from("sucursales").select("id, empresa_id"),
        supabase.from("activos").select("id, empresa_id"),
        supabase.from("publicaciones").select("id, empresa_id"),
      ]);

      if (empRes.error) throw empRes.error;
      const list = ((empRes.data ?? []) as Empresa[]).map((emp) => ({
        ...emp,
        configuracion: normalizeTenantConfig(emp.configuracion, emp.plan),
      }));
      setEmpresasDisponibles(list);

      const metricsMap: Record<string, TenantLiveMetrics> = {};
      for (const emp of list) {
        metricsMap[emp.id] = { sucursales: 0, activos: 0, publicaciones: 0, iaEstimada: 0 };
      }
      for (const row of (sucRes.data ?? []) as Array<{ empresa_id?: string | null }>) {
        if (row.empresa_id && metricsMap[row.empresa_id]) {
          metricsMap[row.empresa_id]!.sucursales += 1;
        }
      }
      for (const row of (actRes.data ?? []) as Array<{ empresa_id?: string | null }>) {
        if (row.empresa_id && metricsMap[row.empresa_id]) {
          metricsMap[row.empresa_id]!.activos += 1;
          metricsMap[row.empresa_id]!.iaEstimada += 1;
        }
      }
      for (const row of (pubRes.data ?? []) as Array<{ empresa_id?: string | null }>) {
        if (row.empresa_id && metricsMap[row.empresa_id]) {
          metricsMap[row.empresa_id]!.publicaciones += 1;
          metricsMap[row.empresa_id]!.iaEstimada += 2;
        }
      }
      setLiveMetrics(metricsMap);
    } catch (err: unknown) {
      console.error(err);
      toast.error(
        err instanceof Error ? err.message : "No se pudo cargar el listado global de empresas",
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (supabase && permisos.canAccessSuperadmin) {
      void loadTenantsFromSupabase();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [permisos.canAccessSuperadmin]);

  if (isTenantResolving) {
    return (
      <AppShell
        title="Panel Superadmin"
        subtitle="Administración central del SaaS AutoSocial AI"
      >
        <Card className="shadow-card">
          <CardContent className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span>Verificando permisos de Superadministrador…</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  if (!permisos.canAccessSuperadmin) {
    return (
      <AppShell
        title="Panel Superadmin"
        subtitle="Administración central del SaaS AutoSocial AI"
      >
        <Card className="border-destructive/40 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg text-destructive">
              <ShieldAlert className="h-5 w-5" /> Acceso exclusivo para Superadministrador
            </CardTitle>
            <CardDescription>
              Tu rol actual (<code>{permisos.rol}</code>) no tiene permisos para consultar ni
              modificar empresas clientes.
            </CardDescription>
          </CardHeader>
        </Card>
      </AppShell>
    );
  }

  const filteredEmpresas = empresasDisponibles.filter((e) =>
    statusFilter === "todas" ? true : e.estado === statusFilter,
  );

  const handleCreateEmpresa = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = newNombre.trim();
    if (!cleanName) {
      toast.error("El nombre de la empresa es obligatorio.");
      return;
    }

    const finalSlug = normalizeTenantSlug(newSlug.trim() || cleanName);
    if (!supabase) {
      const created = addEmpresaDemo({
        nombre: cleanName,
        nit: newNit,
        slug: finalSlug,
        plan: newPlan,
        color_principal: newColor,
        adminNombre: newAdminNombre || `Admin ${cleanName}`,
      });
      setNewNombre("");
      setNewNit("");
      setNewSlug("");
      setNewAdminNombre("");
      toast.success(`Empresa "${created.nombre}" creada en modo prueba (${created.slug})`);
      return;
    }

    setIsCreating(true);
    try {
      const draft = buildNewEmpresaRecord({
        nombre: cleanName,
        nit: newNit,
        slug: finalSlug,
        plan: newPlan,
        estado: "en_prueba",
        color_principal: newColor,
      });

      const { data: createdEmp, error: empErr } = await supabase
        .from("empresas")
        .insert([
          {
            nombre: draft.nombre,
            nit: draft.nit,
            slug: draft.slug,
            color_principal: draft.color_principal,
            plan: draft.plan,
            estado: draft.estado,
            configuracion: draft.configuracion,
          },
        ])
        .select()
        .single();

      if (empErr) throw empErr;
      const empRow = createdEmp as Empresa;

      await supabase.from("sucursales").insert([
        {
          empresa_id: empRow.id,
          nombre: `${empRow.nombre} · Sede Principal`,
          tono: "Cercano",
          reglas_negativas: "Nunca mencionar a la competencia.",
        },
      ]);

      setEmpresasDisponibles([empRow, ...empresasDisponibles]);
      setNewNombre("");
      setNewNit("");
      setNewSlug("");
      setNewAdminNombre("");
      toast.success(`Empresa "${empRow.nombre}" creada con ruta /e/${empRow.slug}`);
      void loadTenantsFromSupabase();
    } catch (err: unknown) {
      console.error(err);
      toast.error(err instanceof Error ? err.message : "No se pudo registrar la nueva empresa");
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdateEmpresa = async (emp: Empresa, patch: Partial<Empresa>) => {
    const mergedPlan = patch.plan ?? emp.plan;
    const mergedConfig = patch.configuracion
      ? normalizeTenantConfig(patch.configuracion, mergedPlan)
      : patch.plan
        ? normalizeTenantConfig(
            {
              ...(emp.configuracion ?? {}),
              max_sucursales: PLAN_DEFAULT_LIMITS[mergedPlan].max_sucursales,
              cuota_mensual_ia: PLAN_DEFAULT_LIMITS[mergedPlan].cuota_mensual_ia,
              modulo_meta_activo: PLAN_DEFAULT_LIMITS[mergedPlan].modulo_meta_activo,
            },
            mergedPlan,
          )
        : undefined;

    const fullPatch: Partial<Empresa> = {
      ...patch,
      ...(mergedConfig ? { configuracion: mergedConfig } : {}),
    };

    if (!supabase) {
      updateEmpresaLocal(emp.id, fullPatch);
      toast.success(`Empresa "${emp.nombre}" actualizada`);
      return;
    }

    const { error } = await supabase
      .from("empresas")
      .update(fullPatch)
      .eq("id", emp.id);

    if (error) {
      toast.error(error.message);
      return;
    }

    updateEmpresaLocal(emp.id, fullPatch);
    toast.success(`Cambios aplicados a "${emp.nombre}"`);
  };

  return (
    <AppShell
      title="Panel del Superadministrador"
      subtitle="Gestiona clientes, suscripciones, planes, módulos Meta y consumo sin tocar código"
      action={
        supabase && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadTenantsFromSupabase()}
            disabled={isLoading}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        )
      }
    >
      <div className="min-w-0 space-y-6">
        {/* Resumen rápido */}
        <div className="grid gap-4 sm:grid-cols-4">
          <MetricMiniCard label="Total empresas" value={empresasDisponibles.length} />
          <MetricMiniCard
            label="Activas"
            value={empresasDisponibles.filter((e) => e.estado === "activa").length}
          />
          <MetricMiniCard
            label="En muestra / prueba"
            value={empresasDisponibles.filter((e) => e.estado === "en_prueba").length}
          />
          <MetricMiniCard
            label="Suspendidas"
            value={empresasDisponibles.filter((e) => e.estado === "suspendida").length}
          />
        </div>

        {/* Alta rápida de empresa */}
        <Card className="min-w-0 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <Plus className="h-5 w-5 text-primary" /> Alta rápida de empresa cliente
            </CardTitle>
            <CardDescription>
              Crea un nuevo espacio aislado (<code>empresas</code> + sede inicial) en segundos sin
              tocar código ni variables de entorno.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateEmpresa} className="grid min-w-0 gap-4 sm:grid-cols-3">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="sa-nombre">Nombre comercial *</Label>
                <Input
                  id="sa-nombre"
                  value={newNombre}
                  onChange={(e) => {
                    setNewNombre(e.target.value);
                    if (!newSlug) {
                      setNewSlug(normalizeTenantSlug(e.target.value));
                    }
                  }}
                  placeholder="Ej. Panadería El Trigo"
                  required
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="sa-slug">Ruta URL (/e/slug)</Label>
                <Input
                  id="sa-slug"
                  value={newSlug}
                  onChange={(e) => setNewSlug(normalizeTenantSlug(e.target.value))}
                  placeholder="panaderia-el-trigo"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="sa-nit">NIT (opcional)</Label>
                <Input
                  id="sa-nit"
                  value={newNit}
                  onChange={(e) => setNewNit(e.target.value)}
                  placeholder="900.123.456-7"
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Plan contratado</Label>
                <Select
                  value={newPlan}
                  onValueChange={(val) => setNewPlan(val as TenantPlan)}
                >
                  <SelectTrigger className="w-full min-w-0 max-w-full overflow-hidden [&>span]:min-w-0 [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emprendedor">
                      Plan Emprendedor ($149.000/mes · 1 sede)
                    </SelectItem>
                    <SelectItem value="negocio">
                      Plan Negocio ($239.000/mes · 3 sedes)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>Color corporativo</Label>
                <Select value={newColor} onValueChange={setNewColor}>
                  <SelectTrigger className="w-full min-w-0 max-w-full overflow-hidden [&>span]:min-w-0 [&>span]:truncate">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TENANT_THEME_PRESETS.map((preset) => (
                      <SelectItem key={preset.id} value={preset.hex}>
                        {preset.label} ({preset.hex})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="sa-admin">Nombre admin inicial</Label>
                <Input
                  id="sa-admin"
                  value={newAdminNombre}
                  onChange={(e) => setNewAdminNombre(e.target.value)}
                  placeholder="Nombre del dueño"
                />
              </div>
              <div className="flex justify-end sm:col-span-3">
                <Button type="submit" variant="cta" className="w-full sm:w-auto" disabled={isCreating}>
                  <Building2 className="h-4 w-4" />
                  {isCreating ? "Creando empresa…" : "Crear empresa cliente"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Listado de empresas y control */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">
              Empresas clientes ({filteredEmpresas.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {(["todas", "activa", "en_prueba", "suspendida"] as const).map((st) => (
                <Button
                  key={st}
                  type="button"
                  size="sm"
                  variant={statusFilter === st ? "default" : "outline"}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === "todas"
                    ? "Todas"
                    : st === "en_prueba"
                      ? "En prueba"
                      : st === "activa"
                        ? "Activas"
                        : "Suspendidas"}
                </Button>
              ))}
            </div>
          </div>

          <div className="grid min-w-0 gap-4">
            {filteredEmpresas.map((emp) => {
              const cfg = normalizeTenantConfig(emp.configuracion, emp.plan);
              const metrics = liveMetrics[emp.id] ?? {
                sucursales: demoBranchesPool.filter((b) => b.empresa_id === emp.id).length,
                activos: demoMetricsByEmpresa[emp.id]?.assetsCount ?? 0,
                publicaciones: demoMetricsByEmpresa[emp.id]?.postsCount ?? 0,
                iaEstimada: demoMetricsByEmpresa[emp.id]?.aiCallsThisMonth ?? 0,
              };

              return (
                <Card key={emp.id} className="min-w-0 shadow-card">
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="font-display text-lg">{emp.nombre}</CardTitle>
                          <Badge
                            variant={
                              emp.estado === "activa"
                                ? "published"
                                : emp.estado === "suspendida"
                                  ? "error"
                                  : "pending"
                            }
                          >
                            {emp.estado === "en_prueba"
                              ? "En prueba"
                              : emp.estado === "activa"
                                ? "Activa"
                                : "Suspendida"}
                          </Badge>
                          <Badge variant="secondary">
                            {PLAN_DEFAULT_LIMITS[emp.plan].name}
                          </Badge>
                        </div>
                        <CardDescription className="break-words">
                          Ruta: <code className="break-all">{buildTenantEntryPath(emp.slug)}</code>
                          {emp.nit ? ` · NIT ${emp.nit}` : ""} · Color:{" "}
                          <code>{emp.color_principal}</code>
                        </CardDescription>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                          <Link to="/e/$slug" params={{ slug: emp.slug }}>
                            <ExternalLink className="h-3.5 w-3.5" /> Ver línea blanca
                          </Link>
                        </Button>
                        {emp.estado !== "activa" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleUpdateEmpresa(emp, { estado: "activa" })}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Activar
                          </Button>
                        )}
                        {emp.estado !== "suspendida" ? (
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleUpdateEmpresa(emp, { estado: "suspendida" })}
                          >
                            <Ban className="h-3.5 w-3.5" /> Suspender
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="cta"
                            onClick={() => void handleUpdateEmpresa(emp, { estado: "activa" })}
                          >
                            <ShieldCheck className="h-3.5 w-3.5" /> Reactivar
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="grid min-w-0 gap-4 border-t pt-4 md:grid-cols-3">
                    {/* Monitor de consumo */}
                    <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
                      <p className="font-semibold text-foreground">Monitor de consumo</p>
                      <p>
                        Sucursales:{" "}
                        <strong className="text-foreground">
                          {metrics.sucursales} / {cfg.max_sucursales}
                        </strong>
                      </p>
                      <p>
                        Galería: <strong className="text-foreground">{metrics.activos}</strong>{" "}
                        activos · Publicaciones:{" "}
                        <strong className="text-foreground">{metrics.publicaciones}</strong>
                      </p>
                      <p className="flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-primary" /> Consultas IA:{" "}
                        <strong className="text-foreground">
                          {metrics.iaEstimada} / {cfg.cuota_mensual_ia} mes
                        </strong>
                      </p>
                    </div>

                    {/* Plan y tope de sucursales */}
                    <div className="min-w-0 space-y-2">
                      <Label className="text-xs">Plan comercial</Label>
                      <Select
                        value={emp.plan}
                        onValueChange={(val) =>
                          void handleUpdateEmpresa(emp, { plan: val as TenantPlan })
                        }
                      >
                        <SelectTrigger className="h-9 w-full min-w-0 max-w-full overflow-hidden text-xs [&>span]:min-w-0 [&>span]:truncate">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="emprendedor">
                            Emprendedor ($149.000 · 1 sede · 200 IA)
                          </SelectItem>
                          <SelectItem value="negocio">
                            Negocio ($239.000 · 3 sedes · 450 IA)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Activación de módulo Meta Graph API sin env var */}
                    <div className="flex min-w-0 items-center justify-between gap-3 rounded-xl border bg-muted/40 px-3 py-2.5">
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          Módulo Meta Graph API
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {cfg.modulo_meta_activo
                            ? "Habilitado para esta empresa"
                            : "Manual Asistido"}
                        </p>
                      </div>
                      <Switch
                        checked={cfg.modulo_meta_activo}
                        onCheckedChange={(checked) =>
                          void handleUpdateEmpresa(emp, {
                            configuracion: { ...cfg, modulo_meta_activo: checked },
                          })
                        }
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function MetricMiniCard({ label, value }: { label: string; value: number }) {
  return (
    <Card className="shadow-card">
      <CardContent className="p-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 font-display text-2xl font-bold text-foreground">{value}</p>
      </CardContent>
    </Card>
  );
}
