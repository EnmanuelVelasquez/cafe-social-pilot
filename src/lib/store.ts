import { create } from "zustand";
import {
  assets as defaultCafeAssets,
  sampleAllBranchesDemo,
  sampleBranches,
  sampleEmpresas,
  samplePerfilesDemo,
  sampleRobleAssets,
} from "@/lib/data";
import {
  DEMO_SUPERADMIN_PERFIL,
  buildNewEmpresaRecord,
  normalizeTenantConfig,
  resolveTenantPermissions,
  type TenantPermissions,
} from "@/lib/tenant";
import type { Empresa, Perfil, Sucursal, TenantPlan, TenantRole, TenantStatus } from "@/types";

/**
 * Calcula la nueva lista de sucursales y la siguiente sucursal activa tras eliminar una sede.
 * Si la sucursal eliminada era la activa, selecciona automáticamente la primera disponible o `null`.
 */
export function resolveNextBranchStateAfterDelete(
  sucursales: Sucursal[],
  deletedId: string,
  currentActive: Sucursal | null = null,
): { sucursales: Sucursal[]; sucursalActiva: Sucursal | null } {
  const nextSucursales = sucursales.filter((s) => s.id !== deletedId);
  if (nextSucursales.length === 0) {
    return { sucursales: [], sucursalActiva: null };
  }

  const stillExists =
    currentActive !== null &&
    currentActive.id !== deletedId &&
    nextSucursales.some((s) => s.id === currentActive.id);

  return {
    sucursales: nextSucursales,
    sucursalActiva: stillExists ? currentActive : (nextSucursales[0] ?? null),
  };
}

/**
 * Selecciona una sucursal por identificador dentro de la lista disponible del espacio activo.
 */
export function selectActiveBranchById(
  sucursales: Sucursal[],
  branchId: string,
): Sucursal | null {
  if (!branchId) return null;
  return sucursales.find((s) => s.id === branchId) ?? null;
}

/**
 * Determina si debe mostrarse el selector rápido de sucursales en la navegación global.
 * Requiere más de una sede cargada y no mostrarse en la vista global sin empresa del superadmin.
 */
export function shouldShowBranchSelector(params: {
  sucursalesCount: number;
  rol: TenantRole;
  hasActiveEmpresa: boolean;
}): boolean {
  if (params.rol === "superadmin" && !params.hasActiveEmpresa) {
    return false;
  }
  return params.sucursalesCount > 1;
}

export interface BranchState {
  sucursales: Sucursal[];
  sucursalActiva: Sucursal | null;
  setSucursales: (sucursales: Sucursal[]) => void;
  setSucursalActiva: (sucursalActiva: Sucursal | null) => void;
  removeSucursal: (deletedId: string) => void;
  resetBranches: () => void;
}

export const useBranchStore = create<BranchState>()((set) => ({
  sucursales: [],
  sucursalActiva: null,
  setSucursales: (sucursales) => set({ sucursales }),
  setSucursalActiva: (sucursalActiva) => set({ sucursalActiva }),
  removeSucursal: (deletedId) =>
    set((state) =>
      resolveNextBranchStateAfterDelete(
        state.sucursales,
        deletedId,
        state.sucursalActiva,
      ),
    ),
  resetBranches: () => set({ sucursales: [], sucursalActiva: null }),
}));

export interface DemoUsageMetrics {
  aiCallsThisMonth: number;
  assetsCount: number;
  postsCount: number;
}

export interface TenantState {
  empresaActiva: Empresa | null;
  perfilActual: Perfil | null;
  empresasDisponibles: Empresa[];
  equipoEmpresa: Perfil[];
  demoBranchesPool: Sucursal[];
  demoMetricsByEmpresa: Record<string, DemoUsageMetrics>;
  permisos: TenantPermissions;
  isTenantResolving: boolean;
  setTenantResolving: (isResolving: boolean) => void;
  setTenantSession: (payload: {
    empresa: Empresa | null;
    perfil: Perfil | null;
    empresas?: Empresa[] | undefined;
    equipo?: Perfil[] | undefined;
  }) => void;
  setEmpresasDisponibles: (empresas: Empresa[]) => void;
  setEquipoEmpresa: (equipo: Perfil[]) => void;
  updateEmpresaLocal: (empresaId: string, patch: Partial<Empresa>) => void;
  initDemoTenantMode: () => void;
  switchDemoContext: (options: { empresaId: string | null; rol: TenantRole }) => void;
  addEmpresaDemo: (input: {
    nombre: string;
    nit?: string | undefined;
    slug?: string | undefined;
    plan?: TenantPlan | undefined;
    color_principal?: string | undefined;
    adminEmail?: string | undefined;
    adminNombre?: string | undefined;
  }) => Empresa;
  setEmpresaEstadoDemo: (empresaId: string, estado: TenantStatus) => void;
  resetTenantState: () => void;
}

