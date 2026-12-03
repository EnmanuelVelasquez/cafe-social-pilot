import { beforeEach, describe, expect, it } from "vitest";
import {
  resolveNextBranchStateAfterDelete,
  selectActiveBranchById,
  shouldShowBranchSelector,
  useBranchStore,
  useTenantStore,
} from "@/lib/store";
import type { Sucursal } from "@/types";

const sampleBranches: Sucursal[] = [
  {
    id: "suc-1",
    perfil_id: "perf-1",
    nombre: "Sede Centro",
    tono: "Cercano",
    reglas_negativas: "No mencionar competencia",
  },
  {
    id: "suc-2",
    perfil_id: "perf-1",
    nombre: "Sede Norte",
    tono: "Profesional",
    reglas_negativas: "No usar la palabra barato",
  },
];

describe("useBranchStore", () => {
  beforeEach(() => {
    useBranchStore.setState({
      sucursales: [],
      sucursalActiva: null,
    });
  });

  it("inicia con sucursales vacías y sucursalActiva en null", () => {
    const state = useBranchStore.getState();
    expect(state.sucursales).toEqual([]);
    expect(state.sucursalActiva).toBeNull();
  });

  it("actualiza la lista de sucursales con setSucursales", () => {
    useBranchStore.getState().setSucursales(sampleBranches);
    expect(useBranchStore.getState().sucursales).toEqual(sampleBranches);
  });

  it("actualiza la sucursal activa con setSucursalActiva y permite limpiarla a null", () => {
    const first = sampleBranches[0]!;
    useBranchStore.getState().setSucursalActiva(first);
    expect(useBranchStore.getState().sucursalActiva).toEqual(first);

    useBranchStore.getState().setSucursalActiva(null);
    expect(useBranchStore.getState().sucursalActiva).toBeNull();
  });

  it("elimina la sucursal activa con removeSucursal y selecciona automáticamente la siguiente disponible", () => {
    useBranchStore.getState().setSucursales(sampleBranches);
    useBranchStore.getState().setSucursalActiva(sampleBranches[0]!);

    useBranchStore.getState().removeSucursal("suc-1");

    const stateAfterFirstDelete = useBranchStore.getState();
    expect(stateAfterFirstDelete.sucursales).toEqual([sampleBranches[1]!]);
    expect(stateAfterFirstDelete.sucursalActiva).toEqual(sampleBranches[1]!);

    useBranchStore.getState().removeSucursal("suc-2");

    const stateAfterAllDeleted = useBranchStore.getState();
    expect(stateAfterAllDeleted.sucursales).toEqual([]);
    expect(stateAfterAllDeleted.sucursalActiva).toBeNull();
  });

  it("mantiene la sucursal activa actual si se elimina otra sucursal distinta", () => {
    const next = resolveNextBranchStateAfterDelete(
      sampleBranches,
      "suc-1",
      sampleBranches[1]!,
    );
    expect(next.sucursales).toEqual([sampleBranches[1]!]);
    expect(next.sucursalActiva).toEqual(sampleBranches[1]!);
  });

  it("selecciona una sucursal por id con selectActiveBranchById y retorna null si no existe", () => {
    expect(selectActiveBranchById(sampleBranches, "suc-2")).toEqual(sampleBranches[1]!);
    expect(selectActiveBranchById(sampleBranches, "no-existe")).toBeNull();
    expect(selectActiveBranchById(sampleBranches, "")).toBeNull();
  });

  it("determina cuándo mostrar el selector global de sucursales con shouldShowBranchSelector", () => {
    expect(
      shouldShowBranchSelector({ sucursalesCount: 0, rol: "admin", hasActiveEmpresa: true }),
    ).toBe(false);
    expect(
      shouldShowBranchSelector({ sucursalesCount: 1, rol: "admin", hasActiveEmpresa: true }),
    ).toBe(false);
    expect(
      shouldShowBranchSelector({ sucursalesCount: 3, rol: "admin", hasActiveEmpresa: true }),
    ).toBe(true);
    expect(
      shouldShowBranchSelector({ sucursalesCount: 2, rol: "usuario", hasActiveEmpresa: true }),
    ).toBe(true);
    expect(
      shouldShowBranchSelector({ sucursalesCount: 4, rol: "superadmin", hasActiveEmpresa: false }),
    ).toBe(false);
    expect(
      shouldShowBranchSelector({ sucursalesCount: 2, rol: "superadmin", hasActiveEmpresa: true }),
    ).toBe(true);
  });
});

describe("useTenantStore resolución de permisos", () => {
  beforeEach(() => {
    useTenantStore.getState().resetTenantState();
  });

  it("limpia isTenantResolving al resolver sesión, reiniciar estado o activar demo", () => {
    useTenantStore.getState().setTenantResolving(true);
    expect(useTenantStore.getState().isTenantResolving).toBe(true);

    useTenantStore.getState().setTenantSession({
      empresa: null,
      perfil: {
        id: "perf-sa",
        user_id: "uid-sa",
        empresa_id: null,
        nombre: "Superadmin",
        email: "sa@autosocial.ai",
        rol: "superadmin",
        activo: true,
      },
    });
    expect(useTenantStore.getState().isTenantResolving).toBe(false);
    expect(useTenantStore.getState().permisos.canAccessSuperadmin).toBe(true);

    useTenantStore.getState().setTenantResolving(true);
    useTenantStore.getState().resetTenantState();
    expect(useTenantStore.getState().isTenantResolving).toBe(false);
    expect(useTenantStore.getState().permisos.canAccessSuperadmin).toBe(false);
  });
});
