import type {
  Empresa,
  Perfil,
  TenantConfig,
  TenantPillarsConfig,
  TenantPlan,
  TenantRole,
  TenantStatus,
} from "@/types";

export const DEFAULT_TENANT_COLOR = "#1E3A8A";

export interface TenantThemePreset {
  id: string;
  label: string;
  hex: string;
}

export const TENANT_THEME_PRESETS: readonly TenantThemePreset[] = [
  { id: "cobalto", label: "Azul Cobalto", hex: "#1E3A8A" },
  { id: "cafe", label: "Espresso Tostado", hex: "#7C2D12" },
  { id: "esmeralda", label: "Verde Origen", hex: "#065F46" },
  { id: "terracota", label: "Terracota Artesanal", hex: "#9A3412" },
  { id: "ciruela", label: "Vino Editorial", hex: "#6B21A8" },
] as const;

export interface ResolvedTenantConfig {
  umbral_stock_bajo: number;
  modo_autonomo_defecto: boolean;
  tono_defecto: string;
  intervalo_horas_post: number;
  pilares_defecto: TenantPillarsConfig;
  cantidad_piezas_defecto: number;
  ratio_imagen_defecto: "4:5" | "1:1" | "9:16";
  max_sucursales: number;
  modulo_meta_activo: boolean;
  cuota_mensual_ia: number;
}

export const PLAN_DEFAULT_LIMITS: Record<
  TenantPlan,
  {
    name: string;
    priceMonthlyCop: number;
    max_sucursales: number;
    cuota_mensual_ia: number;
    modulo_meta_activo: boolean;
  }
> = {
  emprendedor: {
    name: "Plan Emprendedor",
    priceMonthlyCop: 149_000,
    max_sucursales: 1,
    cuota_mensual_ia: 200,
    modulo_meta_activo: false,
  },
  negocio: {
    name: "Plan Negocio",
    priceMonthlyCop: 239_000,
    max_sucursales: 3,
    cuota_mensual_ia: 450,
    modulo_meta_activo: true,
  },
};

