import type { Instrument, Macro, Pack, Statement, Pair } from "./model";
import { validDate } from "../validation";
export interface Provider {
  index(): Promise<{ catalog: Instrument[]; macro: Macro[]; asOf: string }>;
  load(symbol: string): Promise<Pack>;
}
async function read(url: string) {
  const r = await fetch("/api/terminal" + url, {
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error("Proveedor no disponible · HTTP " + r.status);
  return r.json();
}
export const snapshots: Provider = {
  index: () => read(""),
  load: (s) => read("?symbol=" + encodeURIComponent(s)),
};

export function decode(table: unknown[][], fields: string[], source: string) {
  const header = table[0]?.map(String) ?? [];
  if (
    table.length < 2 ||
    table.length > 10001 ||
    new Set(header).size !== header.length ||
    !header.includes("date")
  )
    throw Error("Se requiere date y hasta 10.000 registros.");
  const date = new Date().toISOString(),
    seen = new Set<string>(),
    prices: Pair[] = [],
    sec: Statement[] = [],
    macro: Macro[] = [];
  const num = (v: unknown) => {
    if (
      (typeof v !== "number" && typeof v !== "string") ||
      !String(v).trim() ||
      !Number.isFinite(Number(v))
    )
      throw Error("Dato numérico inválido. Usa punto decimal.");
    return Number(v);
  };
  for (const line of table.slice(1)) {
    const get = (k: string) => line[header.indexOf(k)];
    const d = get("date"),
      day = validDate(d instanceof Date ? d.toISOString().slice(0, 10) : d);
    if (!day || seen.has(day))
      throw Error("Fechas duplicadas, futuras o inválidas.");
    seen.add(day);
    if (header.includes("close")) {
      const v = num(get("close"));
      if (v <= 0) throw Error("Cierre no positivo.");
      prices.push([day, v]);
    } else if (header.includes("value")) {
      if (!get("unit") || !get("freq") || !get("name"))
        throw Error("Faltan name, unit o freq.");
      macro.push({
        date: day,
        name: "Local · " + String(get("name")),
        value: num(get("value")),
        unit: String(get("unit")),
        freq: String(get("freq")),
        source,
        updated: date,
      });
    } else {
      const row: Record<string, number> = {};
      for (const k of fields)
        if (get(k) != null && get(k) !== "") row[k] = num(get(k));
      if (!Object.keys(row).length)
        throw Error("Sin columnas financieras reconocidas.");
      sec.push({ ...row, end: day, filed: "Local" });
    }
  }
  if (
    macro.some(
      (x) =>
        x.name !== macro[0].name ||
        x.unit !== macro[0].unit ||
        x.freq !== macro[0].freq,
    )
  )
    throw Error("Importa una sola serie y unidad por archivo.");
  return {
    prices: prices.sort((a, b) => a[0].localeCompare(b[0])),
    sec: sec.sort((a, b) => a.end.localeCompare(b.end)),
    macro,
    date,
  };
}
export async function upload(file: File, fields: string[]) {
  if (file.size > 2000000) throw Error("Máximo 2 MB.");
  let rows: unknown[][];
  if (file.name.toLowerCase().endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/browser");
    rows = await readSheet(file, 1);
  } else {
    const parser = (await import("papaparse")).default;
    const result = parser.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    if (result.errors.length)
      throw Error("CSV inválido. Revisa delimitadores.");
    rows = result.data;
  }
  return decode(rows, fields, file.name);
}
