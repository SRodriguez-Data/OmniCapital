// Lectores de los estados de cuenta mensuales (CMR y cartola de Banco Falabella) y su guardado sin duplicar.
// Todo es inventado: las páginas imitan solo la posición de las columnas de los PDF reales, no sus datos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  esTitular,
  leerCartolaFalabella,
  leerEstadoBancario,
  leerEstadoCmr,
  lineas,
  type Pagina,
  type Texto,
} from "../src/lib/finanzas/estados";
import { huella, porGuardar } from "../src/lib/finanzas/guardar";

const T = (x: number, y: number, s: string): Texto => ({ x, y, s });

// --- CMR ---------------------------------------------------------------------------------------------------------------

const cabeceraCmr = (y: number) => [T(33, y, "Lugar"), T(102, y, "Fecha"), T(305, y, "Titular o"), T(356, y, "Monto"), T(404, y, "Monto")];
const filaCmr = (y: number, fecha: string, descripcion: string, montos: string[], cuota?: [string, string]) => [
  T(106, y, fecha), T(155, y, descripcion),
  ...montos.map((m, i) => T(368 + 50 * i, y, m)),
  ...(cuota ? [T(448, y, cuota[0]), T(537, y, cuota[1])] : []),
];

function estadoCmr(): Pagina[] {
  const p1: Pagina = [
    T(200, 800, "ESTADO DE CUENTA"), T(30, 780, "CLIENTE CMR"),
    T(90, 632, "Pagar hasta"), T(240, 632, "05/12/2026"),
    T(304, 422, "Período Facturado"), T(429, 422, "26/10/2026"), T(503, 422, "25/11/2026"),
    // Movimientos del período anterior: no se leen
    T(33, 300, "1. PERÍODO ANTERIOR"), ...filaCmr(290, "20/10/2026", "NO DEBE LEERSE", ["1.000", "1.000"]),
    T(33, 271, "2. PERÍODO ACTUAL"),
    ...cabeceraCmr(257),
    T(33, 250, "COMPRAS"), // título de grupo, sin fecha
    ...filaCmr(245, "28/10/2026", "CAFETERIA LUNA 1234567", ["4.500", "4.500"]),
    ...filaCmr(233, "02/11/2026", "LIBRERIA SOL", ["30.000", "30.000"], ["02/03", "10.000"]),
    ...filaCmr(221, "10/11/2026", "PAGO TARJETA CMR", ["-50.000", "-50.000"]),
    ...filaCmr(209, "15/11/2026", "DEVOLUCION TIENDA", ["-3.000", "-3.000"]),
    ...filaCmr(197, "20/11/2026", "COMISION MENSUAL", ["1.990", "1.990"]),
    ...filaCmr(185, "21/11/2026", "AJUSTE SIN EFECTO", ["0", "0"]),
    ...filaCmr(173, "22/11/2026", "FILA ILEGIBLE", ["abc"]),
    // Una fecha fuera de la columna Fecha (como "Fecha Facturación" en el detalle de cuotas) no es un movimiento
    T(33, 161, "Fecha Facturación"), T(376, 161, "25/11/2026"), T(422, 161, "25/12/2026"),
  ];
  const p2: Pagina = [
    ...cabeceraCmr(703),
    ...filaCmr(690, "23/11/2026", "FARMACIA CENTRO", ["7.990", "7.990"]),
    T(35, 481, "III. INFORMACIÓN DE PAGO"),
    ...filaCmr(470, "24/11/2026", "DESPUES DEL DETALLE", ["2.000", "2.000"]),
  ];
  return [p1, p2];
}

test("CMR: lee el período, las compras, las cuotas al vencimiento y el pago de la tarjeta como interno", () => {
  const e = leerEstadoCmr(estadoCmr());
  assert.ok(e);
  assert.equal(e.banco, "CMR");
  assert.equal(e.desde, "2026-10-26");
  assert.equal(e.hasta, "2026-11-25");
  assert.deepEqual(e.movimientos, [
    { date: "2026-10-28", type: "expense", amount: 4500, raw_description: "CAFETERIA LUNA" },
    { date: "2026-12-05", type: "expense", amount: 10000, raw_description: "C LIBRERIA SOL", cuota: { n: 2, de: 3 } },
    { date: "2026-11-10", type: "income", amount: 50000, raw_description: "Pago tarjeta CMR", interno: true },
    { date: "2026-11-15", type: "income", amount: 3000, raw_description: "DEVOLUCION TIENDA" },
    { date: "2026-11-20", type: "expense", amount: 1990, raw_description: "COMISION MENSUAL" },
    { date: "2026-11-23", type: "expense", amount: 7990, raw_description: "FARMACIA CENTRO" },
  ]);
  assert.equal(e.sinLeer, 1);
});

