import { useEffect, useState } from 'react';
import type { PortfolioItem } from '../context/PortfolioContext';
import { fetchUsdClp } from '@/lib/fx';
import { valueOn } from '@/lib/quant';

export function useValorCartera(items: PortfolioItem[]) {
    const [livePrices, setLivePrices] = useState<Record<string, number>>({});
    const [observedUsdClp, setObservedUsdClp] = useState<number | null>(null);
    const [globalHistory, setGlobalHistory] = useState<{ date: string; prices: Record<string, number>; fx?: number | null }[]>([]);
    const [sinPrecios, falloPrecios] = useState(false);
    const [sinHistoria, falloHistoria] = useState(false);
    const simbolos = [...new Set(items.map(i=>i.ticker))].sort().join(',');
    // Cada efecto ignora su respuesta si el portafolio cambió mientras esperaba (evita pisar datos nuevos)
    useEffect(() => {
      if (!simbolos) return;
      const controller = new AbortController();
      fetch('/api/portfolio/live?symbols='+encodeURIComponent(simbolos)+'&t='+Date.now(), {signal:controller.signal})
        .then(res => (res.ok ? res.json() : null))
        .then(data => {
          if (controller.signal.aborted) return;
          falloPrecios(!data || !!data.error || !Object.keys(data).length);
          setLivePrices(data && !data.error ? data : {});
        })
        .catch(() => { if (!controller.signal.aborted) { falloPrecios(true); setLivePrices({}); } });
      return () => controller.abort();
    }, [simbolos]);

    useEffect(() => {
      // Dólar observado del día (Banco Central vía mindicador.cl)
      fetchUsdClp().then(rate => { if (rate) setObservedUsdClp(rate); });
    }, []);

    useEffect(() => {
      if (items.length === 0) return;
      const controller = new AbortController();
      fetch('/api/portfolio/history', {
        signal: controller.signal,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: items.map(i => ({ ticker: i.ticker, purchase_date: i.purchase_date || null })) })
      })
        .then(res => (res.ok ? res.json() : null))
        .then((data: { dates: string[]; fx: (number | null)[]; series: Record<string, (number | null)[]> } | null) => {
          if (controller.signal.aborted) return;
          if (!data?.dates?.length) throw Error();
          falloHistoria(false);
          // La ruta responde en columnas (más liviano); aquí se arma una fila por día
          setGlobalHistory(data.dates.map((date, k) => {
            const prices: Record<string, number> = {};
            for (const [ticker, values] of Object.entries(data.series)) {
              if (values[k] !== null) prices[ticker] = values[k] as number;
            }
            return { date, prices, fx: data.fx[k] };
          }));
        })
        .catch(() => { if (!controller.signal.aborted) { falloHistoria(true); setGlobalHistory([]); } });
      return () => controller.abort();
    }, [items]);

    // Dólar de hoy: el observado del Banco Central o, si no responde, el último del historial
    const lastHistoryDay = globalHistory[globalHistory.length - 1];
    const usdClpRate = observedUsdClp ?? lastHistoryDay?.fx ?? 950;
    // Precio actual: el en vivo o, si Yahoo no lo trae, el último cierre conocido (nunca el costo)
    const currentPriceOf = (ticker: string): number | undefined => livePrices[ticker] ?? lastHistoryDay?.prices[ticker];
  const fxSeries = new Map<string, number>();
  globalHistory.forEach(d => { if (d.fx) fxSeries.set(d.date, d.fx); });
  const fxDates = [...fxSeries.keys()];
  const fxOn = (date?: string | null) => (date ? valueOn(fxSeries, fxDates, date) : undefined) ?? usdClpRate;
  const toCLP = (value: number, currency: string, date?: string | null) =>
    currency === 'CLP' ? value : value * (date === undefined ? usdClpRate : fxOn(date));

  const conDolar = items.some(i => i.moneda === 'USD');
  const precios = items.every(i => (currentPriceOf(i.ticker) ?? 0) > 0);
  const disponible = precios && (!conDolar || !!(observedUsdClp ?? lastHistoryDay?.fx));
  const conCosto = items.every(i => i.precio_compra > 0 && (i.moneda === 'CLP' ||
    (i.purchase_date && valueOn(fxSeries, fxDates, i.purchase_date))));
  const valor = disponible ? items.reduce((s,i) => s + toCLP(i.cantidad * currentPriceOf(i.ticker)!,i.moneda),0) : null;
  const costo = conCosto ? items.reduce((s,i) => s + toCLP(i.cantidad * i.precio_compra,i.moneda,i.purchase_date),0) : null;
  return { valor, costo, globalHistory, currentPriceOf, usdClpRate, toCLP, sinHistoria, sinPrecios,
    usaCierre: items.some(i => !livePrices[i.ticker]) };
}
