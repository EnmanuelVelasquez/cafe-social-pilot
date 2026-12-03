import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Download,
  Facebook,
  Instagram,
  Loader2,
  Palette,
  Plug,
  Plus,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { useAuthSession } from "@/components/AuthGate";
import { ensureUserPerfil } from "@/lib/auth";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { normalizeBrandKit } from "@/lib/brand";
import {
  extractStoragePath,
  hasAffectedRows,
  isMissingBrandKitColumnError,
  posts as samplePosts,
} from "@/lib/data";
import { type BranchMetaCapability } from "@/lib/publish";
import {
  getBranchMetaStatusServerFn,
  syncMetaIntegrationServerFn,
} from "@/lib/publish-server";
import { useBranchStore, useTenantStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import {
  DEFAULT_TENANT_COLOR,
  PLAN_DEFAULT_LIMITS,
  TENANT_THEME_PRESETS,
  applyWhiteLabelThemeToDocument,
  buildTenantEntryPath,
  canCreateBranchForTenant,
  evaluateAiQuotaStatus,
  isMissingMultitenantSchemaError,
  normalizeTenantColor,
  normalizeTenantConfig,
  normalizeTenantSlug,
  serializeTenantHistoryCsv,
} from "@/lib/tenant";
import type {
  BrandKit,
  IntegracionSocial,
  Perfil,
  Sucursal,
  TenantRole,
} from "@/types";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Configuración de Espacio — AutoSocial AI" },
      {
        name: "description",
        content:
          "Gestiona sucursales, equipo, línea blanca, parámetros operativos e integraciones.",
      },
      { property: "og:title", content: "Configuración de Espacio — AutoSocial AI" },
      {
        property: "og:description",
        content:
          "Gestiona sucursales, equipo, línea blanca, parámetros operativos e integraciones.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Settings,
});

const integrations = [
  {
    platform: "Instagram_Graph_API",
    name: "Meta Graph API (Opcional / Negocios autorizados)",
    desc: "Publicación directa opcional en Instagram Business y página de Facebook, sujeta a credenciales Meta autorizadas para esta sucursal.",
    icons: [Instagram, Facebook],
  },
];

const BRAND_COLOR_FIELDS = [
  { key: "primary_color", label: "Color primario" },
  { key: "secondary_color", label: "Color secundario" },
  { key: "accent_color", label: "Color de acento" },
] as const;