test("CMR: un documento que no es estado de cuenta CMR no se reconoce; sin período, falla", () => {
  assert.equal(leerEstadoCmr([[T(30, 700, "Otro documento cualquiera")]]), null);
  const sinPeriodo = estadoCmr().map(p => p.filter(t => t.y !== 422));
  assert.throws(() => leerEstadoCmr(sinPeriodo), /período facturado/);
});

// --- Cartola Banco Falabella ---------------------------------------------------------------------------------------------

const filaFal = (y: number, fecha: string, descripcion: string, cargo: string, abono: string, saldo: string) => [
  T(31, y, fecha), T(73, y, "OF CENTRAL"), T(213, y, "0"),
  ...(descripcion ? [T(224, y, descripcion)] : []),
  T(410, y, cargo), T(490, y, abono), T(556, y, saldo),
];

function cartolaFalabella(saldoFinal = "$100.620"): Pagina[] {
  return [[
    T(297, 694, "SR (A)"), T(297, 682, "JUAN PEREZ SOTO"),
    T(297, 645, "Cartola N°"), T(405, 645, ": 11"),
    T(297, 636, "Fecha"), T(321, 636, "desde"), T(405, 636, ": 01/11/2026"), T(449, 636, "Hasta : 30/11/2026"),
    T(69, 536, "Saldo Inicial"), T(217, 536, "Saldo Final"),
    T(69, 524, "$100.000"), T(217, 524, saldoFinal),
    T(36, 412, "Fecha"), T(96, 412, "Sucursal"), T(156, 412, "N° Doc"), T(268, 412, "Descripción"), T(388, 412, "Cargo"), T(462, 412, "Abono"), T(539, 412, "Saldo"),
    ...filaFal(397, "03/11/2026", "MERPAGO*CAFETERIA 98765432", "$4.500", "$0", "$95.500"),
    ...filaFal(382, "05/11/2026", "TRANSF PARA PAGO TARJETA CMR", "$20.000", "$0", "$75.500"),
    // Descripción partida: una línea arriba y otra abajo de la fecha
    T(224, 371, "TRANSF. DE MARIA"),
    ...filaFal(367, "08/11/2026", "", "$0", "$50.000", "$125.500"),
    T(224, 363, "LOPEZ ROJAS"),
    ...filaFal(352, "12/11/2026", "TRANSF. PARA JUAN PER", "$30.000", "$0", "$95.500"),
    ...filaFal(340, "15/11/2026", "TRANSF. DE JUAN PEREZ S", "$0", "$10.000", "$105.500"),
    ...filaFal(328, "18/11/2026", "TRANSF. PARA MARIA LOPEZ", "$5.000", "$0", "$100.500"),
    ...filaFal(316, "20/11/2026", "INTERESES GANADOS", "$0", "$120", "$100.620"),
    // Pie de página: ni fecha ni descripción
    T(31, 120, "Total"), T(410, 120, "$59.500"), T(490, 120, "$60.120"),
    T(30, 100, "Infórmese sobre la garantía estatal de los depósitos en su banco o en www.cmfchile.cl"),
  ]];
}

