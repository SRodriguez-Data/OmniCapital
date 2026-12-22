// Guarda en Finanzas los movimientos de un estado de cuenta (src/lib/finanzas/estados.ts) sin duplicar lo que ya tienes:
// se compara contra lo guardado en el mismo período, contando repetidos (dos cafés iguales el mismo día son dos).
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clasificar, normalizar, patron, type Entrada, type Regla } from "./motor";
import { validar } from "./cartola";
import type { EstadoBancario, MovimientoBanco } from "./estados";

/** Huella de un movimiento: la misma que usa la importación de la app (api/transactions/ingest) */
export function huella(e: Entrada, repeticion = 0) {
  const base: unknown[] = [e.date, e.type, e.amount, e.raw_description.toUpperCase().replace(/\s+/g, " ")];
  return createHash("sha256").update(JSON.stringify(repeticion ? [...base, repeticion] : base)).digest("hex");
}

type Guardado = Pick<Entrada, "date" | "type" | "amount" | "raw_description">;
// El comercio por sus letras: lo importado antes pudo perder números ("ARS 21100,0" → "ARS 0") o la "C " de cuota
const letras = (s: string) => normalizar(s).replace(/[^A-Z]/g, "");
const comercio = (s: string) => letras(patron(s.replace(/^\s*C\s+/i, "")));

/**
 * Los movimientos del estado que todavía no están guardados. Uno ya guardado (misma fecha, tipo y monto, y el mismo
 * comercio) se descuenta una sola vez, así dos compras iguales el mismo día cuentan como dos. Una cuota es una por
 * compra y por mes de pago: se reconoce aunque esté guardada con otro día de ese mes.
 */
export function porGuardar(movimientos: MovimientoBanco[], guardados: Guardado[]): MovimientoBanco[] {
  const usados = new Set<number>();
  const toma = (ok: (g: Guardado) => boolean) => {
    const i = guardados.findIndex((g, j) => !usados.has(j) && ok(g));
    if (i >= 0) usados.add(i);
    return i >= 0;
  };
  // Primero los exactos, para que una cuota no se lleve una fila que calza exacto con otro movimiento
  const exactos = movimientos.map(m => toma(g =>
    g.date === m.date && g.type === m.type && g.amount === m.amount && letras(g.raw_description) === letras(m.raw_description)));
  return movimientos.filter((m, i) => !exactos[i] && !(m.cuota && toma(g =>
    g.type === m.type && g.amount === m.amount && g.date.slice(0, 7) === m.date.slice(0, 7) && comercio(g.raw_description) === comercio(m.raw_description))));
}

const finDeMes = (fecha: string) => {
  const [a, m] = fecha.split("-").map(Number);
  return `${fecha.slice(0, 7)}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** La cuenta de Finanzas a la que va cada documento: la tarjeta CMR o la cuenta Banco Falabella */
export async function cuentaDelEstado(db: SupabaseClient, usuario: string, banco: EstadoBancario["banco"]) {
  const { data } = await db.from("accounts").select("id,name,type").eq("user_id", usuario).throwOnError();
  const candidatas = (data ?? []).filter(a => banco === "CMR"
    ? a.type === "Crédito" && /\bCMR\b/.test(normalizar(a.name))
    : a.type !== "Crédito" && /\bFALABELLA\b/.test(normalizar(a.name)));
  return candidatas.length === 1 ? (candidatas[0] as { id: string; name: string }) : null;
}

export type ResultadoImportacion = { nuevos: MovimientoBanco[]; yaEstaban: number; guardados: number };

/** Guarda (o con simular, solo calcula) los movimientos nuevos de un estado de cuenta en la cuenta indicada */
export async function importarEstado(db: SupabaseClient, usuario: string, cuenta: string, estado: EstadoBancario, { simular = false } = {}): Promise<ResultadoImportacion> {
  const movimientos = estado.movimientos.map(m => ({ ...m, ...validar(m) }));
  if (!movimientos.length) return { nuevos: [], yaEstaban: 0, guardados: 0 };
  // Lo guardado en todo el rango del documento, incluido el mes completo en que se paga cada cuota
  const fechas = movimientos.flatMap(m => m.cuota ? [m.date.slice(0, 7) + "-01", finDeMes(m.date)] : [m.date])
    .concat(estado.desde, estado.hasta).sort();
  const { data: guardados } = await db.from("transactions")
    .select("date,type,amount,raw_description,dedup_hash")
    .eq("user_id", usuario).eq("account_id", cuenta)
    .gte("date", fechas[0]).lte("date", fechas.at(-1)!)
    .throwOnError();
  const nuevos = porGuardar(movimientos, guardados ?? []);
  const yaEstaban = movimientos.length - nuevos.length;
  if (simular || !nuevos.length) return { nuevos, yaEstaban, guardados: 0 };

  const [categorias, reglas, ejemplos] = await Promise.all([
    db.from("categories").select("id,code").eq("user_id", usuario).throwOnError(),
    db.from("merchant_rules").select("*").eq("user_id", usuario).order("hit_count", { ascending: false }).throwOnError(),
    db.from("transactions").select("category_id,raw_description,type").eq("user_id", usuario)
      .eq("classification_status", "confirmed").eq("learn", true).order("date", { ascending: false }).limit(300).throwOnError(),
  ]);
  const interna = (categorias.data ?? []).find(c => c.code === "internal")?.id;
  // Dos movimientos idénticos de verdad necesitan huellas distintas para que la base no descarte el segundo
  const huellas = new Set((guardados ?? []).map(g => g.dedup_hash as string));
  const filas = nuevos.map(m => {
    const e: Entrada = { date: m.date, type: m.type, amount: m.amount, raw_description: m.raw_description };
    let repeticion = 0, h = huella(e);
    while (huellas.has(h)) h = huella(e, ++repeticion);
    huellas.add(h);
    const clase = m.interno && interna
      ? { merchant_name: e.raw_description, category_id: interna, classification_status: "auto_rule", confidence_score: 1, matched_rule: null }
      : clasificar(e, categorias.data ?? [], (reglas.data ?? []) as Regla[], ejemplos.data ?? [], cuenta);
    return { ...e, user_id: usuario, account_id: cuenta, ...clase, dedup_hash: h };
  });
  const { data } = await db.from("transactions")
    .upsert(filas, { onConflict: "user_id,account_id,dedup_hash", ignoreDuplicates: true })
    .select("id").throwOnError();
  return { nuevos, yaEstaban, guardados: data?.length ?? 0 };
}
