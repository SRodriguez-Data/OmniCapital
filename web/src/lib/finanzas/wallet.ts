// Compras pagadas con Apple Pay: la automatización "Transacción" (o "Wallet") de Atajos en el iPhone manda el comercio y
// el importe tal como los muestra Wallet ("$12.500", "CLP 12.500") a /api/transactions/ingest, con la clave de la cuenta
// de esa tarjeta. Queda como gasto de hoy (hora de Santiago). Cuando llega el estado de cuenta del mes, la misma compra
// se reconoce por monto y fecha aunque el banco escriba distinto el comercio (src/lib/finanzas/guardar.ts).
import { hoy, validar } from "./cartola";
import type { Entrada } from "./motor";

/** Error con un mensaje para mostrar tal cual en el iPhone */
export class AvisoWallet extends Error {}

/** El importe de Wallet en pesos enteros: "$12.500", "CLP 12.500", "12.500 $", "$12,500.00", "$12.500,00" o 12500 */
export function pesosWallet(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(Math.abs(v));
  if (typeof v !== "string" || !/\d/.test(v)) throw new AvisoWallet("Falta el importe de la compra.");
  const s = v.replace(/\s|\u00a0/g, "");
  // Solo pesos: otra moneda (US$, USD, €…) se cobra en pesos después y entra con el estado de cuenta
  if (!/^(?:CLP)?\$?-?[\d.,]+(?:CLP|\$)?$/i.test(s) || /US\$/i.test(s))
    throw new AvisoWallet("Compra en otra moneda: entrará con el estado de cuenta del mes.");
  const numero = s.replace(/[^\d.,]/g, "");
  // Uno o dos dígitos al final después de un separador son centavos; grupos de tres son miles
  const entero = numero.match(/^(.*\d)[.,]\d{1,2}$/)?.[1] ?? numero;
  const n = Number(entero.replace(/[.,]/g, ""));
  if (!Number.isSafeInteger(n) || n <= 0) throw new AvisoWallet("El importe de la compra no es válido.");
  return n;
}

/** El movimiento de una compra con Apple Pay: { comercio, monto } desde Atajos */
export function compraWallet(body: { comercio?: unknown; monto?: unknown }): Entrada {
  const comercio = typeof body.comercio === "string" ? body.comercio.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  return validar({
    date: hoy(),
    type: "expense",
    amount: pesosWallet(body.monto),
    raw_description: comercio || "Compra con Apple Pay",
  });
}
