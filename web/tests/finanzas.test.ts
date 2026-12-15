import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clasificar,
  patron,
  resumen,
  type Entrada,
  type Regla,
} from "../src/lib/finanzas/motor";
import { leer, filas, comprobante, validar } from "../src/lib/finanzas/cartola";

const cats = "market food travel bills health fun shop income transfer other"
  .split(" ")
  .map((code) => ({ code, id: code }));
const compra = (raw_description: string): Entrada => ({
  raw_description,
  amount: 10000,
  type: "expense",
  date: "2026-12-15",
});
const auto = (s: string) => clasificar(compra(s), cats, [], []);
test("prefijos, acentos, precedencia y límites de palabra", () => {
  assert.equal(
    auto("POS WEBPAY COMPRA LÍDER EXPRESS VIÑA").merchant_name,
    "Lider Express",
  );
  assert.equal(auto("Uber Eats").category_id, "food");
  assert.equal(auto("UBER").category_id, "travel");
  assert.equal(auto("LIDERAZGO").classification_status, "needs_review");
  for (const s of ["Santa Isabel", "Copec", "Rappi", "Enel", "Cruz Verde"])
    assert.equal(auto(s).confidence_score, 1);
});
test("aprende la corrección antes del diccionario", () => {
  const r: Regla = {
    id: "42",
    merchant_name: "Uber",
    keyword_pattern: patron("POS UBER 123456"),
    match_type: "exact",
    category_id: "shop",
  };
  assert.equal(
    clasificar(compra("WEBPAY UBER"), cats, [r], []).category_id,
    "shop",
  );
  assert.equal(
    clasificar(compra("UBER EATS"), cats, [r], []).category_id,
    "food",
  );
});
test("similitud suficiente y empate ambiguo", () => {
  const x = { ...compra("Panaderia San Pablo"), category_id: "food" };
  const y = compra("Panaderia San Pablo 2");
  assert.equal(clasificar(y, cats, [], [x]).classification_status, "auto_ai");
  assert.equal(
    clasificar(y, cats, [], [x, { ...x, category_id: "shop" }])
      .classification_status,
    "needs_review",
  );
});
test("transferencia personal siempre se revisa inicialmente", () => {
  const x = comprobante("Transferencia recibida de Juan por $20.000");
  assert.equal(x.type, "income");
  assert.equal(
    clasificar(x, cats, [], []).classification_status,
    "needs_review",
  );
  assert.equal(comprobante("Compra por $1.500 en Lider").amount, 1500);
  assert.throws(() => comprobante("Compra $100 saldo $900"));
});
test("cartola chilena y balance", () => {
  const rows = leer(
    "Fecha;Glosa;Cargo;Abono\n15/12/2026;Lider;1.200;\n16/12/2026;Juan;;10.000\n17/12/2026;TRF Ana;500;",
  );
  assert.deepEqual(resumen(rows), {
    ingresos: 10000,
    gastos: 1700,
    neto: 8300,
  });
  assert.equal(rows[2].type, "transfer");
  assert.equal(
    filas([[new Date("2026-12-15"), "Café", -100]])[0].date,
    "2026-12-15",
  );
  assert.equal(leer('2026-12-15,"Café, Pan",-1200')[0].amount, 1200);
});
test("rechaza fechas y montos inválidos", () => {
  assert.throws(() => leer("31/02/2026;Compra;500"));
  assert.throws(() => validar({ ...compra("Lider"), amount: -10 }));
  assert.throws(() =>
    leer("Fecha;Glosa;Cargo;Abono\n15/12/2026;Doble;200;300"),
  );
});
