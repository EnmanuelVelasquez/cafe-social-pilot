import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouterState } from "@tanstack/react-router";
import type { Session, User } from "@supabase/supabase-js";
import { Ban, Loader2, LogOut, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { AuthScreen } from "@/components/AuthScreen";
import { LandingPage } from "@/components/LandingPage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  resolveTenantSessionForUser,
  shouldResetBranchStoreOnAuthChange,
} from "@/lib/auth";
import { buildWhatsAppLeadUrl } from "@/lib/landing";
import { useBranchStore, useTenantStore } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { applyWhiteLabelThemeToDocument } from "@/lib/tenant";

export interface AuthSessionContextValue {
  session: Session | null;
  user: User | null;
  isDemoMode: boolean;
  signOut: () => Promise<void>;
}

const AuthSessionContext = createContext<AuthSessionContextValue>({
  session: null,
  user: null,
  isDemoMode: true,
  signOut: async () => {},
});

/**
 * Devuelve el estado de sesión activa de Supabase Auth y la acción para cerrar sesión.
 */
export function useAuthSession(): AuthSessionContextValue {
  return useContext(AuthSessionContext);
}

/**
 * Protege todas las rutas de la aplicación cuando Supabase está configurado:
 * sin sesión activa muestra `AuthScreen`, resuelve el contexto multiempresa (`empresa`,
 * `rol`, estado `suspendida`), aplica línea blanca y limpia stores al cambiar de usuario.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublicLandingRoute = pathname === "/landing";
  const isPublicTenantEntryRoute = pathname.startsWith("/e/");
  const [session, setSession] = useState<Session | null>(null);
  const [isChecking, setIsChecking] = useState<boolean>(Boolean(supabase));
  const previousUserIdRef = useRef<string | null>(null);
  const bootstrappedUserIdRef = useRef<string | null>(null);

  const empresaActiva = useTenantStore((s) => s.empresaActiva);
  const perfilActual = useTenantStore((s) => s.perfilActual);
  const permisos = useTenantStore((s) => s.permisos);
  const isTenantResolving = useTenantStore((s) => s.isTenantResolving);

  useEffect(() => {
    if (!supabase) {
      useTenantStore.getState().initDemoTenantMode();
      setIsChecking(false);
      return;
    }

    let mounted = true;
    const client = supabase;

    const applySession = (nextSession: Session | null) => {
      if (!mounted) return;
      const nextUserId = nextSession?.user?.id ?? null;

      if (shouldResetBranchStoreOnAuthChange(previousUserIdRef.current, nextUserId)) {
        useBranchStore.getState().resetBranches();
        useTenantStore.getState().resetTenantState();
        applyWhiteLabelThemeToDocument(null);
        bootstrappedUserIdRef.current = null;
      }
      if (nextSession?.user && bootstrappedUserIdRef.current !== nextSession.user.id) {
        bootstrappedUserIdRef.current = nextSession.user.id;
        useTenantStore.getState().setTenantResolving(true);
        void resolveTenantSessionForUser(client, nextSession.user)
          .then((resolved) => {
            if (!mounted || bootstrappedUserIdRef.current !== nextSession.user.id) return;
            useTenantStore.getState().setTenantSession({
              empresa: resolved.empresa,
              perfil: resolved.perfil,
            });
            if (resolved.perfil?.rol === "superadmin" && !resolved.empresa) {
              useBranchStore.getState().resetBranches();
            }
            applyWhiteLabelThemeToDocument(resolved.empresa?.color_principal);
          })
          .catch((err) => {
            console.error("[AutoSocial] Error resolviendo sesión multiempresa:", err);
            if (mounted) {
              useTenantStore.getState().setTenantResolving(false);
            }
          });
      }

      previousUserIdRef.current = nextUserId;
      setSession(nextSession);
      setIsChecking(false);
    };

    client.auth
      .getSession()
      .then(({ data }) => {
        applySession(data.session ?? null);
      })
      .catch(() => {
        if (mounted) {
          setSession(null);
          setIsChecking(false);
        }
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    applyWhiteLabelThemeToDocument(empresaActiva?.color_principal);
  }, [empresaActiva?.color_principal]);

  const signOut = useCallback(async () => {
    if (!supabase) {
      useTenantStore.getState().initDemoTenantMode();
      return;
    }
    const { error } = await supabase.auth.signOut();
    useBranchStore.getState().resetBranches();
    useTenantStore.getState().resetTenantState();
    applyWhiteLabelThemeToDocument(null);
    bootstrappedUserIdRef.current = null;
    if (error) {
      toast.error("No se pudo cerrar sesión correctamente");
      return;
    }
    toast.success("Sesión cerrada");
  }, []);

  if (!supabase) {
    return (
      <AuthSessionContext.Provider
        value={{ session: null, user: null, isDemoMode: true, signOut }}
      >
        {!permisos.canAccessApp && !isPublicLandingRoute && !isPublicTenantEntryRoute ? (
          <SuspendedTenantNotice
            empresaNombre={empresaActiva?.nombre}
            isInactiveUser={!permisos.isUserActive}
            isDemoMode
            onRestoreDemo={() => {
              if (empresaActiva) {
                useTenantStore.getState().setEmpresaEstadoDemo(empresaActiva.id, "activa");
              } else {
                useTenantStore.getState().switchDemoContext({ empresaId: null, rol: "superadmin" });
              }
            }}
            onOpenSuperadminDemo={() =>
              useTenantStore.getState().switchDemoContext({ empresaId: null, rol: "superadmin" })
            }
            onSignOut={signOut}
          />
        ) : (
          children
        )}
      </AuthSessionContext.Provider>
    );
  }

  if (isPublicLandingRoute || isPublicTenantEntryRoute) {
    return (
      <AuthSessionContext.Provider
        value={{
          session,
          user: session?.user ?? null,
          isDemoMode: !supabase,
          signOut,
        }}
      >
        {children}
      </AuthSessionContext.Provider>
    );
  }

  if (isChecking || isTenantResolving) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span>
            {isTenantResolving
              ? "Cargando espacio y permisos…"
              : "Verificando sesión segura…"}
          </span>
        </div>
      </div>
    );
  }

  if (!session) {
    if (pathname === "/") {
      return (
        <AuthSessionContext.Provider
          value={{
            session: null,
            user: null,
            isDemoMode: false,
            signOut,
          }}
        >
          <LandingPage isAuthenticated={false} />
        </AuthSessionContext.Provider>
      );
    }
    return <AuthScreen />;
  }

  if (perfilActual && !permisos.canAccessApp) {
    return (
      <AuthSessionContext.Provider
        value={{
          session,
          user: session.user,
          isDemoMode: false,
          signOut,
        }}
      >
        <SuspendedTenantNotice
          empresaNombre={empresaActiva?.nombre}
          isInactiveUser={!permisos.isUserActive}
          isDemoMode={false}
          onSignOut={signOut}
        />
      </AuthSessionContext.Provider>
    );
  }

  return (
    <AuthSessionContext.Provider
      value={{
        session,
        user: session.user,
        isDemoMode: false,
        signOut,
      }}
    >
      {children}
    </AuthSessionContext.Provider>
  );
}

function SuspendedTenantNotice({
  empresaNombre,
  isInactiveUser,
  isDemoMode,
  onRestoreDemo,
  onOpenSuperadminDemo,
  onSignOut,
}: {
  empresaNombre?: string | null | undefined;
  isInactiveUser: boolean;
  isDemoMode: boolean;
  onRestoreDemo?: () => void;
  onOpenSuperadminDemo?: () => void;
  onSignOut: () => Promise<void>;
}) {
  const supportHref = buildWhatsAppLeadUrl({
    message: `Hola, necesito ayuda para reactivar el acceso de ${empresaNombre ?? "mi empresa"} en AutoSocial AI.`,
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md border-destructive/40 shadow-card">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 grid h-12 w-12 place-items-center rounded-full bg-destructive/10 text-destructive">
            <Ban className="h-6 w-6" />
          </div>
          <CardTitle className="font-display text-xl">
            {isInactiveUser ? "Usuario desactivado" : "Empresa suspendida"}
          </CardTitle>
          <CardDescription>
            {isInactiveUser
              ? "Tu usuario fue desactivado por el administrador de tu espacio."
              : `El espacio de "${empresaNombre ?? "tu empresa"}" se encuentra temporalmente suspendido por facturación o cierre administrativo.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
            Tu marca, galería de fotos e historial de publicaciones permanecen guardados de forma
            segura. Al reactivar la suscripción recuperarás el acceso completo.
          </p>
          <div className="flex flex-col gap-2">
            <Button variant="cta" asChild>
              <a href={supportHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4" /> Contactar soporte por WhatsApp
              </a>
            </Button>
            {isDemoMode && onOpenSuperadminDemo && (
              <Button type="button" variant="outline" onClick={onOpenSuperadminDemo}>
                Volver al panel Superadmin (Demo)
              </Button>
            )}
            {isDemoMode && onRestoreDemo && (
              <Button type="button" variant="ghost" size="sm" onClick={onRestoreDemo}>
                Reactivar esta empresa (Demo)
              </Button>
            )}
            {!isDemoMode && (
              <Button type="button" variant="outline" onClick={() => void onSignOut()}>
                <LogOut className="h-4 w-4" /> Cerrar sesión
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
