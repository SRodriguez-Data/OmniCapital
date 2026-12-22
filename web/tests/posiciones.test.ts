// Pruebas de cómo se juntan varias compras de una misma acción en una sola posición.
//   npx tsx --test tests/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agruparPorTicker } from '../src/lib/posiciones';

const compra = (id: string, ticker: string, cantidad: number, precio_compra: number, purchase_date: string | null, moneda: 'USD' | 'CLP' = 'CLP') =>
  ({ id, ticker, cantidad, precio_compra, moneda, purchase_date });

test('dos compras de Banco de Chile quedan como una posición con precio promedio ponderado', () => {
  const [chile, ...resto] = agruparPorTicker([
    compra('b', 'CHILE.SN', 500, 191, '2026-12-03'),
    compra('a', 'CHILE.SN', 3414, 151.954599, '2025-08-07'),
  ]);
  assert.equal(resto.length, 0);
  assert.equal(chile.ticker, 'CHILE.SN');
  assert.equal(chile.cantidad, 3914);
  assert.ok(Math.abs(chile.costo - (500 * 191 + 3414 * 151.954599)) < 1e-6);
  assert.ok(Math.abs(chile.precioPromedio - chile.costo / 3914) < 1e-9);
  assert.equal(chile.primeraCompra, '2025-08-07');
  assert.deepEqual(chile.lotes.map(l => l.id), ['a', 'b'], 'las compras van de la más antigua a la más nueva');
});

test('acciones distintas siguen separadas y se respeta el orden en que aparecen', () => {
  const posiciones = agruparPorTicker([
    compra('1', 'VOO', 0.1074, 691.83, '2026-11-13', 'USD'),
    compra('2', 'CHILE.SN', 500, 191, '2026-12-03'),
    compra('3', 'VOO', 0.36885431, 560.926074, '2025-01-21', 'USD'),
  ]);
  assert.deepEqual(posiciones.map(p => [p.ticker, p.lotes.length]), [['VOO', 2], ['CHILE.SN', 1]]);
  assert.ok(Math.abs(posiciones[0].cantidad - 0.47625431) < 1e-9);
});

test('una compra sin fecha no tapa la fecha de las otras', () => {
  const [p] = agruparPorTicker([compra('x', 'SQM-B.SN', 10, 40000, null), compra('y', 'SQM-B.SN', 5, 42000, '2026-03-01')]);
  assert.equal(p.primeraCompra, '2026-03-01');
  assert.deepEqual(p.lotes.map(l => l.id), ['y', 'x']);
});

test('una misma sigla en otra moneda no se mezcla', () => {
  const posiciones = agruparPorTicker([compra('1', 'ABC', 1, 10, '2026-01-01', 'USD'), compra('2', 'ABC', 1, 9000, '2026-01-01', 'CLP')]);
  assert.equal(posiciones.length, 2);
});
