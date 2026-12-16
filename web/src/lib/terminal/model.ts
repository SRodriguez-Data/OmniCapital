import { mean, std, returns } from "../quant";
export type Statement = { end: string; filed: string } & Partial<
  Record<
    | "sales"
    | "gross"
    | "ebit"
    | "income"
    | "tax"
    | "pretax"
    | "assets"
    | "current"
    | "cash"
    | "liabilities"
    | "payable"
    | "equity"
    | "short"
    | "long"
    | "paper"
    | "cfo"
    | "cfi"
    | "cff"
    | "capex"
    | "da"
    | "shares",
    number
  >
>;
export type Instrument = {
  symbol: string;
  name: string;
  currency: string;
  date: string;
  market: string;
  kind: string;
  sector: string;
  industry: string;
  description: string;
  cap: number;
  pe: number;
  pb: number;
  ev: number;
  roe: number;
  beta: number;
  ret: number;
};
export type Macro = {
  name: string;
  source: string;
  updated: string;
  unit: string;
  freq: string;
  date: string;
  value: number;
};
export type Pair = [string, number];
export type History = {
  prices: Pair[];
  dividends: { fecha: string; monto: number }[];
  checked: string | null;
};
export type Pack = {
  prices: { data: History; asOf: string } | null;
  sec: { data: Statement[]; asOf: string } | null;
};
export const ratio = (a?: number, b?: number) =>
  a != null && b != null && b !== 0 && Number.isFinite(a / b) ? a / b : null;
