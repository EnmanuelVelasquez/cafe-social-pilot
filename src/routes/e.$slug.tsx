import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, Ban, Building2, Loader2, LogIn, Sparkles } from "lucide-react";
import { useAuthSession } from "@/components/AuthGate";
import { AuthScreen } from "@/components/AuthScreen";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { fetchEmpresaBrandingBySlug } from "@/lib/auth";
import { sampleEmpresas } from "@/lib/data";
import { useTenantStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import {
  PLAN_DEFAULT_LIMITS,
  applyWhiteLabelThemeToDocument,
  normalizeTenantSlug,
} from "@/lib/tenant";
import type { Empresa } from "@/types";

export const Route = createFileRoute("/e/$slug")({
  head: () => ({
    meta: [
      { title: "Portal de Empresa — AutoSocial AI" },
      {
        name: "description",
        content: "Acceso personalizado con línea blanca por empresa.",
      },
    ],
  }),
  component: TenantSlugPortal,
});

type TenantBranding = Pick<
  Empresa,
  "id" | "nombre" | "slug" | "logo_url" | "color_principal" | "plan" | "estado"
>;

function TenantSlugPortal() {
  const { slug } = Route.useParams();
  const normalizedSlug = normalizeTenantSlug(slug);
  const navigate = useNavigate();
  const { user, isDemoMode } = useAuthSession();
  const { empresaActiva, empresasDisponibles, switchDemoContext, initDemoTenantMode } =
    useTenantStore();

  const [branding, setBranding] = useState<TenantBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      if (!supabase) {
        initDemoTenantMode();
        const pool =
          useTenantStore.getState().empresasDisponibles.length > 0
            ? useTenantStore.getState().empresasDisponibles
            : sampleEmpresas;
        const found = pool.find((e) => e.slug === normalizedSlug) ?? null;
        if (mounted) {
          setBranding(found);
          applyWhiteLabelThemeToDocument(found?.color_principal ?? null);
          setLoading(false);
        }
        return;
      }

      const found = await fetchEmpresaBrandingBySlug(supabase, normalizedSlug);
      if (mounted) {
        setBranding(found);
        applyWhiteLabelThemeToDocument(found?.color_principal ?? null);
        setLoading(false);
      }
    };

    void load();
    return () => {
      mounted = false;
    };
  }, [normalizedSlug, empresasDisponibles, initDemoTenantMode]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>Cargando espacio de empresa…</span>
        </div>
      </div>
    );
  }

  if (!branding) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md shadow-card">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-xl bg-muted text-muted-foreground">
              <Building2 className="h-6 w-6" />
            </div>
            <CardTitle className="font-display text-xl">Empresa no encontrada</CardTitle>
            <CardDescription>
              No existe ningún espacio activo bajo la ruta <code>/e/{normalizedSlug}</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Button variant="cta" asChild>
              <Link to="/landing">Ir a AutoSocial AI</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/">Volver al inicio</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (branding.estado === "suspendida") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="w-full max-w-md border-destructive/40 shadow-card">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
              <Ban className="h-6 w-6" />
            </div>
            <CardTitle className="font-display text-xl">{branding.nombre}</CardTitle>
            <CardDescription>
              Este espacio empresarial se encuentra suspendido temporalmente y no admite ingresos.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center">
            <Button variant="outline" asChild>
              <Link to="/landing">Ir al inicio</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (showLogin && !user && !isDemoMode) {
    return <AuthScreen />;
  }

  const planMeta = PLAN_DEFAULT_LIMITS[branding.plan];
  const initials = branding.nombre.slice(0, 2).toUpperCase();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-lg border-2 border-primary/20 shadow-card">
        <CardHeader className="space-y-4 text-center">
          <div className="mx-auto flex items-center justify-center">
            {branding.logo_url ? (
              <img
                src={branding.logo_url}
                alt={branding.nombre}
                className="h-16 w-16 rounded-2xl border object-cover shadow-glow"
              />
            ) : (
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-brand font-display text-xl font-bold text-primary-foreground shadow-glow">
                {initials}
              </div>
            )}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-center gap-2">
              <Badge variant="secondary">{planMeta.name}</Badge>
              <Badge variant={branding.estado === "activa" ? "published" : "pending"}>
                {branding.estado === "activa" ? "Espacio activo" : "Prueba de 7 días"}
              </Badge>
            </div>
            <CardTitle className="font-display text-2xl">{branding.nombre}</CardTitle>
            <CardDescription className="mt-1">
              Portal privado de marca y contenido · <code>/e/{branding.slug}</code>
            </CardDescription>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-xl border bg-primary-soft/50 p-4 text-sm text-foreground">
            <p className="flex items-center gap-2 font-medium text-primary">
              <Sparkles className="h-4 w-4" /> Identidad de línea blanca aplicada
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Colores corporativos, sucursales y banco de fotos aislados exclusivamente para{" "}
              <strong>{branding.nombre}</strong>.
            </p>
          </div>

          {isDemoMode ? (
            <Button
              variant="cta"
              size="lg"
              className="w-full"
              onClick={() => {
                switchDemoContext({ empresaId: branding.id, rol: "admin" });
                void navigate({ to: "/" });
              }}
            >
              Entrar al espacio de {branding.nombre}
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : user && empresaActiva?.id === branding.id ? (
            <Button variant="cta" size="lg" className="w-full" asChild>
              <Link to="/">
                Abrir Dashboard de {branding.nombre}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : (
            <Button
              variant="cta"
              size="lg"
              className="w-full"
              onClick={() => setShowLogin(true)}
            >
              <LogIn className="h-4 w-4" /> Iniciar sesión en {branding.nombre}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
