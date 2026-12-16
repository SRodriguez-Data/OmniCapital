import { resumen, type Movimiento } from "./motor";

export function desplazar(mes: string, delta: number) {
  const [year, month] = mes.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + delta, 1))
    .toISOString()
    .slice(0, 7);
}

export function agrupar(
  rows: Movimiento[],
  field: "account_id" | "category_id",
) {
  const map = new Map<
    string,
    { id: string; total: number; cantidad: number }
  >();
  for (const x of rows) {
    const id = x[field];
    const g = map.get(id) ?? { id, total: 0, cantidad: 0 };
    g.total += x.amount;
    g.cantidad++;
    map.set(id, g);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function panel(
  rows: Movimiento[],
  mes: string,
  cuenta: string,
  interna?: string,
  inversion?: string,
  terceros?: string,
) {
  const base = cuenta ? rows.filter((x) => x.account_id === cuenta) : rows;
  const mensuales = base.filter((x) => x.date.startsWith(mes));
  const externos = base.filter((x) => ![interna,inversion,terceros].includes(x.category_id));
  const aportes = mensuales.filter(x => x.category_id === inversion)
    .reduce((s,x) => s + (x.type === "income" ? -x.amount : x.amount),0);
  const serie = Array.from({ length: 6 }, (_, i) => {
    const periodo = desplazar(mes, i - 5);
    const items = externos.filter((x) => x.date.startsWith(periodo));
    return { periodo, cantidad: items.length, ...resumen(items) };
  });
  const salidas = externos.filter(
    (x) => x.date.startsWith(mes) && x.type !== "income",
  );
  return {
    mensuales, aportes,
    serie,
    actual: serie[5],
    anterior: serie[4],
    categorias: agrupar(salidas, "category_id"),
    cuentas: agrupar(salidas, "account_id"),
    pendientes: mensuales.filter(
      (x) => x.classification_status === "needs_review",
    ).length,
    internos: mensuales.filter((x) => x.category_id === interna).length,
  };
}
