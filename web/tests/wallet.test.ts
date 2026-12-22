// Compras con Apple Pay que manda la automatización de Atajos del iPhone
import { test } from "node:test";
import assert from "node:assert/strict";
import { hoy } from "../src/lib/finanzas/cartola";
import { AvisoWallet, compraWallet, pesosWallet } from "../src/lib/finanzas/wallet";

test("pesosWallet: lee el importe en los formatos que muestra Wallet", () => {
  for (const [texto, pesos] of [
    ["$12.500", 12500], ["CLP 12.500", 12500], ["12.500 $", 12500], ["$ 990", 990], ["$1.234.567", 1234567],
    ["$12,500.00", 12500], ["$12.500,00", 12500], ["12500", 12500], ["CLP\u00a012.500", 12500], ["12.500 CLP", 12500],
  ] as const) assert.equal(pesosWallet(texto), pesos, texto);
  assert.equal(pesosWallet(12500), 12500);
});

test("pesosWallet: otra moneda o un importe vacío no se guardan", () => {
  for (const texto of ["US$12,50", "USD 12.50", "€10,00", "10,00 €", "", "gratis", undefined, null, "$0"])
    assert.throws(() => pesosWallet(texto), AvisoWallet, String(texto));
  assert.throws(() => pesosWallet("US$12,50"), /otra moneda/);
});

test("compraWallet: un gasto de hoy con el comercio de Wallet", () => {
  assert.deepEqual(compraWallet({ comercio: "  Lider   Express ", monto: "$12.500" }), {
    date: hoy(), type: "expense", amount: 12500, raw_description: "Lider Express",
  });
  assert.equal(compraWallet({ monto: "$990" }).raw_description, "Compra con Apple Pay");
  assert.equal(compraWallet({ comercio: 123, monto: "$990" }).raw_description, "Compra con Apple Pay");
});