test("Falabella: lee la cartola, une descripciones partidas y no guarda nombres de terceros", () => {
  const e = leerCartolaFalabella(cartolaFalabella());
  assert.ok(e);
  assert.equal(e.banco, "Banco Falabella");
  assert.equal(e.desde, "2026-11-01");
  assert.equal(e.hasta, "2026-11-30");
  assert.equal(e.sinLeer, 0);
  assert.deepEqual(e.movimientos, [
    { date: "2026-11-03", type: "expense", amount: 4500, raw_description: "MERPAGO*CAFETERIA" },
    { date: "2026-11-05", type: "expense", amount: 20000, raw_description: "Pago tarjeta CMR", interno: true },
    { date: "2026-11-08", type: "income", amount: 50000, raw_description: "Transferencia recibida" },
    { date: "2026-11-12", type: "transfer", amount: 30000, raw_description: "Transferencia enviada", interno: true },
    { date: "2026-11-15", type: "income", amount: 10000, raw_description: "Transferencia recibida", interno: true },
    { date: "2026-11-18", type: "transfer", amount: 5000, raw_description: "Transferencia enviada" },
    { date: "2026-11-20", type: "income", amount: 120, raw_description: "INTERESES GANADOS" },
  ]);
  assert.ok(!JSON.stringify(e).includes("MARIA"), "el nombre de un tercero no se guarda");
});

test("Falabella: si los saldos no cuadran no se guarda nada", () => {
  assert.throws(() => leerCartolaFalabella(cartolaFalabella("$100.000")), /no cuadra/);
  const mal = cartolaFalabella();
  mal[0] = mal[0].map(t => (t.y === 352 && t.s === "$30.000" ? { ...t, s: "$31.000" } : t));
  assert.throws(() => leerCartolaFalabella(mal), /no cuadra en el movimiento del 2026-11-12/);
});

test("leerEstadoBancario reconoce cada documento por su contenido", () => {
  assert.equal(leerEstadoBancario(estadoCmr())?.banco, "CMR");
  assert.equal(leerEstadoBancario(cartolaFalabella())?.banco, "Banco Falabella");
  assert.equal(leerEstadoBancario([[T(30, 700, "Boleta de honorarios")]]), null);
});

test("lineas agrupa textos a la misma altura, de arriba hacia abajo y de izquierda a derecha", () => {
  const l = lineas([T(200, 100, "b"), T(10, 101, "a"), T(10, 120, "arriba"), T(50, 80, " ")]);
  assert.deepEqual(l.map(x => x.map(t => t.s)), [["arriba"], ["a", "b"]]);
});

test("esTitular: una contraparte truncada por el banco es el titular solo si todas sus palabras calzan", () => {
  assert.equal(esTitular("JUAN PER", "Juan Pérez Soto"), true);
  assert.equal(esTitular("JUAN PEREZ S", "JUAN PEREZ SOTO"), true);
  assert.equal(esTitular("JUAN", "JUAN PEREZ SOTO"), false);
  assert.equal(esTitular("JUAN PAREDES", "JUAN PEREZ SOTO"), false);
  assert.equal(esTitular("MARIA LOPEZ", "JUAN PEREZ SOTO"), false);
  assert.equal(esTitular("JUAN PEREZ", ""), false);
});

// --- Guardado sin duplicar ---------------------------------------------------------------------------------------------

test("porGuardar: dos compras iguales el mismo día son dos; solo falta la que no está guardada", () => {
  const cafe = { date: "2026-11-03", type: "expense" as const, amount: 4500, raw_description: "CAFETERIA LUNA" };
  assert.deepEqual(porGuardar([cafe, { ...cafe }], [cafe]), [cafe]);
  assert.deepEqual(porGuardar([cafe, { ...cafe }], [cafe, cafe]), []);
  // Otro día u otro monto es otro movimiento
  assert.equal(porGuardar([cafe], [{ ...cafe, date: "2026-11-04" }]).length, 1);
  assert.equal(porGuardar([cafe], [{ ...cafe, amount: 4600 }]).length, 1);
});

test("porGuardar: compara el comercio por sus letras (lo importado antes pudo perder números)", () => {
  const nuevo = { date: "2026-11-03", type: "expense" as const, amount: 9000, raw_description: "CAFE PORTENO ARS 21100,0" };
  assert.deepEqual(porGuardar([nuevo], [{ ...nuevo, raw_description: "Cafe Porteño ARS 0" }]), []);
  assert.equal(porGuardar([nuevo], [{ ...nuevo, raw_description: "OTRO CAFE" }]).length, 1);
});