export const DEFAULT_RESOLVED_TENANT_CONFIG: ResolvedTenantConfig = {
  umbral_stock_bajo: 5,
  modo_autonomo_defecto: false,
  tono_defecto: "Cercano",
  intervalo_horas_post: 6,
  pilares_defecto: {
    Educativo: 40,
    Venta: 30,
    "Estilo de vida": 30,
  },
  cantidad_piezas_defecto: 3,
  ratio_imagen_defecto: "4:5",
  max_sucursales: 1,
  modulo_meta_activo: false,
  cuota_mensual_ia: 200,
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const ALLOWED_RATIOS = new Set(["4:5", "1:1", "9:16"]);

/**
 * Normaliza el identificador URL (`/e/<slug>`) para cada empresa cliente sin acentos ni espacios.
 */
export function normalizeTenantSlug(raw: string): string {
  const clean = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || "mi-empresa";
}

/**
 * Valida y normaliza el color corporativo en formato hexadecimal (`#RRGGBB`).
 */
export function normalizeTenantColor(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  if (trimmed.length === 4) {
    const r = trimmed[1]!;
    const g = trimmed[2]!;
    const b = trimmed[3]!;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

/**
 * Resuelve la configuración de una empresa (`empresas.configuracion`) combinando valores
 * personalizados con los límites base de su plan (`emprendedor` o `negocio`).
 */
export function normalizeTenantConfig(
  raw: unknown,
  plan: TenantPlan = "emprendedor",
): ResolvedTenantConfig {
  const basePlan = PLAN_DEFAULT_LIMITS[plan] ?? PLAN_DEFAULT_LIMITS.emprendedor;
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};

  const umbralRaw = Number(src["umbral_stock_bajo"]);
  const umbral_stock_bajo =
    Number.isFinite(umbralRaw) && umbralRaw >= 1 && umbralRaw <= 30
      ? Math.round(umbralRaw)
      : DEFAULT_RESOLVED_TENANT_CONFIG.umbral_stock_bajo;

  const intervaloRaw = Number(src["intervalo_horas_post"]);
  const intervalo_horas_post =
    Number.isFinite(intervaloRaw) && intervaloRaw >= 1 && intervaloRaw <= 72
      ? Math.round(intervaloRaw)
      : DEFAULT_RESOLVED_TENANT_CONFIG.intervalo_horas_post;

  const piezasRaw = Number(src["cantidad_piezas_defecto"]);
  const cantidad_piezas_defecto =
    Number.isFinite(piezasRaw) && piezasRaw >= 1 && piezasRaw <= 5
      ? Math.round(piezasRaw)
      : DEFAULT_RESOLVED_TENANT_CONFIG.cantidad_piezas_defecto;

  const ratioRaw =
    typeof src["ratio_imagen_defecto"] === "string"
      ? src["ratio_imagen_defecto"].trim()
      : "";
  const ratio_imagen_defecto = ALLOWED_RATIOS.has(ratioRaw)
    ? (ratioRaw as ResolvedTenantConfig["ratio_imagen_defecto"])
    : DEFAULT_RESOLVED_TENANT_CONFIG.ratio_imagen_defecto;

  const tonoRaw =
    typeof src["tono_defecto"] === "string" ? src["tono_defecto"].trim() : "";
  const tono_defecto = tonoRaw || DEFAULT_RESOLVED_TENANT_CONFIG.tono_defecto;

  const maxSucRaw = Number(src["max_sucursales"]);
  const max_sucursales =
    Number.isFinite(maxSucRaw) && maxSucRaw >= 1 && maxSucRaw <= 50
      ? Math.round(maxSucRaw)
      : basePlan.max_sucursales;

  const cuotaRaw = Number(src["cuota_mensual_ia"]);
  const cuota_mensual_ia =
    Number.isFinite(cuotaRaw) && cuotaRaw >= 10 && cuotaRaw <= 10_000
      ? Math.round(cuotaRaw)
      : basePlan.cuota_mensual_ia;

  const rawPillars =
    src["pilares_defecto"] && typeof src["pilares_defecto"] === "object"
      ? (src["pilares_defecto"] as Record<string, unknown>)
      : {};
  const ed = Number(rawPillars["Educativo"]);
  const ve = Number(rawPillars["Venta"]);
  const es = Number(rawPillars["Estilo de vida"]);
  const pillarsValid =
    Number.isFinite(ed) &&
    Number.isFinite(ve) &&
    Number.isFinite(es) &&
    ed >= 0 &&
    ve >= 0 &&
    es >= 0 &&
    Math.round(ed + ve + es) === 100;

  const pilares_defecto: TenantPillarsConfig = pillarsValid
    ? { Educativo: ed, Venta: ve, "Estilo de vida": es }
    : { ...DEFAULT_RESOLVED_TENANT_CONFIG.pilares_defecto };

  return {
    umbral_stock_bajo,
    modo_autonomo_defecto:
      typeof src["modo_autonomo_defecto"] === "boolean"
        ? src["modo_autonomo_defecto"]
        : DEFAULT_RESOLVED_TENANT_CONFIG.modo_autonomo_defecto,
    tono_defecto,
    intervalo_horas_post,
    pilares_defecto,
    cantidad_piezas_defecto,
    ratio_imagen_defecto,
    max_sucursales,
    modulo_meta_activo:
      typeof src["modulo_meta_activo"] === "boolean"
        ? src["modulo_meta_activo"]
        : basePlan.modulo_meta_activo,
    cuota_mensual_ia,
  };
}

export interface TenantPermissions {
  rol: TenantRole;
  isSuspended: boolean;
  isUserActive: boolean;
  canAccessApp: boolean;
  canOperateContent: boolean;
  canManageBrand: boolean;
  canManageTeamAndBranding: boolean;
  canManageBranchesAndMeta: boolean;
  canViewBillingAndExport: boolean;
  canAccessSuperadmin: boolean;
}

/**
 * Implementa la matriz de 8 permisos del Taller Multiempresa (Parte 5) por rol (`usuario`,
 * `admin`, `superadmin`) y estado de suscripción de la empresa.
 */
export function resolveTenantPermissions(
  rol: TenantRole | null | undefined,
  estado: TenantStatus | null | undefined,
  isUserActive: boolean = true,
): TenantPermissions {
  const effectiveRole: TenantRole = rol ?? "admin";
  const isSuspended = estado === "suspendida";
  const activeFlag = isUserActive !== false;
  const canAccessSuperadmin = effectiveRole === "superadmin" && activeFlag;
  const canAccessApp = canAccessSuperadmin || (activeFlag && !isSuspended);
  const isTenantAdmin = effectiveRole === "admin" && canAccessApp;
  const isTenantOperator =
    (effectiveRole === "admin" || effectiveRole === "usuario") && canAccessApp;

  return {
    rol: effectiveRole,
    isSuspended,
    isUserActive: activeFlag,
    canAccessApp,
    canOperateContent: isTenantOperator,
    canManageBrand: isTenantAdmin,
    canManageTeamAndBranding: isTenantAdmin,
    canManageBranchesAndMeta: isTenantAdmin,
    canViewBillingAndExport: isTenantAdmin,
    canAccessSuperadmin,
  };
}

/**
 * Valida si una empresa puede crear otra sucursal según su plan (`Emprendedor` = 1,
 * `Negocio` = 3) o el tope personalizado configurado por Superadmin.
 */
export function canCreateBranchForTenant(
  currentBranchCount: number,
  config: TenantConfig | ResolvedTenantConfig | null | undefined,
  plan: TenantPlan = "emprendedor",
): { allowed: boolean; maxAllowed: number; reason?: string | undefined } {
  const resolved = normalizeTenantConfig(config, plan);
  const maxAllowed = resolved.max_sucursales;

  if (currentBranchCount >= maxAllowed) {
    const planLabel = PLAN_DEFAULT_LIMITS[plan]?.name ?? plan;
    return {
      allowed: false,
      maxAllowed,
      reason: `Tu ${planLabel} permite máximo ${maxAllowed} ${maxAllowed === 1 ? "sucursal activa" : "sucursales activas"}. Solicita ampliación o cambia a Plan Negocio.`,
    };
  }

  return { allowed: true, maxAllowed };
}

/**
 * Construye la ruta de almacenamiento aislada por empresa y sucursal en el bucket `galeria`:
 * `<empresa_id>/<sucursal_id>/<timestamp>-<archivo>` cuando existe `empresa_id`.
 */
export function buildAssetStorageObjectPath(
  sucursalId: string,
  safeFileName: string,
  empresaId?: string | null | undefined,
  timestampMs: number = Date.now(),
): string {
  const cleanSafeName = safeFileName.replace(/[^a-zA-Z0-9._-]/g, "_") || "imagen.jpg";
  if (empresaId && empresaId.trim()) {
    return `${empresaId.trim()}/${sucursalId}/${timestampMs}-${cleanSafeName}`;
  }
  return `${sucursalId}/${timestampMs}-${cleanSafeName}`;
}

/**
 * Filtra colecciones en memoria garantizando aislamiento estricto por `empresa_id`.
 */
export function filterRowsByEmpresaId<T extends { empresa_id?: string | null | undefined }>(
  rows: ReadonlyArray<T>,
  empresaId: string | null | undefined,
): T[] {
  if (!empresaId) return [];
  return rows.filter((row) => row.empresa_id === empresaId);
}

/**
 * Evalúa si el consumo mensual de IA superó la cuota asignada al plan de la empresa.
 */
export function evaluateAiQuotaStatus(
  usedCallsThisMonth: number,
  config: TenantConfig | ResolvedTenantConfig | null | undefined,
  plan: TenantPlan = "emprendedor",
): { used: number; limit: number; remaining: number; exceeded: boolean } {
  const resolved = normalizeTenantConfig(config, plan);
  const limit = resolved.cuota_mensual_ia;
  const used = Math.max(0, Math.round(usedCallsThisMonth));
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    exceeded: used >= limit,
  };
}

/**
 * Convierte el historial operativo del espacio a formato CSV listo para descarga (Parte 7).
 */
export function serializeTenantHistoryCsv(
  rows: ReadonlyArray<{
    id: string;
    sucursal: string;
    red_social: string;
    estado: string;
    fecha_publicacion: string;
    texto_copy: string;
  }>,
): string {
  const escapeCsv = (val: string) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const header = ["id", "sucursal", "red_social", "estado", "fecha_publicacion", "texto_copy"].join(",");
  const lines = rows.map((r) =>
    [r.id, r.sucursal, r.red_social, r.estado, r.fecha_publicacion, r.texto_copy]
      .map(escapeCsv)
      .join(","),
  );
  return [header, ...lines].join("\n");
}

/**
 * Calcula overrides CSS de línea blanca (Parte 9) sobre tokens semánticos existentes (`--primary`,
 * `--ring`, `--primary-soft`) a partir del `color_principal` de la empresa.
 */
export function resolveWhiteLabelCssOverrides(
  colorPrincipal?: string | null | undefined,
): Record<string, string> | null {
  const validHex = normalizeTenantColor(colorPrincipal);
  if (!validHex || validHex === DEFAULT_TENANT_COLOR) {
    return null;
  }
  return {
    "--primary": validHex,
    "--ring": validHex,
    "--cta": validHex,
    "--primary-soft": `color-mix(in oklab, ${validHex} 14%, white)`,
  };
}

/**
 * Aplica o restaura los tokens semánticos de línea blanca en el documento del navegador.
 */
export function applyWhiteLabelThemeToDocument(
  colorPrincipal?: string | null | undefined,
): void {
  if (typeof document === "undefined" || !document.documentElement) return;
  const style = document.documentElement.style;
  const tokenNames = ["--primary", "--ring", "--cta", "--primary-soft"] as const;
  const overrides = resolveWhiteLabelCssOverrides(colorPrincipal);

  if (!overrides) {
    for (const token of tokenNames) {
      style.removeProperty(token);
    }
    return;
  }

  for (const token of tokenNames) {
    const value = overrides[token];
    if (value) {
      style.setProperty(token, value);
    }
  }
}

/**
 * Detecta errores de Postgres/PostgREST cuando aún no se ha aplicado la migración multiempresa.
 */
export function isMissingMultitenantSchemaError(
  error: { code?: string | undefined; message?: string | undefined } | null | undefined,
): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "42703" || error.code === "PGRST204" || error.code === "PGRST205") {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  const touchesTenantSchema =
    msg.includes("empresas") ||
    msg.includes("empresa_id") ||
    msg.includes("rol") ||
    msg.includes("bootstrap_tenant_for_current_user") ||
    msg.includes("get_empresa_branding_by_slug");

  return (
    touchesTenantSchema &&
    (msg.includes("does not exist") ||
      msg.includes("schema cache") ||
      msg.includes("could not find"))
  );
}

