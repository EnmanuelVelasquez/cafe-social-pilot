export interface LandingPainPoint {
  id: string;
  title: string;
  description: string;
}

export interface LandingBenefit {
  id: "tiempo" | "plata" | "tranquilidad";
  label: string;
  title: string;
  description: string;
}

export interface LandingPlan {
  id: "emprendedor" | "negocio";
  name: string;
  priceMonthlyCop: number;
  priceLabel: string;
  periodLabel: string;
  badge?: string | undefined;
  summary: string;
  features: readonly string[];
  highlighted?: boolean | undefined;
}

export const DEFAULT_WHATSAPP_PHONE = "573000000000";
export const DEFAULT_WHATSAPP_MESSAGE =
  "Hola, quiero enviarte 3 fotos de mi negocio para recibir mi muestra gratuita de 3 publicaciones con AutoSocial AI.";

export const LANDING_PAIN_POINTS: readonly LandingPainPoint[] = [
  {
    id: "noches",
    title: "Son las 11 p. m. y no has publicado nada",
    description:
      "Llegas cansado después de atender clientes todo el día y te quedas frente al celular sin saber qué escribir ni qué foto subir para mañana.",
  },
  {
    id: "silencio",
    title: "Dejas pasar días en silencio y pierdes pedidos",
    description:
      "Cuando tu Instagram o Facebook pasan varios días sin actividad, tus clientes dudan si sigues atendiendo y terminan escribiéndole a la competencia.",
  },
  {
    id: "agencia",
    title: "Una agencia cuesta $1.200.000/mes y delegar falla",
    description:
      "Pagar una agencia se sale de presupuesto, pero dejarle las redes a alguien sin guía hace que publiquen mensajes fríos que no suenan a tu negocio.",
  },
];

export const LANDING_BENEFITS: readonly LandingBenefit[] = [
  {
    id: "tiempo",
    label: "Tiempo",
    title: "Tu semana lista en 10 minutos",
    description:
      "Organiza textos, fotos y fechas de toda la semana de una sola sentada y olvídate de trasnocharte buscando qué subir cada noche.",
  },
  {
    id: "plata",
    label: "Plata",
    title: "Visible todos los días por una fracción de una agencia",
    description:
      "Mantén tus vitrinas activas para atraer consultas y ventas diarias sin comprometer tu flujo de caja mensual.",
  },
  {
    id: "tranquilidad",
    label: "Tranquilidad",
    title: "Siempre con la voz y las reglas de tu negocio",
    description:
      "Tus publicaciones respetan tus palabras prohibidas y tu estilo. Solo copias el texto, descargas la foto y publicas sin enredos.",
  },
];

export const LANDING_PROOF_QUOTE = {
  quote: "Entre menos trabajo tengas que hacer, siento que mejor fluyen las cosas.",
  author: "Dueño de negocio gastronómico",
  context: "Entrevista real de validación · Piloto activo con Café Don Juan",
} as const;

export const LANDING_PLANS: readonly LandingPlan[] = [
  {
    id: "emprendedor",
    name: "Plan Emprendedor",
    priceMonthlyCop: 149_000,
    priceLabel: "$149.000 COP",
    periodLabel: "/ mes",
    badge: "Muestra con 3 fotos",
    summary: "Para un negocio o punto de venta que quiere constancia semanal a tarifa fija.",
    highlighted: true,
    features: [
      "1 sucursal con voz, tono y palabras prohibidas propias",
      "Muestra previa gratis de 3 publicaciones con 3 fotos reales",
      "Textos y calendario semanal listos (hasta 200 consultas IA/mes)",
      "Tarifa fija mensual · $0 de implementación inicial",
      "Sin contratos de permanencia (extra opcional +100 IA por $15.000)",
    ],
  },
  {
    id: "negocio",
    name: "Plan Negocio",
    priceMonthlyCop: 239_000,
    priceLabel: "$239.000 COP",
    periodLabel: "/ mes",
    summary: "Para negocios con varias sedes o líneas que necesitan orden y acompañamiento.",
    features: [
      "Hasta 3 sucursales independientes en la misma cuenta",
      "Paleta, estilo visual y pilares propios por cada sede",
      "Control de rotación de fotos (hasta 450 consultas IA/mes)",
      "Acompañamiento directo por WhatsApp para puesta en marcha",
      "Conexión directa Meta opcional · $0 de implementación",
    ],
  },
];

