/**
 * Única definición de los métodos de pago, en el orden en que se muestran.
 * Las claves son los valores del enum `payment_method` de la base.
 * `match` reconoce el método en un archivo importado (texto ya normalizado: minúsculas y sin acentos); gana el primero que coincide.
 */
const DEFINITIONS = {
  cash: { label: "Efectivo", match: /^(?!.*(dolar|divisa|euro|usd)).*efectivo/ },
  card: { label: "Punto de venta", match: /^(?!.*movil).*(punto|tarjeta|debito|pos)/ },
  mobile: { label: "Pago móvil", match: /movil/ },
  transfer: { label: "Transferencia", match: /transfer/ },
  foreign: { label: "Moneda extranjera", match: /divisa|dolar|usd|euro|extranjera|zelle/ },
};

export type Method = keyof typeof DEFINITIONS;
export const METHODS = Object.keys(DEFINITIONS) as Method[];
export const METHOD_LABEL = Object.fromEntries(METHODS.map((m) => [m, DEFINITIONS[m].label])) as Record<Method, string>;

/** Métodos para pagar un documento emitido en `currency`: uno en bolívares no se paga en moneda extranjera. */
export const methodsFor = (currency: string) => (currency === "VES" ? METHODS.filter((m) => m !== "foreign") : METHODS);

export const matchMethod = (normalized: string) => METHODS.find((m) => DEFINITIONS[m].match.test(normalized));
