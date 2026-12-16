import { test } from "node:test";
import assert from "node:assert/strict";
import {
  align,
  backtest,
  base,
  bond,
  cov,
  dcf,
  frontier,
  ratios,
  series,
  simulation,
  stats,
  ytm,
} from "../src/lib/terminal/model";
import { decode } from "../src/lib/terminal/provider";
const near = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-7, a + " vs " + b);
test("Valor perpetuo sin crecimiento, FCFF 100 y costo 10 %", () => {
  const result = dcf({
    ...base,
    crecimiento: 0,
    g: 0,
    margen: 10,
    capex: 0,
    da: 0,
    tasa: 0,
    rf: 5,
    prima: 5,
    peso: 0,
    deuda: 0,
    caja: 0,
  });
  near(result.wacc, 0.1);
  near(result.tv, 1000);
  near(result.ev, 1000);
  near(result.price, 10);
});
test("FCFE después de intereses y endeudamiento, ponderación fiscal", () => {
  const r = dcf({ ...base, crecimiento: 0, neta: 10 });
  near(r.ke, 0.09);
  near(r.wacc, 0.081);
  near(r.rows[0].fcff, 130);
  near(r.rows[0].fcfe, 133.25);
});
test("Límites de perpetuidad y acciones", () => {
  for (const g of [10, 11])
    assert.throws(() => dcf({ ...base, g, rf: 5, prima: 5, peso: 0 }), /WACC/);
  assert.throws(() => dcf({ ...base, acciones: 0 }));
});
test("Ratios sobre promedios y faltantes explícitos", () => {
  const x = ratios(
    { end: "2025", filed: "2026", income: 10, equity: 60, cfo: 30, capex: 10 },
    { end: "2024", filed: "2025", equity: 40 },
  );
  near(x.ROE!, 0.2);
  assert.equal(x.FCF, 20);
  assert.equal(x.ROA, null);
});
test("Bono a la par y sensibilidad de cupón cero", () => {
  near(bond(100, 0.05, 0.05, 5, 2).price, 100);
  const b = bond(100, 0, 0.1, 2, 1);
  near(b.price, 100 / 1.21);
  near(b.mac, 2);
  near(b.mod, 2 / 1.1);
  near(b.conv, 6 / 1.21);
  near(ytm(b.price, 100, 0, 2, 1), 0.1);
});
test("Dividendos y fechas comunes sin arrastrar cotizaciones futuras", () => {
  const h = {
    prices: [
      ["a", 100],
      ["b", 90],
      ["c", 99],
    ] as [string, number][],
    checked: "c",
    dividends: [{ fecha: "b", monto: 10 }],
  };
  const result = align([
    series(h, true),
    [
      ["a", 5],
      ["c", 10],
    ],
  ]);
  assert.deepEqual(result.dates, ["a", "c"]);
  near(result.rs[0][0], 0.1);
  near(series(h, false)[2][1], 0.99);
});
test("Covarianza muestral y varianza mínima de activos independientes", () => {
  near(cov([1, 3], [2, 4]), 2);
  const f = frontier([
    [0.1, -0.1, 0, 0],
    [0, 0, 0.1, -0.1],
  ]);
  near(f[0].w[0], 0.5);
  near(f[0].vol, Math.sqrt((0.01 / 3) * 252));
});
test("Riesgo con caída del 10 %, beta uno y remuestreo reproducible", () => {
  const r = [0.1, -0.1, 0.05],
    s = stats(r, r, 0);
  near(s.dd, -0.1);
  near(s.varH, 0.1);
  near(s.cvar, 0.1);
  near(s.beta!, 1);
  assert.deepEqual(simulation(r), simulation(r));
});
test("Señal del cierre anterior, costo solo al entrar y salir", () => {
  const p = [1, 2, 10, 11, 9, 7],
    a = backtest(p, 2, 100);
  near(a.curve[2], 0.99);
  near(a.curve[3], 0.99 * 1.1);
  near(a.curve[4], 0.99 * 0.9);
  near(a.curve[5], 0.99 * 0.7 * 0.99);
  assert.deepEqual(backtest([...p, 1000], 2, 100).curve.slice(0, 6), a.curve);
});
test("Importación cronológica y validación de filas", () => {
  const data = decode(
    [
      ["date", "close"],
      ["2021-01-02", 2],
      ["2021-01-01", 1],
    ],
    [],
    "local",
  );
  assert.equal(data.prices[0][1], 1);
  assert.throws(() =>
    decode(
      [
        ["date", "close"],
        ["2021-01-01", 1],
        ["2021-01-01", 2],
      ],
      [],
      "local",
    ),
  );
  assert.throws(() =>
    decode(
      [
        ["date", "close"],
        ["2021-01-01", 0],
      ],
      [],
      "local",
    ),
  );
});

import { transform, type Macro } from "../src/lib/terminal/model";
const observation = (date: string, value: number, unit = "CLP"): Macro => ({
  name: "Caso",
  source: "Prueba",
  date,
  unit,
  value,
  updated: date,
  freq: "Mensual",
});
test("Macro: tasas en puntos porcentuales incluso desde cero", () => {
  const changes = transform(
    [observation("2024-01-31", 0, "%"), observation("2024-02-29", 0.25, "%")],
    "Mensual",
  );
  assert.equal(changes[0].value, 0.25);
  assert.equal(changes[0].unit, "pp");
});
test("Macro: respeta meses ausentes y exige fin de año para la comparación anual", () => {
  const rows = [
    observation("2023-12-31", 100),
    observation("2024-02-29", 110),
    observation("2024-12-31", 120),
    observation("2025-02-28", 121),
  ];
  assert.equal(transform(rows, "Mensual").length, 0);
  assert.equal(transform(rows, "Anual").length, 1);
  near(transform(rows, "Anual")[0].value, 20);
  near(transform(rows, "Interanual")[1].value, 10);
});

import { age } from "../src/lib/terminal/model";
test("Antigüedad de cierres sin imputar observaciones ausentes", () => {
  assert.equal(age("2024-02-28", "2024-03-01"), 2);
  assert.equal(age(undefined, "2024-03-01"), null);
});