const DEFAULT_PERMISSIONS = resolveTenantPermissions("admin", "activa", true);

const DEFAULT_DEMO_METRICS: Record<string, DemoUsageMetrics> = {
  "emp-cafe-don-juan": {
    aiCallsThisMonth: 42,
    assetsCount: defaultCafeAssets.length,
    postsCount: 5,
  },
  "emp-asadero-el-roble": {
    aiCallsThisMonth: 11,
    assetsCount: sampleRobleAssets.length,
    postsCount: 1,
  },
};

export const useTenantStore = create<TenantState>()((set, get) => ({
  empresaActiva: null,
  perfilActual: null,
  empresasDisponibles: [],
  equipoEmpresa: [],
  demoBranchesPool: [],
  demoMetricsByEmpresa: DEFAULT_DEMO_METRICS,
  permisos: DEFAULT_PERMISSIONS,
  isTenantResolving: false,

  setTenantResolving: (isTenantResolving) => set({ isTenantResolving }),

  setTenantSession: ({ empresa, perfil, empresas, equipo }) =>
    set((state) => ({
      empresaActiva: empresa,
      perfilActual: perfil,
      empresasDisponibles: empresas ?? state.empresasDisponibles,
      equipoEmpresa: equipo ?? state.equipoEmpresa,
      permisos: resolveTenantPermissions(
        perfil?.rol,
        empresa?.estado,
        perfil?.activo,
      ),
      isTenantResolving: false,
    })),

  setEmpresasDisponibles: (empresasDisponibles) => set({ empresasDisponibles }),

  setEquipoEmpresa: (equipoEmpresa) => set({ equipoEmpresa }),

  updateEmpresaLocal: (empresaId, patch) =>
    set((state) => {
      const applyPatch = (emp: Empresa): Empresa =>
        emp.id === empresaId
          ? {
              ...emp,
              ...patch,
              configuracion: patch.configuracion
                ? normalizeTenantConfig(
                    patch.configuracion,
                    patch.plan ?? emp.plan,
                  )
                : emp.configuracion,
            }
          : emp;

      const nextEmpresa =
        state.empresaActiva?.id === empresaId
          ? applyPatch(state.empresaActiva)
          : state.empresaActiva;
      const nextList = state.empresasDisponibles.map(applyPatch);

      return {
        empresaActiva: nextEmpresa,
        empresasDisponibles: nextList,
        permisos: resolveTenantPermissions(
          state.perfilActual?.rol,
          nextEmpresa?.estado,
          state.perfilActual?.activo,
        ),
      };
    }),

  initDemoTenantMode: () => {
    const state = get();
    if (state.empresaActiva || state.perfilActual) return;
    const defaultEmp = sampleEmpresas[0]!;
    const defaultPerfil = samplePerfilesDemo[0]!;
    const defaultTeam = samplePerfilesDemo.filter(
      (p) => p.empresa_id === defaultEmp.id,
    );
    set({
      empresaActiva: defaultEmp,
      perfilActual: defaultPerfil,
      empresasDisponibles: sampleEmpresas,
      equipoEmpresa: defaultTeam,
      demoBranchesPool: sampleAllBranchesDemo,
      demoMetricsByEmpresa: DEFAULT_DEMO_METRICS,
      permisos: resolveTenantPermissions(
        defaultPerfil.rol,
        defaultEmp.estado,
        defaultPerfil.activo,
      ),
      isTenantResolving: false,
    });
    useBranchStore.getState().setSucursales(sampleBranches);
    useBranchStore.getState().setSucursalActiva(sampleBranches[0] ?? null);
  },

  switchDemoContext: ({ empresaId, rol }) => {
    const state = get();
    const empresas =
      state.empresasDisponibles.length > 0
        ? state.empresasDisponibles
        : sampleEmpresas;
    const branchesPool =
      state.demoBranchesPool.length > 0
        ? state.demoBranchesPool
        : sampleAllBranchesDemo;

    if (rol === "superadmin" && !empresaId) {
      set({
        empresaActiva: null,
        perfilActual: DEMO_SUPERADMIN_PERFIL,
        empresasDisponibles: empresas,
        equipoEmpresa: [],
        demoBranchesPool: branchesPool,
        permisos: resolveTenantPermissions("superadmin", null, true),
        isTenantResolving: false,
      });
      useBranchStore.getState().resetBranches();
      return;
    }

    const targetEmpresa =
      empresas.find((e) => e.id === empresaId) ?? empresas[0] ?? null;

    const matchingPerfil =
      rol === "superadmin"
        ? DEMO_SUPERADMIN_PERFIL
        : samplePerfilesDemo.find(
            (p) => p.empresa_id === targetEmpresa?.id && p.rol === rol,
          ) ?? {
            id: `perfil-demo-${targetEmpresa?.id ?? "base"}-${rol}`,
            empresa_id: targetEmpresa?.id ?? null,
            nombre:
              rol === "admin"
                ? `Admin · ${targetEmpresa?.nombre ?? "Empresa"}`
                : `Operador · ${targetEmpresa?.nombre ?? "Empresa"}`,
            email:
              rol === "admin"
                ? `admin@${targetEmpresa?.slug ?? "empresa"}.co`
                : `equipo@${targetEmpresa?.slug ?? "empresa"}.co`,
            rol,
            activo: true,
          };

    const tenantBranches = targetEmpresa
      ? branchesPool.filter((b) => b.empresa_id === targetEmpresa.id)
      : [];

    set({
      empresaActiva: targetEmpresa,
      perfilActual: matchingPerfil,
      empresasDisponibles: empresas,
      equipoEmpresa: samplePerfilesDemo.filter(
        (p) => p.empresa_id === targetEmpresa?.id,
      ),
      demoBranchesPool: branchesPool,
      permisos: resolveTenantPermissions(
        matchingPerfil.rol,
        targetEmpresa?.estado,
        matchingPerfil.activo,
      ),
      isTenantResolving: false,
    });
    useBranchStore.getState().setSucursales(tenantBranches);
    useBranchStore.getState().setSucursalActiva(tenantBranches[0] ?? null);
  },

  addEmpresaDemo: (input) => {
    const newEmpresa = buildNewEmpresaRecord({
      nombre: input.nombre,
      nit: input.nit,
      slug: input.slug,
      plan: input.plan,
      estado: "en_prueba",
      color_principal: input.color_principal,
    });
    const newBranch: Sucursal = {
      id: `suc-${newEmpresa.slug}-1`,
      empresa_id: newEmpresa.id,
      perfil_id: `perfil-admin-${newEmpresa.id}`,
      nombre: `${newEmpresa.nombre} · Sede Principal`,
      tono: "Cercano",
      reglas_negativas: "Nunca mencionar a la competencia.",
    };
    set((state) => {
      const empresas =
        state.empresasDisponibles.length > 0
          ? state.empresasDisponibles
          : sampleEmpresas;
      const pool =
        state.demoBranchesPool.length > 0
          ? state.demoBranchesPool
          : sampleAllBranchesDemo;
      return {
        empresasDisponibles: [newEmpresa, ...empresas],
        demoBranchesPool: [...pool, newBranch],
        demoMetricsByEmpresa: {
          ...state.demoMetricsByEmpresa,
          [newEmpresa.id]: {
            aiCallsThisMonth: 0,
            assetsCount: 0,
            postsCount: 0,
          },
        },
      };
    });
    return newEmpresa;
  },

  setEmpresaEstadoDemo: (empresaId, estado) => {
    get().updateEmpresaLocal(empresaId, { estado });
  },

  resetTenantState: () =>
    set({
      empresaActiva: null,
      perfilActual: null,
      equipoEmpresa: [],
      permisos: DEFAULT_PERMISSIONS,
      isTenantResolving: false,
    }),
}));
