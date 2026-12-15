import Papa from "papaparse";
import { normalizar, type Entrada, type Tipo } from "./motor";

export const hoy = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" }).format(
    new Date(),
  );
function fecha(v: unknown) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const parts = String(v).trim().split(/[ T]/)[0].split(/[./-]/);
  if (parts[0].length !== 4) parts.reverse();
  return parts.map((p) => p.padStart(2, "0")).join("-");
}
function pesos(v: unknown) {
  if (typeof v === "number") return v;
  const s = String(v ?? "")
    .replace(/CLP|\$|\s/gi, "")
    .replace(/^\((.+)\)$/, "-$1")
    .replace(/,00$/, "");
  return /^[+-]?(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(s)
    ? Number(s.replace(/[.,]/g, ""))
    : NaN;
}
export function validar(e: Entrada) {
  if (
    !e ||
    !["income", "expense", "transfer"].includes(e.type) ||
    !Number.isSafeInteger(e.amount) ||
    e.amount <= 0 ||
    e.amount > 999999999999 ||
    typeof e.raw_description !== "string" ||
    !e.raw_description.trim() ||
    e.raw_description.length > 400 ||
    typeof e.date !== "string" ||
    !/^20\d\d-\d\d-\d\d$/.test(e.date) ||
    !Number.isFinite(Date.parse(e.date)) ||
    fecha(new Date(e.date)) !== e.date
  )
    throw Error("Revisa fecha, glosa, tipo y monto en pesos.");
  return {
    date: e.date,
    raw_description: e.raw_description.trim(),
    amount: e.amount,
    type: e.type,
  };
}
function tipo(text: string, n: number): Tipo {
  const s = normalizar(text);
  if (
    /\b(ABONO|RECIBI|RECIBISTE|RECIBIDA|DESDE|DEPOSITO|INGRESO|SUELDO|INCOME)\b/.test(
      s,
    )
  )
    return "income";
  if (/\b(TRF|TRANSFERENCIA|TRANSFERISTE|TRANSFER)\b/.test(s))
    return "transfer";
  if (/\b(CARGO|COMPRA|PAGO|GASTO|EXPENSE|COMPRASTE)\b/.test(s) || n < 0)
    return "expense";
  return "income";
}
// Los comprobantes describen el destino, que puede ser distinto del emisor.
// No persistir el cuerpo del correo, nombres, RUT, números de cuenta ni firmas.
function transferenciaBancaria(text:string): Entrada | null {
  const s=text.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").toUpperCase()
  const chile=s.includes("LE HA TRANSFERIDO") && s.includes("DATOS DE LA TRANSFERENCIA")
  const falabella=s.includes("HA INSTRUIDO UNA TRANSFERENCIA") && s.includes("BANCO DE DESTINO")
  const estado=s.includes("ACABAS DE REALIZAR UNA TRANSFERENCIA") && s.includes("MONTO TRANSFERIDO")
  if(!chile&&!falabella&&!estado)return null
  const montos=[...s.matchAll(/\$\s*(\d[\d.,]*)/g)].map(m=>pesos(m[1].replace(/[.,]$/,"")))
  const fechas=[...s.matchAll(/\bFECHA(?: Y HORA DE TEF)?\s*:?\s*(\d{1,2}[-/]\d{1,2}[-/]20\d\d)\b/g)]
  if(montos.length===0 || new Set(montos).size!==1 || fechas.length!==1 ||
     [chile,falabella,estado].filter(Boolean).length!==1 ||
     /\b(RECHAZADA|ANULADA|REVERSADA|NO REALIZADA)\b/.test(s))
    throw Error("Pega un único comprobante confirmado con fecha y monto.")
  const destino=estado?"BancoEstado":s.match(/\bBANCO(?: DE DESTINO)?\s*:?\s*BANCO\s*(ESTADO|FALABELLA|DE CHILE)\b/)?.[1]
  const banco=estado||destino==="ESTADO"?"BancoEstado":destino==="FALABELLA"?"Banco Falabella":destino==="DE CHILE"?"Banco de Chile":null
  if(!banco)throw Error("Revisa el banco de destino antes de guardar.")
  const referencia=s.match(/\b(?:N(?:[°ºO]|UMERO)? DE (?:TEF|OPERACION)|ID)\s*:?\s*([A-Z0-9_-]{4,80})\b/)?.[1]
  if(!referencia)throw Error("Falta la referencia de la operación.")
  const glosa=estado?"Transferencia enviada desde BancoEstado":"Transferencia recibida en "+banco
  return validar({date:fecha(fechas[0][1]),amount:montos[0],type:estado?"transfer":"income",raw_description:glosa+" · ref "+referencia.slice(-6)})
}

// Avisos de débito y Rutpay. Conservar solo el comercio y la hora, nunca el titular o la tarjeta.
function compraBancaria(text: string): Entrada | null {
  const s = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").toUpperCase();
  if (!/COMPRA(?: E-COMMERCE)? POR \$/.test(s) || !/ASOCIAD[AO] A SU (?:TARJETA|CUENTARUT)/.test(s)) return null;
  const compra = s.match(/COMPRA(?: E-COMMERCE)? POR \$\s*([\d.]+) EN (.{1,120}?) ASOCIAD[AO] A SU (?:TARJETA DE DEBITO|CUENTARUT)[^$]{0,65}?EL DIA (\d\d[-/]\d\d[-/]20\d\d) A LAS ((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)\b/);
  if (!compra || s.split("$").length !== 2 || /\b(?:RUT|CUENTA|TARJETA)\b|\d{7,}|@/.test(compra[2]))
    throw Error("Revisa los datos de la compra e ingresa solo el comercio, fecha y monto.");
  return validar({date:fecha(compra[3]),type:"expense",amount:pesos(compra[1]),raw_description:compra[2]+" · ref "+compra[4]});
}

function aviso(text: string) {
  if (/\b(?:RECHAZAD[AO]|ANULAD[AO]|REVERSAD[AO]|DENEGAD[AO]|NO REALIZAD[AO]|SALDO INSUFICIENTE)\b/.test(normalizar(text)))
    throw Error("Comprueba el estado de la operación antes de registrarla.");
  return compraBancaria(text) ?? transferenciaBancaria(text);
}

export function comprobante(text: string): Entrada {
  const transferencia = aviso(text)
  if (transferencia) return transferencia
  if (/\b(RUT|CUENTA DE DESTINO|NUMERO DE CUENTA)\b/.test(normalizar(text)))
    throw Error("Formato bancario desconocido. Ingresa solo la fecha, glosa y monto.")
  const date = text.match(
    /\b(?:20\d\d[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]20\d\d)\b/,
  )?.[0];
  const matches = [
    ...text.matchAll(/(?:\$|CLP|monto\s*:?)\s*\$?\s*([+-]?\d[\d.,]*)/gi),
  ];
  if (
    matches.length !== 1 ||
    !/\b(ABONO|RECIBI|RECIBISTE|RECIBIDA|DEPOSITO|TRANSFERENCIA|TRF|TRANSFERISTE|CARGO|COMPRA|PAGO|COMPRASTE|SUELDO)\b/.test(
      normalizar(text),
    )
  )
    throw Error(
      "Falta identificar un único monto y la dirección del movimiento.",
    );
  if (/\b(TRANSFERENCIA|TRF)\b/.test(normalizar(text)) &&
      !/\b(ENVIADA|RECIBIDA|RECIBISTE|ABONO|CARGO|A|DESDE|HACIA)\b/.test(normalizar(text)))
    throw Error("Indica si la transferencia fue enviada o recibida.");
  const n = pesos(matches[0][1].replace(/[.,]$/, ""));
  const raw_description = text
    .replace(matches[0][0], " ")
    .replace(date ?? "", " ")
    .replace(/\s+/g, " ")
    .trim();
  return validar({
    date: date ? fecha(date) : hoy(),
    amount: Math.abs(n),
    raw_description,
    type: tipo(text, n),
  });
}
export function filas(rows: unknown[][]) {
  const header = rows.findIndex((r) =>
    r.some((x) => /^FECHA\b/.test(normalizar(String(x)))),
  );
  const names = (rows[header] ?? []).map((x) => normalizar(String(x)));
  const col = (re: RegExp, defaultIndex = -1) =>
    header < 0 ? defaultIndex : names.findIndex((x) => re.test(x));
  const d = col(/^FECHA/, 0),
    g = col(/^(GLOSA|DESCRIPCION|DETALLE|CONCEPTO|COMERCIO|MOVIMIENTO)\b/, 1),
    m = col(/^(MONTO|IMPORTE|VALOR)( |$)/, 2),
    c = col(/CARGO|DEBITO|EGRESO/),
    a = col(/ABONO|CREDITO|INGRESO/),
    t = col(/^TIPO/);
  const out: Entrada[] = [];
  rows.forEach((r, i) => {
    if (i <= header || !r.some((x) => String(x ?? "").trim())) return;
    try {
      const raw_description = String(r[g] ?? "").trim();
      const cargo = r[c] ? pesos(r[c]) : 0,
        abono = r[a] ? pesos(r[a]) : 0;
      if ((cargo && abono) || isNaN(cargo) || isNaN(abono)) throw Error();
      const n = cargo ? -Math.abs(cargo) : abono || pesos(r[m]);
      const type = abono
        ? "income"
        : cargo
          ? tipo(raw_description, -1) === "transfer"
            ? "transfer"
            : "expense"
          : tipo(String(r[t] ?? "") + " " + raw_description, n);
      out.push(
        validar({
          date: fecha(r[d]),
          amount: Math.abs(n),
          raw_description,
          type,
        }),
      );
    } catch {
      throw Error(
        "Revisa la fila " +
          (i + 1) +
          ". Usa fecha, glosa y monto o columnas cargo y abono.",
      );
    }
  });
  if (!out.length || out.length > 500)
    throw Error("Importa entre 1 y 500 movimientos.");
  return out;
}
export function leer(text: string) {
  const encabezado = text.trim().split(/\r?\n/, 1)[0];
  if (!(/[;,\t|]/.test(encabezado) && /\bFECHA\b/.test(normalizar(encabezado)))) {
    const movimiento = aviso(text);
    if (movimiento) return [movimiento];
  }
  const { data, errors } = Papa.parse<string[]>(text.trim(), {
    skipEmptyLines: "greedy",
    delimitersToGuess: [";", "\t", ",", "|"],
  });
  if (!data.length) throw Error("La cartola está vacía.");
  if (data.every(row=>row.length<3) && !text.includes("\t") && !text.includes(";")) return [comprobante(text)];
  if (errors.some((x) => x.type === "Quotes"))
    throw Error("Hay comillas sin cerrar en la cartola.");
  return filas(data);
}