export function ratios(x: Statement, p?: Statement) {
  const avg = (a?: number, b?: number) =>
    a != null && b != null ? (a + b) / 2 : undefined;
  const tax = ratio(x.tax, x.pretax);
  const capital = (s?: Statement) =>
    s?.equity != null && s.cash != null && s.long != null && s.short != null
      ? s.equity + s.short + s.long + (s.paper ?? 0) - s.cash
      : undefined;
  return {
    ROE: ratio(x.income, avg(x.equity, p?.equity)),
    ROA: ratio(x.income, avg(x.assets, p?.assets)),
    ROIC: ratio(
      x.ebit != null && tax != null ? x.ebit * (1 - tax) : undefined,
      avg(capital(x), capital(p)),
    ),
    "Margen bruto": ratio(x.gross, x.sales),
    "Margen operativo": ratio(x.ebit, x.sales),
    "Margen neto": ratio(x.income, x.sales),
    Liquidez: ratio(x.current, x.payable),
    Endeudamiento: ratio(x.liabilities, x.assets),
    FCF: x.cfo != null && x.capex != null ? x.cfo - x.capex : null,
  };
}
export const base = {
  ventas: 1000,
  crecimiento: 5,
  margen: 20,
  tasa: 25,
  capex: 5,
  da: 3,
  ct: 10,
  rf: 4,
  prima: 5,
  beta: 1,
  kd: 6,
  peso: 20,
  g: 2,
  deuda: 150,
  caja: 50,
  acciones: 100,
  neta: 0,
};
export type Inputs = typeof base;
export function dcf(a: Inputs) {
  const ke = (a.rf + a.beta * a.prima) / 100,
    tax = a.tasa / 100,
    debt = a.peso / 100;
  const wacc = ke * (1 - debt) + (a.kd / 100) * (1 - tax) * debt;
  if (
    !Object.values(a).every(Number.isFinite) ||
    a.ventas <= 0 ||
    a.acciones <= 0 ||
    debt < 0 ||
    debt > 1 ||
    tax < 0 ||
    tax > 1 ||
    a.crecimiento <= -100 ||
    a.g <= -100 ||
    Math.min(a.capex, a.da, a.deuda, a.caja, a.kd) < 0
  )
    throw Error("Revisa ventas, acciones, tasas y proporciones.");
  if (wacc <= a.g / 100)
    throw Error("El crecimiento perpetuo debe ser inferior al WACC.");
  let sales = a.ventas,
    pv = 0;
  const rows = Array.from({ length: 5 }, (_, i) => {
    const prev = sales;
    sales *= 1 + a.crecimiento / 100;
    const ebit = (sales * a.margen) / 100,
      da = (sales * a.da) / 100,
      capex = (sales * a.capex) / 100,
      ct = ((sales - prev) * a.ct) / 100;
    const fcff = ebit * (1 - tax) + da - capex - ct,
      fcfe =
        fcff - (((a.deuda + i * a.neta) * a.kd) / 100) * (1 - tax) + a.neta;
    if (a.deuda + (i + 1) * a.neta < 0)
      throw Error("La amortización supera la deuda.");
    const actual = fcff / (1 + wacc) ** (i + 1);
    pv += actual;
    return { sales, ebit, da, capex, ct, fcff, fcfe, actual };
  });
  const tv = (rows[4].fcff * (1 + a.g / 100)) / (wacc - a.g / 100),
    ev = pv + tv / (1 + wacc) ** 5;
  if (!Number.isFinite(ev) || rows[4].fcff <= 0)
    throw Error("Se requiere FCFF terminal positivo y finito.");
  return {
    rows,
    wacc,
    ke,
    tv,
    ev,
    equity: ev - a.deuda + a.caja,
    price: (ev - a.deuda + a.caja) / a.acciones,
  };
}
export function bond(
  face: number,
  coupon: number,
  yieldRate: number,
  years: number,
  freq: number,
) {
  const n = years * freq,
    y = yieldRate / freq;
  if (
    !Number.isInteger(n) ||
    n < 1 ||
    n > 1200 ||
    face <= 0 ||
    coupon < 0 ||
    y <= -1 ||
    freq <= 0
  )
    throw Error("Verifica plazos y tasas.");
  let price = 0,
    d = 0,
    c = 0;
  for (let i = 1; i <= n; i++) {
    const v = (face * (coupon / freq + Number(i === n))) / (1 + y) ** i;
    price += v;
    d += i * v;
    c += i * (i + 1) * v;
  }
  return {
    price,
    mac: d / price / freq,
    mod: d / price / freq / (1 + y),
    conv: c / price / freq ** 2 / (1 + y) ** 2,
  };
}
export function ytm(
  price: number,
  face: number,
  coupon: number,
  years: number,
  freq: number,
) {
  if (price <= 0) throw Error("Precio inválido");
  let l = -0.99,
    h = 10;
  const value = (r: number) => bond(face, coupon, r, years, freq).price;
  if (price > value(l) || price < value(h)) throw Error("TIR fuera de rango");
  for (let i = 0; i < 90; i++) {
    const mid = (l + h) / 2;
    if (value(mid) > price) l = mid;
    else h = mid;
  }
  return (l + h) / 2;
}
export function series(h: History, div: boolean) {
  const dates = new Map<string, number>();
  for (const d of h.dividends)
    dates.set(d.fecha, (dates.get(d.fecha) ?? 0) + d.monto);
  let v = 1;
  return h.prices.map(([date, p], i): Pair => {
    if (i) v *= (p + (div ? (dates.get(date) ?? 0) : 0)) / h.prices[i - 1][1];
    return [date, v];
  });
}
export function align(data: Pair[][]) {
  const maps = data.map((x) => new Map(x));
  const dates = (data[0] ?? [])
    .map((x) => x[0])
    .filter((d) => maps.every((m) => m.has(d)));
  return { dates, rs: maps.map((m) => returns(dates.map((d) => m.get(d)!))) };
}
export const dot = (a: number[], b: number[]) =>
  a.reduce((s, x, i) => s + x * b[i], 0);
