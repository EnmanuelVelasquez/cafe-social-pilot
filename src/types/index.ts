export type TenantPlan = "emprendedor" | "negocio";

export type TenantStatus = "en_prueba" | "activa" | "suspendida";

export type TenantRole = "superadmin" | "admin" | "usuario";

export interface TenantPillarsConfig {
  Educativo: number;
  Venta: number;
  "Estilo de vida": number;
}

/**
 * Parámetros configurables por empresa guardados en `empresas.configuracion` (JSONB).
 */
export interface TenantConfig {
  umbral_stock_bajo?: number | undefined;
  modo_autonomo_defecto?: boolean | undefined;
  tono_defecto?: string | undefined;
  intervalo_horas_post?: number | undefined;
  pilares_defecto?: Partial<TenantPillarsConfig> | undefined;
  cantidad_piezas_defecto?: number | undefined;
  ratio_imagen_defecto?: "4:5" | "1:1" | "9:16" | undefined;
  max_sucursales?: number | undefined;
  modulo_meta_activo?: boolean | undefined;
  cuota_mensual_ia?: number | undefined;
}

export interface Empresa {
  id: string;
  nombre: string;
  nit?: string | null | undefined;
  slug: string;
  logo_url?: string | null | undefined;
  color_principal: string;
  plan: TenantPlan;
  estado: TenantStatus;
  configuracion?: TenantConfig | null | undefined;
  created_at?: string | undefined;
}

export interface Perfil {
  id: string;
  user_id?: string | null | undefined;
  empresa_id?: string | null | undefined;
  nombre: string;
  email?: string | null | undefined;
  rol?: TenantRole | undefined;
  activo?: boolean | undefined;
  created_at?: string | undefined;
}

/**
 * Identidad visual declarada por la marca. Todos los campos son opcionales:
 * una sucursal puede no tener Brand Kit y la app debe seguir funcionando.
 */
export interface BrandKit {
  primary_color?: string | undefined;
  secondary_color?: string | undefined;
  accent_color?: string | undefined;
  visual_style?: string | undefined;
  /** Reserva una zona limpia en la composición para superponer el logo. */
  reserve_logo_space?: boolean | undefined;
}

export interface Sucursal {
  id: string;
  empresa_id?: string | null | undefined;
  perfil_id?: string | undefined;
  nombre: string;
  tono: string;
  reglas_negativas: string;
  /** Columna opcional `sucursales.brand_kit` (JSONB). Puede venir null o ausente. */
  brand_kit?: BrandKit | null | undefined;
  created_at?: string | undefined;
}

export interface Activo {
  id: string;
  empresa_id?: string | null | undefined;
  sucursal_id: string;
  url_imagen: string;
  tags: string;
  contador_uso?: number | undefined;
  created_at?: string | undefined;
}

export type PublishStatus =
  | "pendiente"
  | "programado"
  | "publicando"
  | "publicado"
  | "error";

export interface Publicacion {
  id: string;
  empresa_id?: string | null | undefined;
  sucursal_id: string;
  texto_copy: string;
  fecha_publicacion: string;
  red_social: string;
  estado: string;
  activo_id: string;
  ultimo_error?: string | null | undefined;
  intentos?: number | undefined;
  publicado_en?: string | null | undefined;
  id_externo?: string | null | undefined;
  created_at?: string | undefined;
}

export interface IntegracionSocial {
  id: string;
  empresa_id?: string | null | undefined;
  sucursal_id: string;
  plataforma: string;
  token_cifrado: string | null;
  page_id?: string | null | undefined;
  ig_user_id?: string | null | undefined;
  token_expira_en?: string | null | undefined;
  created_at?: string | undefined;
}