function Settings() {
  const { sucursales, sucursalActiva, setSucursales, setSucursalActiva, removeSucursal } =
    useBranchStore();
  const {
    empresaActiva,
    permisos,
    equipoEmpresa,
    demoMetricsByEmpresa,
    setEquipoEmpresa,
    updateEmpresaLocal,
  } = useTenantStore();
  const { session, user } = useAuthSession();

  const tenantCfg = normalizeTenantConfig(
    empresaActiva?.configuracion,
    empresaActiva?.plan ?? "emprendedor",
  );

  // Sucursales state
  const [name, setName] = useState("");
  const [tone, setTone] = useState("");
  const [rules, setRules] = useState("");
  const [brandKit, setBrandKit] = useState<BrandKit>({});
  const [branchIntegrations, setBranchIntegrations] = useState<IntegracionSocial[]>([]);
  const [metaCapability, setMetaCapability] = useState<BranchMetaCapability>({
    mode: "manual",
    hasExpiredToken: false,
    hasOwnToken: false,
    usesPilotServerEnv: false,
  });
  const [pageIdInput, setPageIdInput] = useState("");
  const [igUserIdInput, setIgUserIdInput] = useState("");
  const [isSyncingMeta, setIsSyncingMeta] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeletingBranch, setIsDeletingBranch] = useState(false);

  // Empresa y línea blanca state (Partes 7 & 9)
  const [empNombre, setEmpNombre] = useState(empresaActiva?.nombre ?? "");
  const [empNit, setEmpNit] = useState(empresaActiva?.nit ?? "");
  const [empSlug, setEmpSlug] = useState(empresaActiva?.slug ?? "");
  const [empLogoUrl, setEmpLogoUrl] = useState(empresaActiva?.logo_url ?? "");
  const [empColor, setEmpColor] = useState(
    empresaActiva?.color_principal ?? DEFAULT_TENANT_COLOR,
  );
  const [isSavingEmpresa, setIsSavingEmpresa] = useState(false);

  // Equipo state (Parte 7)
  const [inviteNombre, setInviteNombre] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRol, setInviteRol] = useState<Exclude<TenantRole, "superadmin">>("usuario");
  const [isInvitingMember, setIsInvitingMember] = useState(false);

  // Parámetros configurables sin tocar código (Parte 8)
  const [cfgStockThreshold, setCfgStockThreshold] = useState(tenantCfg.umbral_stock_bajo);
  const [cfgAutoMode, setCfgAutoMode] = useState(tenantCfg.modo_autonomo_defecto);
  const [cfgTone, setCfgTone] = useState(tenantCfg.tono_defecto);
  const [cfgIntervalHours, setCfgIntervalHours] = useState(tenantCfg.intervalo_horas_post);
  const [cfgPieceCount, setCfgPieceCount] = useState(tenantCfg.cantidad_piezas_defecto);
  const [cfgImageRatio, setCfgImageRatio] = useState(tenantCfg.ratio_imagen_defecto);
  const [cfgEducativo, setCfgEducativo] = useState(tenantCfg.pilares_defecto.Educativo);
  const [cfgVenta, setCfgVenta] = useState(tenantCfg.pilares_defecto.Venta);
  const [cfgEstilo, setCfgEstilo] = useState(tenantCfg.pilares_defecto["Estilo de vida"]);
  const [isSavingParams, setIsSavingParams] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [liveAiCalls, setLiveAiCalls] = useState<number | null>(null);

  useEffect(() => {
    if (!supabase || !empresaActiva?.id || !permisos.canViewBillingAndExport) {
      setLiveAiCalls(null);
      return;
    }
    let active = true;
    void Promise.all([
      supabase
        .from("activos")
        .select("id", { count: "exact", head: true })
        .eq("empresa_id", empresaActiva.id),
      supabase
        .from("publicaciones")
        .select("id", { count: "exact", head: true })
        .eq("empresa_id", empresaActiva.id),
    ]).then(([actRes, pubRes]) => {
      if (!active || actRes.error || pubRes.error) return;
      setLiveAiCalls((actRes.count ?? 0) + (pubRes.count ?? 0) * 2);
    });
    return () => {
      active = false;
    };
  }, [empresaActiva?.id, permisos.canViewBillingAndExport]);

  useEffect(() => {
    const fetchSucursales = async () => {
      if (!supabase) return;
      const { data, error } = await supabase.from("sucursales").select("*");
      if (error) {
        console.error(error);
        toast.error("Error al cargar las sucursales desde Supabase");
        return;
      }
      if (data) {
        const lista = data as Sucursal[];
        setSucursales(lista);
        if (lista.length > 0 && !sucursalActiva && lista[0]) {
          setSucursalActiva(lista[0]);
        }
      }
    };

    void fetchSucursales();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!supabase || !empresaActiva?.id || !permisos.canManageTeamAndBranding) return;
    supabase
      .from("perfiles")
      .select("id, user_id, empresa_id, nombre, email, rol, activo, created_at")
      .eq("empresa_id", empresaActiva.id)
      .then(({ data, error }) => {
        if (!error && data) {
          setEquipoEmpresa(data as Perfil[]);
        }
      });
  }, [empresaActiva?.id, permisos.canManageTeamAndBranding, setEquipoEmpresa]);

  useEffect(() => {
    if (empresaActiva) {
      setEmpNombre(empresaActiva.nombre ?? "");
      setEmpNit(empresaActiva.nit ?? "");
      setEmpSlug(empresaActiva.slug ?? "");
      setEmpLogoUrl(empresaActiva.logo_url ?? "");
      setEmpColor(empresaActiva.color_principal ?? DEFAULT_TENANT_COLOR);

      const resolved = normalizeTenantConfig(
        empresaActiva.configuracion,
        empresaActiva.plan,
      );
      setCfgStockThreshold(resolved.umbral_stock_bajo);
      setCfgAutoMode(resolved.modo_autonomo_defecto);
      setCfgTone(resolved.tono_defecto);
      setCfgIntervalHours(resolved.intervalo_horas_post);
      setCfgPieceCount(resolved.cantidad_piezas_defecto);
      setCfgImageRatio(resolved.ratio_imagen_defecto);
      setCfgEducativo(resolved.pilares_defecto.Educativo);
      setCfgVenta(resolved.pilares_defecto.Venta);
      setCfgEstilo(resolved.pilares_defecto["Estilo de vida"]);
    }
  }, [empresaActiva]);

  useEffect(() => {
    if (sucursalActiva) {
      setName(sucursalActiva.nombre ?? "");
      setTone(sucursalActiva.tono ?? "");
      setRules(sucursalActiva.reglas_negativas ?? "");
      setBrandKit(normalizeBrandKit(sucursalActiva.brand_kit));
    } else {
      setName("");
      setTone("");
      setRules("");
      setBrandKit({});
    }
  }, [sucursalActiva]);

  useEffect(() => {
    if (!sucursalActiva || !supabase) {
      setBranchIntegrations([]);
      setMetaCapability({
        mode: "manual",
        hasExpiredToken: false,
        hasOwnToken: false,
        usesPilotServerEnv: false,
      });
      setPageIdInput("");
      setIgUserIdInput("");
      return;
    }

    supabase
      .from("integraciones_sociales")
      .select("id, sucursal_id, plataforma, page_id, ig_user_id, token_expira_en")
      .eq("sucursal_id", sucursalActiva.id)
      .then(({ data, error }) => {
        if (!error && data) {
          const rows = data as IntegracionSocial[];
          setBranchIntegrations(rows);
          const metaRow =
            rows.find((r) => r.plataforma === "Instagram_Graph_API") ?? rows[0];
          setPageIdInput(metaRow?.page_id ?? "");
          setIgUserIdInput(metaRow?.ig_user_id ?? "");
        }
      });

    getBranchMetaStatusServerFn({
      data: {
        sucursalId: sucursalActiva.id,
        accessToken: session?.access_token,
      },
    })
      .then((cap) => setMetaCapability(cap))
      .catch(() =>
        setMetaCapability({
          mode: "manual",
          hasExpiredToken: false,
          hasOwnToken: false,
          usesPilotServerEnv: false,
        }),
      );
  }, [sucursalActiva?.id, session?.access_token]);

  if (!permisos.canManageTeamAndBranding && !permisos.canViewBillingAndExport) {
    return (
      <AppShell
        title="Configuración de Espacio"
        subtitle="Administra tu empresa, equipo, sucursales y parámetros"
      >
        <Card className="border-destructive/30 shadow-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-lg">
              <ShieldAlert className="h-5 w-5 text-destructive" /> Acceso restringido al administrador
            </CardTitle>
            <CardDescription>
              Tu rol actual (<code>{permisos.rol}</code>) permite operar contenido y activos, pero la
              configuración de empresa, equipo, plan y sucursales corresponde únicamente al{" "}
              <strong>Admin del negocio</strong>.
            </CardDescription>
          </CardHeader>
        </Card>
      </AppShell>
    );
  }

  const handleSyncMetaIntegration = async () => {
    if (!sucursalActiva) {
      toast.error("Selecciona una sucursal primero");
      return;
    }

    setIsSyncingMeta(true);
    try {
      const result = await syncMetaIntegrationServerFn({
        data: {
          sucursalId: sucursalActiva.id,
          pageId: pageIdInput.trim() || undefined,
          igUserId: igUserIdInput.trim() || undefined,
          accessToken: session?.access_token,
        },
      });

      if (!result.ok) {
        toast.error(
          result.errorMessage ?? "No se pudo verificar la integración con Meta Graph API.",
        );
        return;
      }

      setPageIdInput(result.pageId ?? "");
      setIgUserIdInput(result.igUserId ?? "");

      if (supabase) {
        const [{ data }, cap] = await Promise.all([
          supabase
            .from("integraciones_sociales")
            .select("id, sucursal_id, plataforma, page_id, ig_user_id, token_expira_en")
            .eq("sucursal_id", sucursalActiva.id),
          getBranchMetaStatusServerFn({
            data: {
              sucursalId: sucursalActiva.id,
              accessToken: session?.access_token,
            },
          }).catch(() => null),
        ]);
        if (data) {
          setBranchIntegrations(data as IntegracionSocial[]);
        }
        if (cap) {
          setMetaCapability(cap);
        }
      }

      toast.success(
        result.mode === "meta"
          ? `Integración con Meta verificada${result.pageId ? ` (Page ID: ${result.pageId})` : ""}`
          : "IDs guardados. Esta sucursal sigue operando en Modo Manual Asistido hasta vincular un token Meta autorizado.",
      );
    } catch (error: any) {
      toast.error(
        error?.message ?? "Error al sincronizar la integración con el servidor.",
      );
    } finally {
      setIsSyncingMeta(false);
    }
  };

  const updateBrandColor = (
    key: (typeof BRAND_COLOR_FIELDS)[number]["key"],
    value: string,
  ) => {
    setBrandKit((prev) => ({
      ...prev,
      [key]: value.trim() ? value.toUpperCase() : undefined,
    }));
  };

  const handleSaveBranch = async () => {
    const cleanName = (name ?? "").trim();
    const cleanTone = (tone ?? "").trim();
    const cleanRules = (rules ?? "").trim();
    const cleanBrandKit = normalizeBrandKit(brandKit);

    if (!cleanName) {
      toast.error("El nombre de la sucursal es obligatorio");
      return;
    }
    if (!cleanRules) {
      toast.error("Las Reglas Negativas son obligatorias");
      return;
    }
    if (!sucursalActiva) {
      toast.error("Selecciona o crea una sucursal primero");
      return;
    }

    const hasInvalidColor = BRAND_COLOR_FIELDS.some(({ key }) => {
      const raw = (brandKit[key] ?? "").trim();
      return raw.length > 0 && !cleanBrandKit[key];
    });
    if (hasInvalidColor) {
      toast.error("Los colores del Brand Kit deben tener formato hexadecimal (#RGB o #RRGGBB)");
      return;
    }

    if (!supabase) {
      const updated: Sucursal = {
        ...sucursalActiva,
        nombre: cleanName,
        tono: cleanTone || tenantCfg.tono_defecto,
        reglas_negativas: cleanRules,
        brand_kit: cleanBrandKit,
      };
      setSucursalActiva(updated);
      setSucursales(sucursales.map((s) => (s.id === updated.id ? updated : s)));
      toast.success("Cambios de sucursal guardados");
      return;
    }

    try {
      const basePayload = {
        nombre: cleanName,
        tono: cleanTone || tenantCfg.tono_defecto,
        reglas_negativas: cleanRules,
      };

      let response = await supabase
        .from("sucursales")
        .update({ ...basePayload, brand_kit: cleanBrandKit })
        .eq("id", sucursalActiva.id)
        .select();

      let brandKitPersisted = true;

      if (response.error && isMissingBrandKitColumnError(response.error)) {
        brandKitPersisted = false;
        response = await supabase
          .from("sucursales")
          .update(basePayload)
          .eq("id", sucursalActiva.id)
          .select();
      }

      if (response.error) throw response.error;
      if (!response.data || response.data.length === 0) {
        toast.error(
          "No se pudo actualizar la sucursal en Supabase. Verifica las políticas RLS (UPDATE) de la tabla 'sucursales'.",
        );
        return;
      }

      const updated: Sucursal = {
        ...(response.data[0] as Sucursal),
        brand_kit: cleanBrandKit,
      };
      setSucursalActiva(updated);
      setSucursales(sucursales.map((s) => (s.id === updated.id ? updated : s)));

      if (brandKitPersisted) {
        toast.success("Cambios de sucursal guardados en Supabase");
      } else {
        toast.warning(
          "Se guardó la sucursal, pero el Brand Kit no se persistió: falta la columna 'brand_kit'.",
        );
      }
    } catch (error: any) {
      console.error(error);
      toast.error(
        error?.message
          ? `Error al guardar: ${error.message}`
          : "Error al guardar los cambios en Supabase",
      );
    }
  };

  const handleCreateBranch = async () => {
    const capCheck = canCreateBranchForTenant(
      sucursales.length,
      empresaActiva?.configuracion,
      empresaActiva?.plan ?? "emprendedor",
    );
    if (!capCheck.allowed) {
      toast.warning(capCheck.reason ?? "Alcanzaste el límite de sucursales de tu plan.");
      return;
    }

    if (!supabase) {
      const created: Sucursal = {
        id: `sucursal-${Date.now()}`,
        empresa_id: empresaActiva?.id ?? "emp-cafe-don-juan",
        perfil_id: sucursalActiva?.perfil_id ?? "perfil-1",
        nombre: `Nueva Sucursal ${sucursales.length + 1}`,
        tono: tenantCfg.tono_defecto,
        reglas_negativas: "Nunca mencionar a la competencia.",
      };
      setSucursales([...sucursales, created]);
      setSucursalActiva(created);
      toast.success("Nueva sucursal creada");
      return;
    }

    try {
      let perfilId = sucursalActiva?.perfil_id ?? sucursales[0]?.perfil_id;
      if (!perfilId && user) {
        perfilId = (await ensureUserPerfil(supabase, user)) ?? undefined;
      }
      if (!perfilId) {
        const { data: perfiles } = await supabase.from("perfiles").select("id").limit(1);
        perfilId = perfiles?.[0]?.id;
      }

      const payload: Record<string, unknown> = {
        nombre: `Nueva Sucursal ${sucursales.length + 1}`,
        tono: tenantCfg.tono_defecto,
        reglas_negativas: "Nunca mencionar a la competencia.",
      };
      if (perfilId) payload["perfil_id"] = perfilId;
      if (empresaActiva?.id) payload["empresa_id"] = empresaActiva.id;

      let insertRes = await supabase
        .from("sucursales")
        .insert([payload])
        .select()
        .single();

      if (
        insertRes.error &&
        payload["empresa_id"] &&
        isMissingMultitenantSchemaError(insertRes.error)
      ) {
        delete payload["empresa_id"];
        insertRes = await supabase
          .from("sucursales")
          .insert([payload])
          .select()
          .single();
      }

      if (insertRes.error) throw insertRes.error;
      if (insertRes.data) {
        const created = insertRes.data as Sucursal;
        setSucursales([...sucursales, created]);
        setSucursalActiva(created);
        toast.success("Nueva sucursal creada en Supabase");
      }
    } catch (error: any) {
      console.error(error);
      toast.error(
        error?.message
          ? `Error al crear sucursal: ${error.message}`
          : "No se pudo crear la nueva sucursal",
      );
    }
  };

  const handleDeleteBranch = async () => {
    if (!sucursalActiva) return;
    const branchToDelete = sucursalActiva;
    setIsDeletingBranch(true);

    if (!supabase) {
      removeSucursal(branchToDelete.id);
      setIsDeletingBranch(false);
      setConfirmDeleteOpen(false);
      toast.success(`Sucursal "${branchToDelete.nombre}" eliminada`);
      return;
    }

    try {
      const { data: branchAssets } = await supabase
        .from("activos")
        .select("id, url_imagen")
        .eq("sucursal_id", branchToDelete.id);

      await supabase.from("publicaciones").delete().eq("sucursal_id", branchToDelete.id);
      await supabase
        .from("integraciones_sociales")
        .delete()
        .eq("sucursal_id", branchToDelete.id);
      await supabase.from("activos").delete().eq("sucursal_id", branchToDelete.id);

      const { data: deletedRows, error: deleteError } = await supabase
        .from("sucursales")
        .delete()
        .eq("id", branchToDelete.id)
        .select();

      if (deleteError) {
        if (deleteError.code === "23503") {
          toast.error(
            "No se pudo eliminar la sucursal porque aún tiene registros vinculados en Supabase.",
          );
          return;
        }
        throw deleteError;
      }

      if (!hasAffectedRows(deletedRows)) {
        toast.error(
          "Supabase bloqueó el borrado (0 filas afectadas). Activa la política RLS de DELETE para la tabla 'sucursales' en Supabase.",
        );
        return;
      }

      if (branchAssets && branchAssets.length > 0) {
        const storagePaths = branchAssets
          .map((a: any) => extractStoragePath(a.url_imagen || "", "galeria"))
          .filter((p): p is string => Boolean(p));
        if (storagePaths.length > 0) {
          await supabase.storage.from("galeria").remove(storagePaths);
        }
      }

      removeSucursal(branchToDelete.id);
      setConfirmDeleteOpen(false);
      toast.success(`Sucursal "${branchToDelete.nombre}" eliminada correctamente`);
    } catch (error: any) {
      console.error(error);
      toast.error(
        error?.message
          ? `Error al eliminar sucursal: ${error.message}`
          : "No se pudo eliminar la sucursal",
      );
    } finally {
      setIsDeletingBranch(false);
    }
  };

  const handleSaveEmpresaIdentity = async (e: FormEvent) => {
    e.preventDefault();
    if (!empresaActiva) {
      toast.info("Activa o selecciona una empresa en Supabase para editar su línea blanca.");
      return;
    }

    const cleanNombre = empNombre.trim();
    const cleanSlug = normalizeTenantSlug(empSlug || cleanNombre);
    const validColor = normalizeTenantColor(empColor) ?? DEFAULT_TENANT_COLOR;
    if (!cleanNombre) {
      toast.error("El nombre comercial de la empresa es obligatorio.");
      return;
    }

    const patch = {
      nombre: cleanNombre,
      nit: empNit.trim() || null,
      slug: cleanSlug,
      logo_url: empLogoUrl.trim() || null,
      color_principal: validColor,
    };

    setIsSavingEmpresa(true);
    try {
      if (supabase) {
        const { error } = await supabase
          .from("empresas")
          .update(patch)
          .eq("id", empresaActiva.id);
        if (error) throw error;
      }
      updateEmpresaLocal(empresaActiva.id, patch);
      applyWhiteLabelThemeToDocument(validColor);
      toast.success("Identidad de línea blanca actualizada");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar la línea blanca de la empresa");
    } finally {
      setIsSavingEmpresa(false);
    }
  };

  const handleAddTeamMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!empresaActiva) return;
    const cleanNombre = inviteNombre.trim();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanNombre || !cleanEmail.includes("@")) {
      toast.error("Ingresa nombre y correo electrónico válidos del integrante.");
      return;
    }

    if (!supabase) {
      const created: Perfil = {
        id: `perfil-team-${Date.now()}`,
        empresa_id: empresaActiva.id,
        nombre: cleanNombre,
        email: cleanEmail,
        rol: inviteRol,
        activo: true,
      };
      setEquipoEmpresa([created, ...equipoEmpresa]);
      setInviteNombre("");
      setInviteEmail("");
      toast.success(`${cleanNombre} añadido al equipo como ${inviteRol}`);
      return;
    }

    setIsInvitingMember(true);
    try {
      const { data, error } = await supabase
        .from("perfiles")
        .insert([
          {
            user_id: null,
            empresa_id: empresaActiva.id,
            nombre: cleanNombre,
            email: cleanEmail,
            rol: inviteRol,
            activo: true,
          },
        ])
        .select()
        .single();

      if (error) throw error;
      if (data) {
        setEquipoEmpresa([data as Perfil, ...equipoEmpresa]);
        setInviteNombre("");
        setInviteEmail("");
        toast.success(`Perfil de equipo creado para ${cleanNombre}`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo añadir el integrante en Supabase");
    } finally {
      setIsInvitingMember(false);
    }
  };

  const handleToggleMemberRole = async (member: Perfil) => {
    if (member.rol === "superadmin") return;
    const nextRole: TenantRole = member.rol === "admin" ? "usuario" : "admin";
    if (supabase) {
      const { error } = await supabase
        .from("perfiles")
        .update({ rol: nextRole })
        .eq("id", member.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    }
    setEquipoEmpresa(
      equipoEmpresa.map((m) => (m.id === member.id ? { ...m, rol: nextRole } : m)),
    );
    toast.success(`Rol de ${member.nombre} cambiado a ${nextRole}`);
  };

  const handleToggleMemberActive = async (member: Perfil) => {
    const nextActive = member.activo === false;
    if (supabase) {
      const { error } = await supabase
        .from("perfiles")
        .update({ activo: nextActive })
        .eq("id", member.id);
      if (error) {
        toast.error(error.message);
        return;
      }
    }
    setEquipoEmpresa(
      equipoEmpresa.map((m) => (m.id === member.id ? { ...m, activo: nextActive } : m)),
    );
    toast.success(
      nextActive
        ? `Usuario ${member.nombre} reactivado`
        : `Usuario ${member.nombre} desactivado`,
    );
  };

  const handleSaveOperationalParams = async (e: FormEvent) => {
    e.preventDefault();
    if (!empresaActiva) {
      toast.info("Esta sección guarda parámetros por empresa en empresas.configuracion.");
      return;
    }
    const pillarSum = Math.round(cfgEducativo + cfgVenta + cfgEstilo);
    if (pillarSum !== 100) {
      toast.error(`La mezcla de pilares por defecto debe sumar 100% (actual: ${pillarSum}%).`);
      return;
    }

    const nextConfig = normalizeTenantConfig(
      {
        ...(empresaActiva.configuracion ?? {}),
        umbral_stock_bajo: cfgStockThreshold,
        modo_autonomo_defecto: cfgAutoMode,
        tono_defecto: cfgTone,
        intervalo_horas_post: cfgIntervalHours,
        cantidad_piezas_defecto: cfgPieceCount,
        ratio_imagen_defecto: cfgImageRatio,
        pilares_defecto: {
          Educativo: cfgEducativo,
          Venta: cfgVenta,
          "Estilo de vida": cfgEstilo,
        },
      },
      empresaActiva.plan,
    );

    setIsSavingParams(true);
    try {
      if (supabase) {
        const { error } = await supabase
          .from("empresas")
          .update({ configuracion: nextConfig })
          .eq("id", empresaActiva.id);
        if (error) throw error;
      }
      updateEmpresaLocal(empresaActiva.id, { configuracion: nextConfig });
      toast.success("Parámetros operativos actualizados sin tocar código");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudieron guardar los parámetros en Supabase");
    } finally {
      setIsSavingParams(false);
    }
  };

  const handleExportHistory = async (format: "csv" | "json") => {
    setIsExporting(true);
    try {
      let rows: Array<{
        id: string;
        sucursal: string;
        red_social: string;
        estado: string;
        fecha_publicacion: string;
        texto_copy: string;
      }> = [];

      if (supabase && empresaActiva?.id) {
        const { data, error } = await supabase
          .from("publicaciones")
          .select("id, red_social, estado, fecha_publicacion, texto_copy, sucursales(nombre)")
          .eq("empresa_id", empresaActiva.id)
          .order("fecha_publicacion", { ascending: false });

        if (error) throw error;
        type ExportRow = {
          id: string | number;
          red_social?: string | null;
          estado?: string | null;
          fecha_publicacion?: string | null;
          texto_copy?: string | null;
          sucursales?: { nombre?: string | null } | null;
        };
        rows = ((data ?? []) as unknown as ExportRow[]).map((r) => ({
          id: String(r.id),
          sucursal: r.sucursales?.nombre ?? sucursalActiva?.nombre ?? "Principal",
          red_social: String(r.red_social ?? ""),
          estado: String(r.estado ?? ""),
          fecha_publicacion: String(r.fecha_publicacion ?? ""),
          texto_copy: String(r.texto_copy ?? ""),
        }));
      } else {
        rows = samplePosts.map((p) => ({
          id: String(p.id),
          sucursal: sucursalActiva?.nombre ?? "Principal",
          red_social: p.network,
          estado: p.status,
          fecha_publicacion: p.when,
          texto_copy: p.copy,
        }));
      }

      const content =
        format === "json"
          ? JSON.stringify(
              {
                empresa: empresaActiva?.nombre ?? "AutoSocial AI",
                exportado_en: new Date().toISOString(),
                total: rows.length,
                publicaciones: rows,
              },
              null,
              2,
            )
          : serializeTenantHistoryCsv(rows);

      const blob = new Blob([content], {
        type: format === "json" ? "application/json;charset=utf-8" : "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `historial-${empresaActiva?.slug ?? "autosocial"}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Historial exportado en ${format.toUpperCase()}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error al exportar el historial");
    } finally {
      setIsExporting(false);
    }
  };

  const planDetails = empresaActiva ? PLAN_DEFAULT_LIMITS[empresaActiva.plan] : PLAN_DEFAULT_LIMITS.emprendedor;
  const aiCallsUsed =
    supabase && liveAiCalls !== null
      ? liveAiCalls
      : empresaActiva
        ? (demoMetricsByEmpresa[empresaActiva.id]?.aiCallsThisMonth ?? 0)
        : 0;
  const aiQuota = evaluateAiQuotaStatus(aiCallsUsed, tenantCfg, empresaActiva?.plan ?? "emprendedor");
  const branchCap = canCreateBranchForTenant(
    sucursales.length,
    tenantCfg,
    empresaActiva?.plan ?? "emprendedor",
  );

  return (
    <AppShell
      title="Configuración de Espacio"
      subtitle="Administra sucursales, línea blanca, equipo, parámetros operativos e integraciones"
    >
      <Tabs defaultValue="sucursales" className="space-y-5">
        <TabsList className="flex flex-wrap h-auto">
          <TabsTrigger value="sucursales">Sucursales</TabsTrigger>
          <TabsTrigger value="empresa">Empresa y Equipo</TabsTrigger>
          <TabsTrigger value="parametros">Parámetros</TabsTrigger>
          <TabsTrigger value="plan">Plan y Exportar</TabsTrigger>
          <TabsTrigger value="integraciones">Integraciones</TabsTrigger>
        </TabsList>

        {/* TAB 1: SUCURSALES */}
        <TabsContent value="sucursales" className="space-y-5">
          <div className="grid gap-3 sm:flex sm:items-end sm:justify-between">
            <div className="space-y-2 sm:w-72">
              <Label>
                Sucursal Activa ({sucursales.length}/{branchCap.maxAllowed} de tu plan)
              </Label>
              <Select
                value={sucursalActiva?.id ?? ""}
                onValueChange={(id) => {
                  const selected = sucursales.find((b) => b.id === id) ?? null;
                  setSucursalActiva(selected);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona una sucursal" />
                </SelectTrigger>
                <SelectContent>
                  {sucursales.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.nombre}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" onClick={handleCreateBranch}>
              <Plus /> Añadir nueva sucursal
            </Button>
          </div>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="font-display">Editar sucursal</CardTitle>
              <CardDescription>Ajusta cómo la IA habla en nombre de esta sede.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="branch-name">Nombre de la Sucursal</Label>
                <Input
                  id="branch-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Sede Centro"
                  disabled={!sucursalActiva}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch-tone">Tono de Voz</Label>
                <Textarea
                  id="branch-tone"
                  rows={3}
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  placeholder="Ej. Cercano y cálido, profesional o corporativo según la identidad de la sede."
                  disabled={!sucursalActiva}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch-rules">Reglas Negativas (Negative Prompts)</Label>
                <Textarea
                  id="branch-rules"
                  rows={3}
                  value={rules}
                  onChange={(e) => setRules(e.target.value)}
                  placeholder={'Nunca mencionar a la competencia. No usar "barato" ni "instantáneo".'}
                  disabled={!sucursalActiva}
                />
              </div>

              <div className="space-y-4 rounded-xl border bg-muted/40 p-4">
                <div className="flex items-center gap-2">
                  <Palette className="h-4 w-4 text-violet" />
                  <p className="text-sm font-semibold text-foreground">
                    Identidad Visual (Brand Kit)
                  </p>
                </div>
                <p className="text-xs text-muted-foreground">
                  La IA usa estos datos para describir la paleta, el estilo y el espacio del logo
                  en los prompts visuales. Todo es opcional.
                </p>

                <div className="grid gap-3 sm:grid-cols-3">
                  {BRAND_COLOR_FIELDS.map(({ key, label }) => (
                    <div key={key} className="space-y-2">
                      <Label htmlFor={`brand-${key}`}>{label}</Label>
                      <div className="flex items-center gap-2">
                        <input
                          id={`brand-${key}`}
                          type="color"
                          aria-label={label}
                          value={brandKit[key] ?? DEFAULT_TENANT_COLOR}
                          onChange={(e) => updateBrandColor(key, e.target.value)}
                          disabled={!sucursalActiva}
                          className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-card p-0.5 disabled:cursor-not-allowed disabled:opacity-50"
                        />
                        <Input
                          value={brandKit[key] ?? ""}
                          onChange={(e) => updateBrandColor(key, e.target.value)}
                          placeholder="#RRGGBB"
                          disabled={!sucursalActiva}
                          className="font-mono text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="brand-visual-style">Estilo visual</Label>
                  <Textarea
                    id="brand-visual-style"
                    rows={2}
                    value={brandKit.visual_style ?? ""}
                    onChange={(e) =>
                      setBrandKit((prev) => ({
                        ...prev,
                        visual_style: e.target.value.trim() ? e.target.value : undefined,
                      }))
                    }
                    placeholder="Ej. Minimalista moderno, iluminación cálida, estilo editorial."
                    disabled={!sucursalActiva}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="brand-reserve-logo">Reservar espacio para el logo</Label>
                    <p className="text-xs text-muted-foreground">
                      Añade una zona limpia en la composición para superponer el logo después.
                    </p>
                  </div>
                  <Switch
                    id="brand-reserve-logo"
                    checked={brandKit.reserve_logo_space ?? false}
                    onCheckedChange={(checked) =>
                      setBrandKit((prev) => ({ ...prev, reserve_logo_space: checked }))
                    }
                    disabled={!sucursalActiva}
                  />
                </div>
              </div>
            </CardContent>
            <CardFooter className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="destructive"
                disabled={!sucursalActiva || isDeletingBranch}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                <Trash2 /> Eliminar Sucursal
              </Button>
              <Button variant="cta" disabled={!sucursalActiva} onClick={handleSaveBranch}>
                <Save /> Guardar Cambios
              </Button>
            </CardFooter>
          </Card>

          <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <TriangleAlert className="h-5 w-5 text-destructive" />
                  ¿Estás seguro de eliminar esta sucursal?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  Vas a eliminar permanentemente la sucursal{" "}
                  <strong className="text-foreground">"{sucursalActiva?.nombre}"</strong> junto
                  con sus publicaciones, activos e integraciones vinculadas. Esta acción no se
                  puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={isDeletingBranch}>Cancelar</AlertDialogCancel>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={isDeletingBranch}
                  onClick={handleDeleteBranch}
                >
                  {isDeletingBranch ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  {isDeletingBranch ? "Eliminando..." : "Sí, eliminar sucursal"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </TabsContent>

        {/* TAB 2: EMPRESA, LÍNEA BLANCA Y EQUIPO (Partes 7 & 9) */}
        <TabsContent value="empresa" className="grid gap-5 lg:grid-cols-2">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Building2 className="h-5 w-5 text-primary" /> Línea Blanca de la Empresa
              </CardTitle>
              <CardDescription>
                Personaliza logo, color principal y nombre visible sin tocar código.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleSaveEmpresaIdentity}>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="emp-nombre">Nombre comercial</Label>
                  <Input
                    id="emp-nombre"
                    value={empNombre}
                    onChange={(e) => setEmpNombre(e.target.value)}
                    disabled={!empresaActiva}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="emp-nit">NIT (opcional)</Label>
                    <Input
                      id="emp-nit"
                      value={empNit}
                      onChange={(e) => setEmpNit(e.target.value)}
                      placeholder="900.123.456-7"
                      disabled={!empresaActiva}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="emp-slug">Slug de acceso (/e/slug)</Label>
                    <Input
                      id="emp-slug"
                      value={empSlug}
                      onChange={(e) => setEmpSlug(normalizeTenantSlug(e.target.value))}
                      disabled={!empresaActiva}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="emp-logo">URL del logo (opcional)</Label>
                  <Input
                    id="emp-logo"
                    value={empLogoUrl}
                    onChange={(e) => setEmpLogoUrl(e.target.value)}
                    placeholder="https://..."
                    disabled={!empresaActiva}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Color principal de la marca</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Select value={empColor} onValueChange={setEmpColor} disabled={!empresaActiva}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TENANT_THEME_PRESETS.map((p) => (
                          <SelectItem key={p.id} value={p.hex}>
                            {p.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={normalizeTenantColor(empColor) ?? DEFAULT_TENANT_COLOR}
                        onChange={(e) => setEmpColor(e.target.value.toUpperCase())}
                        disabled={!empresaActiva}
                        className="h-9 w-12 rounded-md border border-input bg-card p-0.5"
                      />
                      <Input
                        value={empColor}
                        onChange={(e) => setEmpColor(e.target.value)}
                        className="font-mono text-xs"
                        disabled={!empresaActiva}
                      />
                    </div>
                  </div>
                </div>
                {empresaActiva?.slug && (
                  <p className="rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                    Enlace white-label:{" "}
                    <Link
                      to="/e/$slug"
                      params={{ slug: empresaActiva.slug }}
                      className="font-semibold text-primary underline"
                    >
                      {buildTenantEntryPath(empresaActiva.slug)}
                    </Link>
                  </p>
                )}
              </CardContent>
              <CardFooter>
                <Button
                  type="submit"
                  variant="cta"
                  className="w-full"
                  disabled={!empresaActiva || isSavingEmpresa}
                >
                  <Save className="h-4 w-4" /> Guardar Línea Blanca
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Users className="h-5 w-5 text-primary" /> Equipo y Roles ({equipoEmpresa.length})
              </CardTitle>
              <CardDescription>
                Administra quién opera las redes (<code>usuario</code>) y quién administra la marca
                y el negocio (<code>admin</code>).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleAddTeamMember} className="grid gap-2.5 rounded-xl border bg-muted/30 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    value={inviteNombre}
                    onChange={(e) => setInviteNombre(e.target.value)}
                    placeholder="Nombre del empleado"
                  />
                  <Input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="correo@negocio.co"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={inviteRol}
                    onValueChange={(v) => setInviteRol(v as Exclude<TenantRole, "superadmin">)}
                  >
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="usuario">Usuario (opera contenido y fotos)</SelectItem>
                      <SelectItem value="admin">Admin (marca, equipo y ajustes)</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="submit" size="sm" variant="outline" disabled={isInvitingMember}>
                    <UserPlus className="h-4 w-4" /> Añadir
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                {equipoEmpresa.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No hay más integrantes registrados todavía.
                  </p>
                ) : (
                  equipoEmpresa.map((member) => (
                    <div
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{member.nombre}</p>
                        <p className="truncate text-muted-foreground">
                          {member.email ?? "Sin correo"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="capitalize">
                          {member.rol ?? "usuario"}
                        </Badge>
                        {member.rol !== "superadmin" && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleToggleMemberRole(member)}
                            >
                              Cambiar rol
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={member.activo === false ? "cta" : "ghost"}
                              onClick={() => void handleToggleMemberActive(member)}
                            >
                              {member.activo === false ? "Reactivar" : "Desactivar"}
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: PARÁMETROS OPERATIVOS (Parte 8) */}
        <TabsContent value="parametros">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <SlidersHorizontal className="h-5 w-5 text-primary" /> Parámetros Operativos
                Configurables
              </CardTitle>
              <CardDescription>
                Reglas de operación leídas desde <code>empresas.configuracion</code> sin modificar
                código.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleSaveOperationalParams}>
              <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cfg-stock">Umbral de alerta pocas fotos</Label>
                  <Input
                    id="cfg-stock"
                    type="number"
                    min={1}
                    max={30}
                    value={cfgStockThreshold}
                    onChange={(e) => setCfgStockThreshold(Number(e.target.value) || 5)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cfg-interval">Intervalo al agendar (horas)</Label>
                  <Input
                    id="cfg-interval"
                    type="number"
                    min={1}
                    max={72}
                    value={cfgIntervalHours}
                    onChange={(e) => setCfgIntervalHours(Number(e.target.value) || 6)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Tono por defecto</Label>
                  <Select value={cfgTone} onValueChange={setCfgTone}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {["Cercano", "Profesional", "Divertido", "Inspirador"].map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Piezas visuales semanales</Label>
                  <Select
                    value={String(cfgPieceCount)}
                    onValueChange={(v) => setCfgPieceCount(Number(v))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 pieza</SelectItem>
                      <SelectItem value="3">3 piezas</SelectItem>
                      <SelectItem value="5">5 piezas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Proporción visual por defecto</Label>
                  <Select
                    value={cfgImageRatio}
                    onValueChange={(v) =>
                      setCfgImageRatio(v as typeof cfgImageRatio)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="4:5">4:5 (Feed vertical)</SelectItem>
                      <SelectItem value="1:1">1:1 (Cuadrado)</SelectItem>
                      <SelectItem value="9:16">9:16 (Stories / Reels)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-3 py-2">
                  <div>
                    <p className="text-xs font-semibold">Modo Autónomo por defecto</p>
                    <p className="text-[11px] text-muted-foreground">
                      {cfgAutoMode ? "Agenda directo" : "Supervisado"}
                    </p>
                  </div>
                  <Switch checked={cfgAutoMode} onCheckedChange={setCfgAutoMode} />
                </div>

                <div className="sm:col-span-2 lg:col-span-3 grid gap-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Pilar Educativo (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={cfgEducativo}
                      onChange={(e) => setCfgEducativo(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Pilar Venta (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={cfgVenta}
                      onChange={(e) => setCfgVenta(Number(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Pilar Estilo de vida (%)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      value={cfgEstilo}
                      onChange={(e) => setCfgEstilo(Number(e.target.value) || 0)}
                    />
                  </div>
                </div>
              </CardContent>
              <CardFooter>
                <Button type="submit" variant="cta" disabled={!empresaActiva || isSavingParams}>
                  <Save className="h-4 w-4" /> Guardar Parámetros
                </Button>
              </CardFooter>
            </form>
          </Card>
        </TabsContent>

        {/* TAB 4: PLAN Y EXPORTAR (Parte 7) */}
        <TabsContent value="plan" className="grid gap-5 md:grid-cols-2">
          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <CreditCard className="h-5 w-5 text-primary" /> Plan Contratado y Cuotas
              </CardTitle>
              <CardDescription>
                Resumen comercial y límites operativos asignados a tu empresa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-muted-foreground">Plan actual</span>
                <strong>
                  {planDetails.name} (${planDetails.priceMonthlyCop.toLocaleString("es-CO")} COP/mes)
                </strong>
              </div>
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-muted-foreground">Estado de suscripción</span>
                <Badge
                  variant={
                    empresaActiva?.estado === "activa"
                      ? "published"
                      : empresaActiva?.estado === "suspendida"
                        ? "error"
                        : "pending"
                  }
                >
                  {empresaActiva?.estado ?? "en_prueba"}
                </Badge>
              </div>
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-muted-foreground">Sucursales activas</span>
                <strong>
                  {sucursales.length} / {branchCap.maxAllowed}
                </strong>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Consumo mensual de IA</span>
                <strong>
                  {aiQuota.used} / {aiQuota.limit} consultas
                </strong>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-display text-lg">
                <Download className="h-5 w-5 text-primary" /> Exportar Historial del Espacio
              </CardTitle>
              <CardDescription>
                Descarga las publicaciones y trazabilidad completa de tu empresa (Ley 1581).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Incluye sucursal, red social, estado, fecha programada y texto generado para todas
                las sedes de tu empresa.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="cta"
                  disabled={isExporting}
                  onClick={() => void handleExportHistory("csv")}
                >
                  <Download className="h-4 w-4" /> Exportar CSV
                </Button>
                <Button
                  variant="outline"
                  disabled={isExporting}
                  onClick={() => void handleExportHistory("json")}
                >
                  <Download className="h-4 w-4" /> Exportar JSON
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: INTEGRACIONES */}
        <TabsContent value="integraciones" className="grid gap-4 md:grid-cols-2">
          <Card className="shadow-card">
            <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
              <div className="flex gap-1.5">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-success-soft text-success">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              </div>
              <Badge variant="published">Activo por defecto</Badge>
            </CardHeader>
            <CardContent className="space-y-2">
              <CardTitle className="font-display text-base">
                Publicación Manual Asistida
              </CardTitle>
              <CardDescription>
                Flujo principal sin depender de permisos externos: genera tu parrilla con IA, copia
                el texto en 1 clic, descarga la imagen optimizada y marca cada pieza como publicada
                al subirla a tus redes.
              </CardDescription>
            </CardContent>
          </Card>

          {integrations.map((it) => {
            const isExpired = metaCapability.hasExpiredToken;
            const isConnected = metaCapability.mode === "meta" && !isExpired;
            const statusLabel = !tenantCfg.modulo_meta_activo
              ? "Habilitable en Plan Negocio"
              : isExpired
                ? "Token Expirado (190)"
                : metaCapability.usesPilotServerEnv
                  ? "Conectado (Piloto)"
                  : metaCapability.hasOwnToken
                    ? "Conectado"
                    : "No vinculado (Opcional)";
            return (
              <Card key={it.name} className="shadow-card">
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
                  <div className="flex gap-1.5">
                    {it.icons.map((I, i) => (
                      <div
                        key={i}
                        className="grid h-10 w-10 place-items-center rounded-xl bg-primary-soft text-primary"
                      >
                        <I className="h-5 w-5" />
                      </div>
                    ))}
                  </div>
                  <Badge
                    variant={isExpired ? "error" : isConnected ? "published" : "secondary"}
                  >
                    {statusLabel}
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <CardTitle className="font-display text-base">{it.name}</CardTitle>
                    <CardDescription>{it.desc}</CardDescription>
                  </div>

                  {!tenantCfg.modulo_meta_activo && (
                    <p className="rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
                      El módulo directo de Meta Graph API está desactivado en tu configuración
                      actual (se habilita desde Plan Negocio / Superadmin).
                    </p>
                  )}

                  <div className="space-y-2 pt-1">
                    <div className="space-y-1">
                      <Label htmlFor="meta-page-id" className="text-xs">
                        Facebook Page ID (opcional si el token resuelve /me)
                      </Label>
                      <Input
                        id="meta-page-id"
                        value={pageIdInput}
                        onChange={(e) => setPageIdInput(e.target.value)}
                        placeholder="Ej. 123456789012345"
                        className="font-mono text-xs"
                        disabled={!sucursalActiva || isSyncingMeta || !tenantCfg.modulo_meta_activo}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="meta-ig-user-id" className="text-xs">
                        Instagram Business User ID (opcional)
                      </Label>
                      <Input
                        id="meta-ig-user-id"
                        value={igUserIdInput}
                        onChange={(e) => setIgUserIdInput(e.target.value)}
                        placeholder="Ej. 17841400000000000"
                        className="font-mono text-xs"
                        disabled={!sucursalActiva || isSyncingMeta || !tenantCfg.modulo_meta_activo}
                      />
                    </div>
                  </div>
                </CardContent>
                <CardFooter>
                  <Button
                    variant="cta"
                    className="w-full"
                    disabled={!sucursalActiva || isSyncingMeta || !tenantCfg.modulo_meta_activo}
                    onClick={handleSyncMetaIntegration}
                  >
                    {isSyncingMeta ? (
                      <Loader2 className="animate-spin" />
                    ) : isConnected ? (
                      <CheckCircle2 />
                    ) : (
                      <Plug />
                    )}
                    {isSyncingMeta
                      ? "Verificando con Meta..."
                      : "Verificar y Guardar IDs de Meta"}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