test("porGuardar: una cuota se reconoce en su mes de pago aunque esté guardada otro día o sin la C", () => {
  const cuota = { date: "2026-12-05", type: "expense" as const, amount: 10000, raw_description: "C LIBRERIA SOL", cuota: { n: 2, de: 3 } };
  assert.deepEqual(porGuardar([cuota], [{ ...cuota, date: "2026-12-09" }]), []);
  assert.deepEqual(porGuardar([cuota], [{ ...cuota, date: "2026-12-20", raw_description: "LIBRERIA SOL" }]), []);
  // La cuota del mes anterior es otra
  assert.equal(porGuardar([cuota], [{ ...cuota, date: "2026-11-09" }]).length, 1);
  // Una compra normal no se calza por mes: tiene que ser el mismo día
  const compra = { date: cuota.date, type: cuota.type, amount: cuota.amount, raw_description: cuota.raw_description };
  assert.equal(porGuardar([compra], [{ ...compra, date: "2026-12-09" }]).length, 1);
});

test("huella: es la misma de la importación de la app y cambia con cada repetición", () => {
  const e = { date: "2026-11-03", type: "expense" as const, amount: 4500, raw_description: "Cafeteria  Luna" };
  const esperada = createHash("sha256").update(JSON.stringify(["2026-11-03", "expense", 4500, "CAFETERIA LUNA"])).digest("hex");
  assert.equal(huella(e), esperada);
  assert.notEqual(huella(e, 1), huella(e));
  assert.notEqual(huella(e, 1), huella(e, 2));
});

test("porGuardar: lo anotado al momento con otro nombre (Apple Pay) se reconoce por monto y fecha dentro del período", () => {
  const periodo = { desde: "2026-11-01", hasta: "2026-11-30" };
  const estado = [
    { date: "2026-11-03", type: "expense" as const, amount: 3500, raw_description: "STARBUCKS COSTANERA" },
    { date: "2026-11-10", type: "expense" as const, amount: 12500, raw_description: "LIDER EXPRESS VINA" },
  ];
  const alMomento = [
    { date: "2026-11-03", type: "expense" as const, amount: 3500, raw_description: "Starbucks" },
    { date: "2026-11-08", type: "expense" as const, amount: 12500, raw_description: "Lider" },
  ];
  assert.deepEqual(porGuardar(estado, alMomento, periodo), []);
  // Sin el período (o a más de 3 días, o fuera del período) no se reconoce: mejor repetido que perdido
  assert.equal(porGuardar(estado, alMomento).length, 2);
  assert.equal(porGuardar(estado, [{ ...alMomento[1], date: "2026-11-14" }], periodo).length, 2);
  assert.equal(porGuardar([{ ...estado[0], date: "2026-11-30" }], [{ ...alMomento[0], date: "2026-12-01" }], periodo).length, 1);
  // Otro monto u otro tipo es otro movimiento
  assert.equal(porGuardar([estado[0]], [{ ...alMomento[0], amount: 3600 }], periodo).length, 1);
  assert.equal(porGuardar([estado[0]], [{ ...alMomento[0], type: "income" }], periodo).length, 1);
});

test("porGuardar: con montos repetidos gana la fecha más cercana y lo que sobra es nuevo", () => {
  const periodo = { desde: "2026-11-01", hasta: "2026-11-30" };
  const a = { date: "2026-11-03", type: "expense" as const, amount: 5000, raw_description: "PANADERIA" };
  const b = { date: "2026-11-05", type: "expense" as const, amount: 5000, raw_description: "FARMACIA" };
  const guardado = { date: "2026-11-05", type: "expense" as const, amount: 5000, raw_description: "Farmacia Centro" };
  assert.deepEqual(porGuardar([a, b], [guardado], periodo), [a]);
  // Dos cafés en el estado y uno anotado al momento: falta uno
  const cafe = { date: "2026-11-03", type: "expense" as const, amount: 3500, raw_description: "STARBUCKS COSTANERA" };
  assert.equal(porGuardar([cafe, { ...cafe }], [{ ...cafe, raw_description: "Starbucks" }], periodo).length, 1);
  // Una cuota no se calza por cercanía: su fecha es el vencimiento
  const cuota = { date: "2026-11-05", type: "expense" as const, amount: 5000, raw_description: "C LIBRERIA SOL", cuota: { n: 1, de: 3 } };
  assert.equal(porGuardar([cuota], [guardado], periodo).length, 1);
});
