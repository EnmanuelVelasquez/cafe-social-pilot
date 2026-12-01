import { beforeEach, describe, expect, it } from "vitest";
import { useTenantStore } from "@/lib/store";
import {
  DEFAULT_TENANT_COLOR,
  buildAssetStorageObjectPath,
  buildNewEmpresaRecord,
  buildTenantEntryPath,
  canCreateBranchForTenant,
  evaluateAiQuotaStatus,
  filterRowsByEmpresaId,
  isMissingMultitenantSchemaError,
  normalizeTenantColor,
  normalizeTenantConfig,
  normalizeTenantSlug,
  resolveTenantPermissions,
  resolveWhiteLabelCssOverrides,
  serializeTenantHistoryCsv,
} from "@/lib/tenant";

describe("Arquitectura Multiempresa (src/lib/tenant.ts)", () => {
  beforeEach(() => {
    useTenantStore.getState().resetTenantState();
  });

  it("normaliza slugs URL de línea blanca y colores corporativos", () => {
    expect(normalizeTenantSlug("  Café Don Juan · Norte  ")).toBe("cafe-don-juan-norte");
    expect(normalizeTenantSlug("Asadero El Roble!")).toBe("asadero-el-roble");
    expect(normalizeTenantSlug("   ")).toBe("mi-empresa");

    expect(buildTenantEntryPath("Café Don Juan")).toBe("/e/cafe-don-juan");

    expect(normalizeTenantColor("#1e3a8a")).toBe("#1E3A8A");
    expect(normalizeTenantColor("#abc")).toBe("#AABBCC");
    expect(normalizeTenantColor("azul")).toBeNull();
  });

  it("resuelve los 7 parámetros configurables y topes de plan sin tocar código", () => {
    const empDefaults = normalizeTenantConfig(undefined, "emprendedor");
    expect(empDefaults.umbral_stock_bajo).toBe(5);
    expect(empDefaults.modo_autonomo_defecto).toBe(false);
    expect(empDefaults.intervalo_horas_post).toBe(6);
    expect(empDefaults.cantidad_piezas_defecto).toBe(3);
    expect(empDefaults.ratio_imagen_defecto).toBe("4:5");
    expect(empDefaults.max_sucursales).toBe(1);
    expect(empDefaults.modulo_meta_activo).toBe(false);
    expect(empDefaults.cuota_mensual_ia).toBe(200);
    expect(empDefaults.pilares_defecto).toEqual({
      Educativo: 40,
      Venta: 30,
      "Estilo de vida": 30,
    });

    const negCustom = normalizeTenantConfig(
      {
        umbral_stock_bajo: 3,
        modo_autonomo_defecto: true,
        tono_defecto: "Profesional",
        intervalo_horas_post: 12,
        cantidad_piezas_defecto: 5,
        ratio_imagen_defecto: "9:16",
        pilares_defecto: { Educativo: 50, Venta: 30, "Estilo de vida": 20 },
      },
      "negocio",
    );
    expect(negCustom.umbral_stock_bajo).toBe(3);
    expect(negCustom.modo_autonomo_defecto).toBe(true);
    expect(negCustom.tono_defecto).toBe("Profesional");
    expect(negCustom.intervalo_horas_post).toBe(12);
    expect(negCustom.cantidad_piezas_defecto).toBe(5);
    expect(negCustom.ratio_imagen_defecto).toBe("9:16");
    expect(negCustom.max_sucursales).toBe(3);
    expect(negCustom.modulo_meta_activo).toBe(true);
    expect(negCustom.cuota_mensual_ia).toBe(450);
  });

  it("aplica la matriz de permisos por rol (usuario, admin, superadmin) y bloquea empresas suspendidas", () => {
    const empleado = resolveTenantPermissions("usuario", "activa", true);
    expect(empleado.canAccessApp).toBe(true);
    expect(empleado.canOperateContent).toBe(true);
    expect(empleado.canManageBrand).toBe(false);
    expect(empleado.canManageTeamAndBranding).toBe(false);
    expect(empleado.canManageBranchesAndMeta).toBe(false);
    expect(empleado.canViewBillingAndExport).toBe(false);
    expect(empleado.canAccessSuperadmin).toBe(false);

    const admin = resolveTenantPermissions("admin", "en_prueba", true);
    expect(admin.canAccessApp).toBe(true);
    expect(admin.canManageBrand).toBe(true);
    expect(admin.canManageTeamAndBranding).toBe(true);
    expect(admin.canViewBillingAndExport).toBe(true);
    expect(admin.canAccessSuperadmin).toBe(false);

    const suspendida = resolveTenantPermissions("admin", "suspendida", true);
    expect(suspendida.isSuspended).toBe(true);
    expect(suspendida.canAccessApp).toBe(false);
    expect(suspendida.canOperateContent).toBe(false);
    expect(suspendida.canManageBrand).toBe(false);

    const inactivo = resolveTenantPermissions("usuario", "activa", false);
    expect(inactivo.canAccessApp).toBe(false);

    const superadmin = resolveTenantPermissions("superadmin", null, true);
    expect(superadmin.canAccessApp).toBe(true);
    expect(superadmin.canAccessSuperadmin).toBe(true);
  });

  it("exige el tope de sucursales por plan y construye rutas Storage aisladas por empresa_id", () => {
    expect(canCreateBranchForTenant(0, undefined, "emprendedor").allowed).toBe(true);
    const blocked = canCreateBranchForTenant(1, undefined, "emprendedor");
    expect(blocked.allowed).toBe(false);
    expect(blocked.maxAllowed).toBe(1);

    expect(canCreateBranchForTenant(2, undefined, "negocio").allowed).toBe(true);
    expect(canCreateBranchForTenant(3, undefined, "negocio").allowed).toBe(false);

    expect(buildAssetStorageObjectPath("suc-1", "mi foto.png", "emp-a", 12345)).toBe(
      "emp-a/suc-1/12345-mi_foto.png",
    );
    expect(buildAssetStorageObjectPath("suc-1", "foto.jpg", null, 12345)).toBe(
      "suc-1/12345-foto.jpg",
    );
  });

  it("garantiza aislamiento entre Empresa A y Empresa B en filtros y demo store", () => {
    const rows = [
      { id: "1", empresa_id: "emp-cafe-don-juan", nombre: "Sede Centro" },
      { id: "2", empresa_id: "emp-asadero-el-roble", nombre: "Asadero Principal" },
    ];
    expect(filterRowsByEmpresaId(rows, "emp-cafe-don-juan")).toHaveLength(1);
    expect(filterRowsByEmpresaId(rows, "emp-asadero-el-roble")[0]?.id).toBe("2");
    expect(filterRowsByEmpresaId(rows, null)).toEqual([]);

    const created = useTenantStore.getState().addEmpresaDemo({
      nombre: "Heladería Nevado",
      plan: "emprendedor",
    });
    expect(created.slug).toBe("heladeria-nevado");
    expect(created.estado).toBe("en_prueba");

    useTenantStore.getState().switchDemoContext({
      empresaId: created.id,
      rol: "admin",
    });
    expect(useTenantStore.getState().empresaActiva?.nombre).toBe("Heladería Nevado");

    useTenantStore.getState().setEmpresaEstadoDemo(created.id, "suspendida");
    expect(useTenantStore.getState().permisos.isSuspended).toBe(true);
    expect(useTenantStore.getState().permisos.canAccessApp).toBe(false);
  });

  it("calcula overrides CSS de línea blanca, cuota IA, exportación CSV y errores de migración", () => {
    expect(resolveWhiteLabelCssOverrides(DEFAULT_TENANT_COLOR)).toBeNull();
    const customCss = resolveWhiteLabelCssOverrides("#7C2D12");
    expect(customCss?.["--primary"]).toBe("#7C2D12");
    expect(customCss?.["--cta"]).toBe("#7C2D12");

    expect(evaluateAiQuotaStatus(45, undefined, "emprendedor")).toEqual({
      used: 45,
      limit: 200,
      remaining: 155,
      exceeded: false,
    });
    expect(evaluateAiQuotaStatus(220, undefined, "emprendedor").exceeded).toBe(true);

    const csv = serializeTenantHistoryCsv([
      {
        id: "p1",
        sucursal: "Sede Centro",
        red_social: "Instagram",
        estado: "publicado",
        fecha_publicacion: "2026-11-30",
        texto_copy: 'Café "especial" de origen',
      },
    ]);
    expect(csv).toContain("id,sucursal,red_social,estado,fecha_publicacion,texto_copy");
    expect(csv).toContain('"Café ""especial"" de origen"');

    expect(
      isMissingMultitenantSchemaError({
        code: "42P01",
        message: 'relation "public.empresas" does not exist',
      }),
    ).toBe(true);
    expect(
      isMissingMultitenantSchemaError({ code: "42501", message: "permission denied" }),
    ).toBe(false);

    const empRecord = buildNewEmpresaRecord({ nombre: "Café Andes" });
    expect(empRecord.slug).toBe("cafe-andes");
    expect(empRecord.color_principal).toBe(DEFAULT_TENANT_COLOR);
  });
});