export function cov(a: number[], b: number[]) {
  const u = mean(a),
    v = mean(b);
  return a.reduce((s, x, i) => s + (x - u) * (b[i] - v), 0) / (a.length - 1);
}
export function stats(r: number[], bench: number[], rf: number) {
  const daily = (1 + rf) ** (1 / 252) - 1,
    ex = mean(r) - daily,
    vol = std(r),
    tail = [...r].sort((a, b) => a - b).slice(0, Math.ceil(r.length * 0.05));
  let peak = 1,
    value = 1,
    dd = 0;
  const curve = r.map((x) => {
    value *= 1 + x;
    peak = Math.max(peak, value);
    dd = Math.min(dd, value / peak - 1);
    return value;
  });
  return {
    curve,
    total: value - 1,
    log: Math.log(value),
    vol: vol * Math.sqrt(252),
    dd,
    sharpe: ratio(ex * Math.sqrt(252), vol),
    sortino: ratio(
      ex * Math.sqrt(252),
      Math.sqrt(mean(r.map((x) => Math.min(0, x - daily) ** 2))),
    ),
    beta: ratio(cov(r, bench), cov(bench, bench)),
    varH: -tail[tail.length - 1],
    cvar: -mean(tail),
    varN: 1.644854 * vol - mean(r),
  };
}
// Proyección euclidiana sobre pesos no negativos con suma uno.
function simplex(a: number[]) {
  const b = [...a].sort((x, y) => y - x);
  let s = 0,
    t = 0;
  for (let i = 0; i < b.length; i++) {
    s += b[i];
    if (b[i] > (s - 1) / (i + 1)) t = (s - 1) / (i + 1);
  }
  return a.map((x) => Math.max(0, x - t));
}
export function frontier(rs: number[][]) {
  const mu = rs.map((x) => mean(x) * 252),
    matrix = rs.map((x) => rs.map((y) => cov(x, y) * 252));
  const L = Math.max(
    ...matrix.map((r) => r.reduce((s, x) => s + Math.abs(x), 0)),
    1e-10,
  );
  const spread = Math.max(...mu) - Math.min(...mu);
  return Array.from({ length: 15 }, (_, k) => {
    let w = rs.map(() => 1 / rs.length);
    const lambda = spread ? ((L / spread) * (2 ** (k / 2) - 1)) / 20 : 0;
    for (let j = 0; j < 1500; j++) {
      const next = simplex(
        w.map((x, i) => x + (lambda * mu[i] - dot(matrix[i], w)) / L),
      );
      const diff = Math.max(...next.map((x, i) => Math.abs(x - w[i])));
      w = next;
      if (diff < 1e-9) break;
    }
    return {
      w,
      vol: Math.sqrt(
        Math.max(
          0,
          dot(
            w,
            matrix.map((r) => dot(r, w)),
          ),
        ),
      ),
      ret: dot(w, mu),
    };
  });
}
export function simulation(r: number[], seed = 718) {
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 2000 }, () => {
    let v = 1;
    for (let i = 0; i < 252; i++) v *= 1 + r[Math.floor(random() * r.length)];
    return v - 1;
  }).sort((a, b) => a - b);
}
// Señal al cierre anterior, ejecución al cierre de hoy, retorno desde mañana.
export function backtest(prices: number[], window: number, bps: number) {
  if (
    !Number.isInteger(window) ||
    window < 2 ||
    window >= prices.length - 1 ||
    bps < 0 ||
    bps >= 10000
  )
    throw Error("Revisa ventana y comisiones");
  let held = false,
    v = 1,
    trades = 0;
  const curve = prices.map((p, i) => {
    if (held) v *= p / prices[i - 1];
    const next =
      i >= window && prices[i - 1] > mean(prices.slice(i - window, i));
    if (next !== held) {
      v *= 1 - bps / 10000;
      trades++;
      held = next;
    }
    return v;
  });
  return { curve, trades };
}

export function transform(rows: Macro[], mode: string) {
  const values = new Map<string, number>();
  for (const r of rows)
    if (mode !== "Anual" || r.freq === "Anual" || r.date.slice(5, 7) === "12")
      values.set(r.date.slice(0, mode === "Anual" ? 4 : 7), r.value);
  if (!mode) return rows;
  if (rows[0]?.freq === "Anual" && mode !== "Anual") return [];
  if (rows[0]?.freq === "Trimestral" && mode === "Mensual") return [];
  const rate = rows[0]?.unit.startsWith("%");
  return [...values].flatMap(([d, v]) => {
    const parts = d.split("-").map(Number),
      prev =
        mode === "Anual"
          ? String(+d - 1)
          : new Date(
              Date.UTC(
                parts[0],
                parts[1] - 1 - (mode === "Mensual" ? 1 : 12),
                1,
              ),
            )
              .toISOString()
              .slice(0, 7);
    const old = values.get(prev);
    if (rate && old != null)
      return [{ ...rows[0], date: d, value: v - old, unit: "pp" }];
    return old
      ? [{ ...rows[0], date: d, value: 100 * (v / old - 1), unit: "%" }]
      : [];
  });
}

// Días calendario desde la última observación. No implica sesiones operadas.
export function age(date: string | undefined, asOf: string) {
  if (!date) return null;
  const diff = Date.parse(asOf.slice(0, 10)) - Date.parse(date.slice(0, 10));
  return Number.isFinite(diff) ? Math.floor(diff / 86400000) : null;
}