/**
 * Genera el enlace de entrada white-label (`/e/<slug>`) sin requerir dominio personalizado.
 */
export function buildTenantEntryPath(slug: string): string {
  return `/e/${normalizeTenantSlug(slug)}`;
}

/**
 * Construye una fila base de `Empresa` con defaults coherentes según el plan elegido.
 */
export function buildNewEmpresaRecord(input: {
  id?: string | undefined;
  nombre: string;
  nit?: string | undefined;
  slug?: string | undefined;
  plan?: TenantPlan | undefined;
  estado?: TenantStatus | undefined;
  color_principal?: string | undefined;
  logo_url?: string | undefined;
}): Empresa {
  const plan: TenantPlan = input.plan === "negocio" ? "negocio" : "emprendedor";
  const color = normalizeTenantColor(input.color_principal) ?? DEFAULT_TENANT_COLOR;
  const slug = normalizeTenantSlug(input.slug?.trim() ? input.slug : input.nombre);
  const config = normalizeTenantConfig({}, plan);

  return {
    id: input.id ?? `emp-${Date.now()}`,
    nombre: input.nombre.trim() || "Nueva Empresa",
    nit: input.nit?.trim() || null,
    slug,
    logo_url: input.logo_url?.trim() || null,
    color_principal: color,
    plan,
    estado: input.estado ?? "en_prueba",
    configuracion: config,
    created_at: new Date().toISOString(),
  };
}

/** Datos base para demostrar aislamiento entre 2 empresas (Parte 10) en modo demo. */
export const DEMO_SUPERADMIN_PERFIL: Perfil = {
  id: "perfil-superadmin",
  user_id: "demo-superadmin",
  empresa_id: null,
  nombre: "Enmanuel Velásquez (Superadmin)",
  email: "superadmin@autosocial.ai",
  rol: "superadmin",
  activo: true,
};