export interface LandingFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const LANDING_FAQS: readonly LandingFaqItem[] = [
  {
    id: "muestra-fotos",
    question: "¿Cómo funciona la muestra gratis antes de pagar?",
    answer:
      "Nos envías 3 fotos reales de tu negocio por WhatsApp y el mismo día recibes 3 publicaciones listas (texto + formato visual) con la voz de tu marca para probar el resultado antes de suscribirte.",
  },
  {
    id: "tarifa-fija",
    question: "¿El precio sube después del primer mes?",
    answer:
      "No. El Plan Emprendedor tiene una tarifa fija de $149.000 COP/mes para 1 sucursal ($4.967 COP al día) y $0 de implementación. El Plan Negocio ($239.000 COP/mes) aplica únicamente para empresas con 2 o 3 sedes.",
  },
  {
    id: "cupo-ia",
    question: "¿Qué pasa si un mes necesito más consultas de IA?",
    answer:
      "El Plan Emprendedor incluye 200 consultas mensuales de IA y el Plan Negocio incluye 450. Si en una temporada alta necesitas más, puedes activar un paquete opcional de +100 consultas por $15.000 COP.",
  },
  {
    id: "datos-permanencia",
    question: "¿Hay contratos de permanencia o pierdo mis fotos?",
    answer:
      "No hay cláusulas de permanencia: cancelas cuando quieras. Tus fotos, textos e historial pertenecen exclusivamente a tu empresa bajo Ley 1581 de 2012 y puedes exportarlos cuando lo necesites.",
  },
];

export interface PrivacyPolicyClause {
  title: string;
  description: string;
}

export const LANDING_PRIVACY_POLICY: readonly PrivacyPolicyClause[] = [
  {
    title: "Finalidad",
    description:
      "Tu número de WhatsApp, correo electrónico, fotos y parámetros de marca se utilizan exclusivamente para preparar tu muestra, autenticar tu empresa y gestionar tus publicaciones.",
  },
  {
    title: "Seguridad y aislamiento multiempresa",
    description:
      "Operamos bajo cifrado HTTPS, autenticación segura y políticas Row Level Security (RLS) en base de datos para que cada empresa acceda únicamente a su propia información. No vendemos ni cedemos datos a terceros.",
  },
  {
    title: "Derechos del titular (Ley 1581 de 2012)",
    description:
      "Como titular puedes consultar, actualizar, rectificar, exportar o solicitar la eliminación de tu información y banco visual en cualquier momento.",
  },
];

/**
 * Normaliza un número de WhatsApp dejado en variable de entorno o usa el número por defecto.
 * Si recibe un celular colombiano de 10 dígitos (ej. `3001234567`), antepone `57`.
 */
export function resolveWhatsAppPhone(rawPhone?: string | null | undefined): string {
  const fromEnv =
    rawPhone ??
    (typeof import.meta !== "undefined"
      ? (import.meta.env?.["VITE_WHATSAPP_NUMBER"] as string | undefined)
      : undefined);

  const digits = (fromEnv ?? "").replace(/\D+/g, "");
  if (!digits) {
    return DEFAULT_WHATSAPP_PHONE;
  }
  if (digits.length === 10 && digits.startsWith("3")) {
    return `57${digits}`;
  }
  if (digits.length < 8) {
    return DEFAULT_WHATSAPP_PHONE;
  }
  return digits;
}

/**
 * Construye el enlace oficial `https://wa.me/...` con mensaje prellenado listo para abrir WhatsApp.
 */
export function buildWhatsAppLeadUrl(options?: {
  phone?: string | null | undefined;
  planName?: string | undefined;
  message?: string | undefined;
}): string {
  const phone = resolveWhatsAppPhone(options?.phone);
  const customMessage = options?.message?.trim();
  const baseMessage = customMessage
    ? customMessage
    : options?.planName?.trim()
      ? `Hola, me interesa el ${options.planName.trim()} de AutoSocial AI para mi negocio. ¿Cómo empezamos?`
      : DEFAULT_WHATSAPP_MESSAGE;

  return `https://wa.me/${phone}?text=${encodeURIComponent(baseMessage)}`;
}
