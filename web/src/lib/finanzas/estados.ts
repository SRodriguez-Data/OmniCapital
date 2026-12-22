// Estados de cuenta que los bancos mandan por correo cada mes en PDF: el de la tarjeta CMR y la cartola de la cuenta de
// Banco Falabella. Se leen por la posición de cada texto en la página y se convierten en movimientos de Finanzas con las
// mismas glosas que ya usa el historial (así se reconocen los que ya estaban). La cartola se valida saldo a saldo.
// No se guardan nombres de terceros: una transferencia queda como "Transferencia recibida" o "Transferencia enviada".
import { normalizar, type Entrada } from "./motor";

export type Texto = { x: number; y: number; s: string };
export type Pagina = Texto[];
export type MovimientoBanco = Entrada & {
  /** Entre tus propias cuentas (pago de la tarjeta, traspaso a tu nombre): no cuenta como gasto ni ingreso */
  interno?: boolean;
  /** Cuota de una compra en cuotas: se fecha al vencimiento del estado que la cobra (una por compra y por mes de pago) */
  cuota?: { n: number; de: number };
};
export type EstadoBancario = {
  banco: "CMR" | "Banco Falabella";
  /** Período que cubre el documento (YYYY-MM-DD) */
  desde: string;
  hasta: string;
  movimientos: MovimientoBanco[];
  /** Filas con fecha que no se pudieron leer: no se guardan y se avisan */
  sinLeer: number;
};

const FECHA = /^(\d{2})\/(\d{2})\/(20\d{2})$/;
const iso = (s: string) => s.replace(/^(\d{2})\/(\d{2})\/(20\d{2})$/, "$3-$2-$1");
const MONTO = /^-?\d{1,3}(?:\.\d{3})*$/;
const DINERO = /^-?\$\s?-?\d{1,3}(?:\.\d{3})*$/;
const pesos = (s: string) => Number(s.replace(/[$.\s]/g, ""));
const limpio = (s: string) => s.trim();
// Sin números de 7 o más dígitos (referencias, tarjetas, teléfonos), como ya está guardado el historial
const glosa = (s: string) => s.toUpperCase().replace(/\d{7,}/g, " ").replace(/\s+/g, " ").trim();
const texto = (l: Texto[]) => l.map(t => limpio(t.s)).join(" ");

/** Agrupa los textos de una página en líneas (de arriba hacia abajo, y cada una de izquierda a derecha) */
export function lineas(p: Pagina): Texto[][] {
  const orden = p.filter(t => limpio(t.s)).sort((a, b) => b.y - a.y || a.x - b.x);
  const out: Texto[][] = [];
  for (const t of orden) {
    const ultima = out.at(-1);
    if (ultima && Math.abs(ultima[0].y - t.y) <= 2) ultima.push(t);
    else out.push([t]);
  }
  return out.map(l => l.sort((a, b) => a.x - b.x));
}

/** Los textos de cada página de un PDF abierto con pdf.js */
export async function paginasDePdf(doc: {
  numPages: number;
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>;
}): Promise<Pagina[]> {
  const paginas: Pagina[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    paginas.push(items.flatMap(i => {
      const t = i as { str?: string; transform?: number[] };
      return t.str?.trim() && t.transform ? [{ x: t.transform[4], y: t.transform[5], s: t.str }] : [];
    }));
  }
  return paginas;
}

/** Una contraparte truncada por el banco ("JUAN PER" por "JUAN PEREZ SOTO") es el titular si cada palabra empieza una de las suyas */
export function esTitular(contraparte: string, titular: string) {
  const suyas = normalizar(titular).split(" ").filter(Boolean);
  const otras = normalizar(contraparte).split(" ").filter(w => w.length >= 2);
  return otras.length >= 2 && suyas.length >= 2 && otras.every(w => suyas.some(s => s.startsWith(w)));
}

// --- Tarjeta CMR -------------------------------------------------------------------------------------------------------

