// Cada compra se guarda por separado (su fecha, cantidad y precio), porque el resultado y el dólar se miden
// desde el día de cada una. Para mostrar la cartera, las compras de una misma acción se juntan en una posición.

export interface Lote {
  ticker: string;
  cantidad: number;
  precio_compra: number;
  moneda: 'USD' | 'CLP';
  purchase_date?: string | null;
}

export interface Posicion<T extends Lote = Lote> {
  /** Ticker y moneda: identifica la fila en pantalla */
  clave: string;
  ticker: string;
  moneda: 'USD' | 'CLP';
  /** Suma de las cantidades de todas las compras */
  cantidad: number;
  /** Lo pagado en total, en la moneda de la acción */
  costo: number;
  /** Precio promedio ponderado por cantidad */
  precioPromedio: number;
  /** Fecha de la compra más antigua, o null si ninguna tiene fecha */
  primeraCompra: string | null;
  /** Las compras, de la más antigua a la más nueva (las sin fecha al final) */
  lotes: T[];
}

/** Junta las compras de una misma acción. Respeta el orden en que aparece cada acción por primera vez. */
export function agruparPorTicker<T extends Lote>(items: T[]): Posicion<T>[] {
  const grupos = new Map<string, Posicion<T>>();
  for (const item of items) {
    const cantidad = Number(item.cantidad) || 0;
    const precio = Number(item.precio_compra) || 0;
    const clave = `${item.ticker}|${item.moneda}`;
    const p = grupos.get(clave) ?? {
      clave, ticker: item.ticker, moneda: item.moneda, cantidad: 0, costo: 0, precioPromedio: 0, primeraCompra: null, lotes: [],
    };
    p.cantidad += cantidad;
    p.costo += cantidad * precio;
    p.lotes.push(item);
    grupos.set(clave, p);
  }
  for (const p of grupos.values()) {
    p.lotes.sort((a, b) => (a.purchase_date || '9999').localeCompare(b.purchase_date || '9999'));
    p.primeraCompra = p.lotes.find(l => l.purchase_date)?.purchase_date ?? null;
    p.precioPromedio = p.cantidad > 0 ? p.costo / p.cantidad : 0;
  }
  return [...grupos.values()];
}
