import { test } from "node:test";
import assert from "node:assert/strict";
import { panel, desplazar } from "../src/lib/finanzas/panel";
import {
  admiteRegla,
  clasificar,
  patron,
  type Movimiento,
} from "../src/lib/finanzas/motor";
const item: Movimiento = {
  id: "1",
  type: "expense",
  amount: 3000,
  date: "2026-01-01",
  category_id: "food",
  account_id: "a",
  raw_description: "KFC · ref 1234abcd",
  merchant_name: "KFC",
  confidence_score: 0,
  classification_status: "needs_review",
};
const rows: Movimiento[] = [
  item,
  { ...item, id: "2", account_id: "b", type: "transfer", amount: 1200 },
  {
    ...item,
    id: "3",
    type: "income",
    amount: 5000,
    classification_status: "confirmed",
  },
  { ...item, id: "4", category_id: "internal", amount: 2000 },
  { ...item, id: "5", date: "2025-12-31", amount: 999 },
];
test("meses completos y cambio de año", () => {
  assert.equal(desplazar("2026-01", -1), "2025-12");
  assert.equal(desplazar("2025-12", 1), "2026-01");
  const p = panel(rows, "2026-01", "", "internal");
  assert.equal(p.serie.length, 6);
  assert.equal(p.anterior.gastos, 999);
  assert.equal(p.actual.neto, 800);
  assert.equal(p.internos, 1);
  assert.equal(p.pendientes, 3);
  assert.deepEqual(
    p.cuentas.map((c) => c.total),
    [3000, 1200],
  );
  assert.equal(p.categorias[0].total, 4200);
  assert.equal(p.mensuales.length, 4);
});
test("filtrar la cuenta actualiza tanto la serie como el desglose", () => {
  const p = panel(rows, "2026-01", "b", "internal");
  assert.equal(p.anterior.gastos, 0);
  assert.equal(p.actual.gastos, 1200);
  assert.equal(p.actual.ingresos, 0);
  assert.equal(p.pendientes, 1);
  assert.equal(panel([], "2026-01", "", "internal").categorias.length, 0);
});
test("recordar por comercio omite las referencias y respeta la corrección", () => {
  assert.equal(patron(item.raw_description), "KFC");
  assert.equal(admiteRegla(item), true);
  const c = clasificar(
    { ...item, raw_description: "KFC · ref 99dd" },
    [
      { id: "food", code: "food" },
      { id: "manual", code: null },
    ],
    [
      {
        id: "r1",
        category_id: "manual",
        keyword_pattern: "expense:KFC",
        match_type: "exact",
        merchant_name: "KFC",
      },
    ],
    [],
  );
  assert.equal(c.category_id, "manual");
  for (const label of [
    "WEBPAY",
    "Compra con débito",
    "MERPAGO",
    "TRANSFERENCIA A OTRA CUENTA",
    "Pago · ref 12345",
  ])
    assert.equal(admiteRegla({ ...item, raw_description: label }), false);
  assert.equal(admiteRegla({ ...item, type: "transfer" }), false);
});

import { comprobante, leer } from "../src/lib/finanzas/cartola";
test("un comprobante de tarjeta conserva el comercio y descarta datos personales", () => {
  const ejemplo =
    "Hola Persona, se ha realizado compra E-Commerce por $ 8.400 en PAYU *FLIXBUS SANTIAGO CL asociado a su tarjeta de Débito terminada en **** 9876 el día 19/11/2026 a las 08:20 hrs.";
  const c = comprobante(ejemplo);
  assert.equal(c.amount, 8400);
  assert.equal(c.date, "2026-11-19");
  assert.equal(c.type, "expense");
  assert.equal(patron(c.raw_description), "PAYU FLIXBUS SANTIAGO CL");
  assert.deepEqual(leer(ejemplo), [c]);
  assert.doesNotMatch(c.raw_description, /9876|PERSONA/i);
  assert.throws(() =>
    comprobante("Pago rechazado por saldo insuficiente. " + ejemplo),
  );
  assert.throws(() => comprobante(ejemplo + " Saldo $1.500"));
  assert.equal(
    comprobante(
      "Se ha realizado una compra por $850 en FARMACIAS asociado a su CuentaRUT ****8989, el día 15-11-2026 a las 08:15:20 hrs.",
    ).amount,
    850,
  );
});