export function leerEstadoCmr(paginas: Pagina[]): EstadoBancario | null {
  const porPagina = paginas.map(lineas);
  const todas = porPagina.flat();
  if (!todas.some(l => /CLIENTE CMR/i.test(texto(l))) || !todas.some(l => /ESTADO DE CUENTA/i.test(texto(l)))) return null;
  const periodo = todas
    .find(l => /PER[IÍ]ODO FACTURADO/i.test(texto(l)))
    ?.map(t => limpio(t.s)).filter(s => FECHA.test(s));
  if (periodo?.length !== 2) throw Error("No encontré el período facturado del estado de cuenta CMR.");
  const [desde, hasta] = periodo.map(iso);
  const pagarHasta = todas.find(l => /PAGAR HASTA/i.test(texto(l)))?.map(t => limpio(t.s)).find(s => FECHA.test(s));
  if (!pagarHasta) throw Error("No encontré la fecha de vencimiento del estado de cuenta CMR.");
  const vencimiento = iso(pagarHasta);

  const movimientos: MovimientoBanco[] = [];
  let sinLeer = 0;
  let enDetalle = false; // desde "2. PERÍODO ACTUAL" hasta "III. INFORMACIÓN DE PAGO"
  for (const pagina of porPagina) {
    let cabecera: Texto[] | null = null; // "Lugar Operación | Fecha Operación | … | Titular o Adicional | Monto …"
    for (const l of pagina) {
      const t = texto(l);
      if (/^2\.\s*PER[IÍ]ODO ACTUAL/i.test(t)) enDetalle = true;
      if (/^III\.\s/i.test(t)) enDetalle = false;
      if (!enDetalle) continue;
      if (l.some(x => limpio(x.s) === "Lugar") && l.some(x => limpio(x.s) === "Fecha")) { cabecera = l; continue; }
      if (!cabecera) continue;
      const xFecha = cabecera.find(x => limpio(x.s) === "Fecha")!.x;
      const xTitular = cabecera.find(x => /^Titular/i.test(limpio(x.s)))?.x ?? 300;
      const i = l.findIndex(x => FECHA.test(limpio(x.s)) && Math.abs(x.x - xFecha) < 25);
      if (i < 0) continue; // títulos de grupo, "Sin Movimientos", subtítulos
      const fecha = iso(limpio(l[i].s));
      const resto = l.slice(i + 1);
      const descripcion = resto.filter(x => x.x < xTitular - 3).map(x => limpio(x.s)).join(" ");
      const columnas = resto.filter(x => x.x >= xTitular - 3).map(x => limpio(x.s));
      const iCuota = columnas.findIndex(s => /^\d{2}\/\d{2}$/.test(s));
      const montos = (iCuota < 0 ? columnas : columnas.slice(0, iCuota)).filter(s => MONTO.test(s));
      const [n, de] = iCuota < 0 ? [1, 1] : columnas[iCuota].split("/").map(Number);
      if (!descripcion || !montos.length || !(n >= 1 && de >= n)) { sinLeer++; continue; }
      const monto = pesos(montos[0]);
      if (monto === 0) continue;
      if (de > 1) {
        // En cuotas se registra la cuota que cobra este estado (como ya lo hace tu historial: "C COMERCIO"), con
        // fecha de su vencimiento: es el mes en que se paga
        const valor = columnas.slice(iCuota + 1).filter(s => MONTO.test(s)).at(-1);
        if (!valor || monto < 0 || pesos(valor) <= 0) { sinLeer++; continue; }
        movimientos.push({ date: vencimiento, type: "expense", amount: pesos(valor), raw_description: "C " + glosa(descripcion), cuota: { n, de } });
      } else if (/^PAGO TARJETA CMR\b/.test(normalizar(descripcion))) {
        movimientos.push({ date: fecha, type: "income", amount: Math.abs(monto), raw_description: "Pago tarjeta CMR", interno: true });
      } else {
        movimientos.push({ date: fecha, type: monto < 0 ? "income" : "expense", amount: Math.abs(monto), raw_description: glosa(descripcion) });
      }
    }
  }
  return { banco: "CMR", desde, hasta, movimientos, sinLeer };
}

// --- Cartola de la cuenta Banco Falabella -------------------------------------------------------------------------------

function movimientoFalabella(fecha: string, descripcion: string, cargo: number, abono: number, titular: string): MovimientoBanco | null {
  const d = glosa(descripcion);
  const t = d.match(/^TRANSF\.?\s+(DE|PARA)\s+(.+)$/);
  if (t?.[1] === "PARA" && cargo > 0 && /^PAGO TARJETA CMR\b/.test(t[2]))
    return { date: fecha, type: "expense", amount: cargo, raw_description: "Pago tarjeta CMR", interno: true };
  if (t?.[1] === "DE" && abono > 0)
    return { date: fecha, type: "income", amount: abono, raw_description: "Transferencia recibida", ...(esTitular(t[2], titular) && { interno: true }) };
  if (t?.[1] === "PARA" && cargo > 0)
    return { date: fecha, type: "transfer", amount: cargo, raw_description: "Transferencia enviada", ...(esTitular(t[2], titular) && { interno: true }) };
  if (!d) return null;
  return { date: fecha, type: cargo > 0 ? "expense" : "income", amount: cargo || abono, raw_description: d };
}

