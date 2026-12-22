import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { yahooFinance, withTimeout, yahooRequest } from '@/lib/marketData';
import { rateLimit, RATE_LIMIT_MESSAGE } from '@/lib/rateLimit';
import { TICKER_RE } from '@/lib/validation';
import { agruparPorTicker } from '@/lib/posiciones';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

const MAX_ITEMS = 60;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

interface PortfolioRow {
  id: string;
  ticker: string;
  cantidad: number;
  precio_compra: number;
  moneda: 'USD' | 'CLP';
  purchase_date?: string;
}

export async function POST(req: Request) {
  if (!rateLimit(req, 'dividends', 30)) {
    return NextResponse.json({ error: RATE_LIMIT_MESSAGE }, { status: 429 });
  }
  try {
    let portfolio: PortfolioRow[] = [];
    const bodyText = await req.text();
    if (bodyText) {
      const body = JSON.parse(bodyText);
      if (Array.isArray(body.items)) portfolio = body.items;
    }

    if (portfolio.length === 0) {
      const authHeader = req.headers.get('authorization');
      const supabaseClient = createClient(supabaseUrl || '', supabaseKey || '', {
        global: { headers: { Authorization: authHeader || '' } }
      });

      const { data, error } = await supabaseClient
        .from('mi_portafolio')
        .select('*');

      if (error) throw error;
      portfolio = data || [];
    }

    if (portfolio.length === 0) {
      return NextResponse.json([]);
    }
    portfolio = portfolio.filter(i => TICKER_RE.test(String(i?.ticker)) && Number(i?.cantidad) > 0);
    if (portfolio.length > MAX_ITEMS) {
      return NextResponse.json({ error: `Máximo ${MAX_ITEMS} activos por consulta` }, { status: 400 });
    }

    const now = Date.now();
    const oneYearAgo = new Date(now - ONE_YEAR_MS);

    const fechaValida = (f?: string | null) => {
      const d = f ? new Date(f) : null;
      return d && !isNaN(d.getTime()) ? d : null;
    };

    // Varias compras de una misma acción son una sola posición: una consulta a Yahoo y una fila por acción
    const dividendData = await Promise.all(
      agruparPorTicker(portfolio).map(async (pos) => {
        try {
          // Una sola llamada: precio actual + eventos de dividendos reales desde la fecha
          // más antigua que necesitamos (primera compra o 12 meses atrás para el TTM).
          const primera = fechaValida(pos.primeraCompra);
          const period1 = primera && primera < oneYearAgo ? primera : oneYearAgo;

          const chart = await withTimeout(yahooFinance.chart(pos.ticker, { period1, interval: '1mo', events: 'div' }, yahooRequest()), 10000, `Yahoo ${pos.ticker}`);
          const price = chart.meta.regularMarketPrice as number | undefined;
          const dividends = chart.events?.dividends || [];

          // Dividendo anual por acción = suma de lo pagado en los últimos 12 meses (TTM)
          const divRate = dividends
            .filter(d => d.date >= oneYearAgo)
            .reduce((sum, d) => sum + d.amount, 0);
          const divYield = price && price > 0 ? divRate / price : 0;

          // Lo cobrado: cada compra cuenta desde su propia fecha, con su cantidad
          const historicalReceived = pos.lotes.reduce((total, lote) => {
            const compra = fechaValida(lote.purchase_date);
            if (!compra) return total;
            return total + dividends.filter(d => d.date >= compra).reduce((sum, d) => sum + d.amount * Number(lote.cantidad), 0);
          }, 0);

          return {
            id: pos.clave,
            ticker: pos.ticker,
            cantidad: pos.cantidad,
            precio_compra: pos.precioPromedio,
            moneda: pos.moneda,
            dividendYield: divYield,
            personalYield: pos.precioPromedio > 0 ? divRate / pos.precioPromedio : divYield, // Yield on Cost sobre el precio promedio
            dividendRate: divRate,
            projectedAnnualIncome: divRate * pos.cantidad,
            historicalReceived
          };
        } catch (e) {
          console.error(`Error fetching dividends for ${pos.ticker}:`, e);
          return null;
        }
      })
    );

    // Solo los activos que efectivamente pagaron dividendos en los últimos 12 meses
    const payingDividends = dividendData.filter((d): d is NonNullable<typeof d> => d !== null && d.dividendRate > 0);
    payingDividends.sort((a, b) => b.projectedAnnualIncome - a.projectedAnnualIncome);

    return NextResponse.json(payingDividends);

  } catch (err: unknown) {
    console.error('API Dividends Error:', err);
    return NextResponse.json({ error: 'No se pudieron calcular los dividendos en este momento.' }, { status: 500 });
  }
}