export function leerCartolaFalabella(paginas: Pagina[]): EstadoBancario | null {
  const porPagina = paginas.map(lineas);
  const todas = porPagina.flat();
  const esCabecera = (l: Texto[]) => ["Descripción", "Cargo", "Abono", "Saldo"].every(w => l.some(x => limpio(x.s) === w));
  if (!todas.some(l => /^Cartola N/i.test(texto(l))) || !todas.some(esCabecera)) return null;

  const fechas = texto(todas.find(l => /\bdesde\b/i.test(texto(l)) && /\bHasta\b/i.test(texto(l))) ?? [])
    .match(/\d{2}\/\d{2}\/20\d{2}/g);
  if (fechas?.length !== 2) throw Error("No encontré el período de la cartola de Banco Falabella.");
  const [desde, hasta] = fechas.map(iso);
  const iTitular = todas.findIndex(l => /^SR\s*\(A\)$/i.test(texto(l)));
  const titular = iTitular >= 0 ? texto(todas[iTitular + 1] ?? []) : "";
  const iSaldos = todas.findIndex(l => /Saldo Inicial/i.test(texto(l)) && /Saldo Final/i.test(texto(l)));
  const saldos = (todas[iSaldos + 1] ?? []).map(x => limpio(x.s)).filter(s => DINERO.test(s)).map(pesos);
  if (iSaldos < 0 || saldos.length < 2) throw Error("No encontré el saldo inicial y final de la cartola de Banco Falabella.");

  type Fila = { y: number; fecha: string; descripcion: string[]; cargo: number; abono: number; saldo: number };
  const filas: Fila[] = [];
  let sinLeer = 0;
  for (const pagina of porPagina) {
    const iCab = pagina.findIndex(esCabecera);
    if (iCab < 0) continue;
    const xCargo = pagina[iCab].find(x => limpio(x.s) === "Cargo")!.x;
    const enDescripcion = (x: Texto) => x.x >= 218 && x.x < xCargo - 10;
    const deLaPagina: Fila[] = [];
    const sueltas: { y: number; s: string }[] = []; // descripciones partidas en la línea de arriba o de abajo
    for (const l of pagina.slice(iCab + 1)) {
      if (FECHA.test(limpio(l[0].s)) && l[0].x < 60) {
        const dinero = l.filter(x => DINERO.test(limpio(x.s))).map(x => pesos(limpio(x.s)));
        if (dinero.length < 3) { sinLeer++; continue; }
        const [cargo, abono, saldo] = dinero.slice(-3);
        deLaPagina.push({ y: l[0].y, fecha: iso(limpio(l[0].s)), descripcion: [l.filter(x => enDescripcion(x) && !DINERO.test(limpio(x.s))).map(x => limpio(x.s)).join(" ")], cargo, abono, saldo });
      } else if (l.every(enDescripcion)) {
        sueltas.push({ y: l[0].y, s: texto(l) });
      }
    }
    // Cada línea partida va con la fila cuya fecha está a menos de 6 puntos (las filas están a ~11)
    for (const f of deLaPagina) {
      const arriba = sueltas.filter(s => s.y > f.y && s.y - f.y < 6).map(s => s.s);
      const abajo = sueltas.filter(s => s.y < f.y && f.y - s.y < 6).map(s => s.s);
      f.descripcion = [...arriba, ...f.descripcion, ...abajo].filter(Boolean);
    }
    filas.push(...deLaPagina);
  }

  // Cuadratura: cada saldo debe salir del anterior; si no, algo se leyó mal y no se guarda nada
  let saldo = saldos[0];
  for (const f of filas) {
    saldo = saldo - f.cargo + f.abono;
    if (saldo !== f.saldo) throw Error(`La cartola de Banco Falabella no cuadra en el movimiento del ${f.fecha}.`);
  }
  if (saldo !== saldos[1]) throw Error("La cartola de Banco Falabella no cuadra con su saldo final.");

  const movimientos: MovimientoBanco[] = [];
  for (const f of filas) {
    if (!f.cargo && !f.abono) continue;
    const m = f.cargo && f.abono ? null : movimientoFalabella(f.fecha, f.descripcion.join(" "), f.cargo, f.abono, titular);
    if (m) movimientos.push(m);
    else sinLeer++;
  }
  return { banco: "Banco Falabella", desde, hasta, movimientos, sinLeer };
}

/** Reconoce el documento por su contenido: estado de cuenta CMR o cartola de Banco Falabella */
export function leerEstadoBancario(paginas: Pagina[]): EstadoBancario | null {
  return leerEstadoCmr(paginas) ?? leerCartolaFalabella(paginas);
}
