import { transform } from "@/lib/terminal/model";
import { useState } from "react";
import { std } from "@/lib/quant";
import {
  series,
  align,
  stats,
  cov,
  ratio,
  frontier,
  simulation,
  backtest,
  bond,
  ytm,
  type History,
  type Instrument,
  type Macro,
} from "@/lib/terminal/model";
import { Box, Grid, Field, Kpi, Chart, fmt, pct } from "./ui";

export function Lab({
  assets,
  bench,
  div,
  risk,
  weights,
  change,
}: {
  assets: [string, History][];
  bench: [string, History];
  div: boolean;
  risk: boolean;
  weights: number[];
  change: (n: number[]) => void;
}) {
  const [rf, set] = useState(4),
    [shock, stress] = useState(-15);
  const all = [...assets, bench],
    names = assets.map((x) => x[0]);
  if (div && all.some((x) => !x[1].checked))
    return (
      <p>
        Faltan dividendos verificados para{" "}
        {all
          .filter((x) => !x[1].checked)
          .map((x) => x[0])
          .join(", ")}
        . Desactiva dividendos para medir solo precio.
      </p>
    );
  const { dates, rs } = align(all.map((x) => series(x[1], div))),
    b = rs.pop()!;
  if (dates.length < 31)
    return <p>Se requieren 31 cierres comunes como mínimo.</p>;
  const sum = weights.reduce((s, x) => s + x, 0),
    valid = sum > 0 && weights.every((x) => x >= 0) && rf > -100;
  const w = weights.map((x) => x / sum),
    r = b.map((_, j) => rs.reduce((s, a, i) => s + w[i] * a[j], 0));
  const m = stats(r, b, rf / 100),
    bm = stats(b, b, rf / 100);
  const frontierRows = valid && !risk ? frontier(rs) : [],
    mc = valid && risk ? simulation(r) : [];
  return (
    <>
      <Box
        wide
        title="Cartera de estudio / Sandbox"
        note={
          "Pesos relativos · " +
          dates.length +
          " cierres comunes · " +
          dates[0] +
          " / " +
          dates.at(-1)
        }
      >
        <div className="fields">
          {names.map((s, i) => (
            <Field
              key={s}
              label={s + " · " + pct(w[i])}
              value={weights[i]}
              set={(n) => change(weights.map((v, j) => (i === j ? n : v)))}
            />
          ))}
          <Field label="Rf anual %" value={rf} set={set} />
        </div>
        <p>
          Pesos normalizados y rebalanceo diario teórico sin costos.{" "}
          {div
            ? "Dividendos reinvertidos en fecha ex, según registros disponibles."
            : "Solo variación de precios."}{" "}
          Referencia en ámbar · {bench[0]}.
        </p>
      </Box>
      {!valid ? (
        <p role="alert">
          Usa pesos positivos o cero, suma mayor que cero y tasa superior a −100
          %.
        </p>
      ) : (
        <>
          <div className="metrics">
            {risk ? (
              <>
                <Kpi name="VaR hist." value={pct(m.varH)} />
                <Kpi name="VaR normal" value={pct(m.varN)} />
                <Kpi name="CVaR" value={pct(m.cvar)} />
                <Kpi name="Drawdown" value={pct(m.dd)} sign={m.dd} />
                <Kpi name="Beta" value={fmt(m.beta)} />
              </>
            ) : (
              <>
                <Kpi name="Retorno" value={pct(m.total)} sign={m.total} />
                <Kpi name="Log" value={fmt(m.log, 4)} />
                <Kpi name="Volatilidad" value={pct(m.vol)} />
                <Kpi name="Sharpe" value={fmt(m.sharpe)} />
                <Kpi name="Sortino" value={fmt(m.sortino)} />
              </>
            )}
          </div>
          <Box
            title="Evolución · base 100"
            note={bench[0] + " " + pct(bm.total)}
          >
            <Chart
              dates={dates}
              values={[100, ...m.curve.map((x) => 100 * x)]}
              other={[100, ...bm.curve.map((x) => 100 * x)]}
            />
          </Box>
          {risk ? (
            <Box
              title="Monte Carlo"
              help="Monte Carlo"
              note="Simulación · 2.000 trayectorias · 252 sesiones"
            >
              <Grid
                headers={["Percentil", "P5", "P50", "P95"]}
                rows={[["Retorno", pct(mc[99]), pct(mc[999]), pct(mc[1899])]]}
              />
              <Field label="Shock uniforme (%)" set={stress} value={shock} />
              <p>
                Por cada 100 invertidos quedarían{" "}
                {shock >= -100 ? fmt(100 + shock) : "—"}. VaR y CVaR diarios al
                95 %. Remuestreo independiente, sin cambios de régimen.
              </p>
            </Box>
          ) : (
            <>
              <Box
                title="Frontera estimada"
                help="Markowitz"
                note="Markowitz · solo largos · media anualizada"
              >
                <FrontierPlot rows={frontierRows} />
                <Grid
                  headers={["Riesgo", "Retorno", ...names]}
                  rows={frontierRows.map((f) => [f.vol, f.ret, ...f.w])}
                  render={(x) => pct(Number(x))}
                />
              </Box>
              {["Covarianza", "Correlación"].map((key, k) => (
                <Box
                  title={key}
                  help={key}
                  key={key}
                  note={k ? "Coeficiente" : "Anualizada × 252"}
                >
                  <Grid
                    headers={["Activo", ...names]}
                    rows={rs.map((a, i) => [
                      names[i],
                      ...rs.map((y) =>
                        k ? ratio(cov(a, y), std(a) * std(y)) : cov(a, y) * 252,
                      ),
                    ])}
                    render={(x, j) => (j ? fmt(x as number, 4) : x)}
                  />
                </Box>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
export function BT({ h, div }: { h: History; div: boolean }) {
  const [n, set] = useState(50),
    [cost, setCost] = useState(10);
  const data = series(h, div),
    p = data.map((x) => x[1]);
  let test;
  try {
    test = backtest(p, n, cost);
  } catch {}
  return (
    <>
      <Box
        title="Tendencia / Moving average"
        help="Backtest"
        wide
        note="Prueba histórica hipotética"
      >
        <div className="fields">
          <Field label="Media · sesiones" value={n} set={set} step={1} />
          <Field label="Costo por lado · pb" value={cost} set={setCost} />
        </div>
        {div && !h.checked ? (
          <p>Sin cobertura de dividendos. Usa solo precios.</p>
        ) : test ? (
          <>
            <Chart
              dates={data.map((x) => x[0])}
              values={test.curve.map((x) => 100 * x)}
              other={p.map((x) => x * 100)}
            />
            <p>
              Estrategia {pct(test.curve.at(-1)! - 1)} · Comprar y mantener sin
              costos {pct(p.at(-1)! - 1)} · {test.trades} cambios de posición.
            </p>
          </>
        ) : (
          <p>Revisa el plazo, la muestra y los costos.</p>
        )}
        <p>
          Se entra si el índice de riqueza de ayer supera su media y se sale en
          caso contrario, al cierre siguiente. Efectivo sin interés. Sin
          liquidación final. Elegir instrumentos actuales introduce sesgo de
          supervivencia. No incluye impuestos ni deslizamiento adicional.
        </p>
      </Box>
    </>
  );
}
export function YAS() {
  const [a, set] = useState({
    Nominal: 100,
    "Cupón %": 5,
    "Tasa %": 6,
    Años: 5,
    Frecuencia: 2,
    "Precio observado": 98,
    "Shock pb": 100,
  });
  let content;
  try {
    if (
      !Object.values(a).every(Number.isFinite) ||
      ![1, 2, 4, 12].includes(a.Frecuencia)
    )
      throw Error("Usa pagos anuales, semestrales, trimestrales o mensuales.");
    const calc = (n: number) =>
      bond(a.Nominal, a["Cupón %"] / 100, n / 100, a.Años, a.Frecuencia);
    const b = calc(a["Tasa %"]),
      move = a["Shock pb"] / 10000;
    const rate = ytm(
      a["Precio observado"],
      a.Nominal,
      a["Cupón %"] / 100,
      a.Años,
      a.Frecuencia,
    );
    const scenarios = [-0.02, -0.01, 0, move, 0.02].map((x) => {
      const v = calc(a["Tasa %"] + 100 * x).price;
      return [
        x * 10000,
        v,
        pct(v / b.price - 1),
        pct(-b.mod * x + 0.5 * b.conv * x * x),
      ];
    });
    content = { b, rate, scenarios };
  } catch (e) {
    content = (e as Error).message;
  }
  const { b, rate, scenarios } =
    typeof content === "string"
      ? { b: null, rate: null, scenarios: [] }
      : content;
  const output = b ? (
    <>
      <div className="metrics">
        <Kpi name="Precio teórico" value={fmt(b.price)} help="TIR" />
        <Kpi name="TIR" value={pct(rate)} hint="Desde precio observado" />
        <Kpi name="Macaulay" value={fmt(b.mac)} hint="Años" />
        <Kpi name="Modificada" value={fmt(b.mod)} />
        <Kpi name="Convexidad" value={fmt(b.conv)} />
      </div>
      <Box
        wide
        title="Sensibilidad de precio"
        note="Variación exacta frente a aproximación"
      >
        <Grid
          headers={[
            "Cambio pb",
            "Precio",
            "Δ exacta",
            "Δ duración + convexidad",
          ]}
          rows={scenarios}
        />
      </Box>
    </>
  ) : (
    <p role="alert">{String(content)}</p>
  );
  return (
    <>
      <Box
        title="Bono bullet / Fixed income"
        note="Simulación · unidades monetarias · sin cupón corrido"
        wide
      >
        <div className="fields">
          {(Object.keys(a) as (keyof typeof a)[]).map((k) => (
            <Field
              key={k}
              label={k}
              value={a[k]}
              set={(v) => set({ ...a, [k]: v })}
            />
          ))}
        </div>
      </Box>
      {output}
    </>
  );
}
export function Screen({
  list,
  co,
  open,
  rv,
}: {
  list: Instrument[];
  co: Instrument;
  open: (s: string) => void;
  rv: boolean;
}) {
  const [q, set] = useState(""),
    [filters, filter] = useState<Record<string, string>>({});
  const nums = ["P/E máx.", "Cap. mín. MM", "Retorno mín. %", "Beta máx."];
  const data = list.filter(
    (x) =>
      (!rv || (!!co.sector && x.sector === co.sector)) &&
      [x.name, x.symbol, x.industry, x.sector]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (!filters.fx || filters.fx === x.currency) &&
      [
        x.pe,
        x.cap == null ? null : x.cap / 1e6,
        x.ret == null ? null : x.ret * 100,
        x.beta,
      ].every(
        (v, i) =>
          !filters[nums[i]] ||
          (v != null &&
            (i === 1 || i === 2
              ? v >= +filters[nums[i]]
              : v <= +filters[nums[i]])),
      ),
  );
  return (
    <Box
      wide
      title={
        rv
          ? "Comparables · " + (co.sector || "sector desconocido")
          : "Universo / Equity screener"
      }
      note={
        data.length + " instrumentos · capitalización en millones por moneda"
      }
    >
      <div className="fields">
        <label>
          Industria / nombre
          <input value={q} onChange={(e) => set(e.target.value)} />
        </label>
        <label>
          Moneda
          <select
            value={filters.fx ?? ""}
            onChange={(e) => filter({ ...filters, fx: e.target.value })}
          >
            <option value="">Todas</option>
            <option>CLP</option>
            <option>USD</option>
          </select>
        </label>
        {nums.map((k) => (
          <label key={k}>
            {k}
            <input
              type="number"
              value={filters[k] ?? ""}
              onChange={(e) => filter({ ...filters, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {rv && (
        <div className="metrics" style={{ marginBottom: 12 }}>
          {(["pe", "pb", "ev"] as const).map((k, i) => {
            const peers = data
              .filter((x) => x.symbol !== co.symbol && x[k] > 0)
              .map((x) => x[k])
              .sort((a, b) => a - b);
            const n = peers.length,
              mid = n
                ? (peers[Math.floor((n - 1) / 2)] + peers[Math.floor(n / 2)]) /
                  2
                : null;
            const name = ["P/E", "P/B", "EV/EBITDA"][i];
            return (
              <Kpi
                key={k}
                name={name + " · mediana"}
                help={name}
                value={fmt(mid)}
                hint={n + " pares positivos · " + co.symbol + " " + fmt(co[k])}
              />
            );
          })}
        </div>
      )}
      <Grid
        headers={[
          "Símbolo",
          "Industria",
          "Divisa",
          "Capitalización",
          "P/E",
          "P/B",
          "EV/EBITDA",
          "ROE",
          "Retorno",
          "Beta",
          "Fecha",
        ]}
        rows={data.map((x) => [
          x.symbol,
          x.industry,
          x.currency,
          x.cap ? x.cap / 1e6 : null,
          x.pe,
          x.pb,
          x.ev,
          x.roe,
          x.ret,
          x.beta,
          x.date,
        ])}
        render={(x, j) =>
          typeof x === "number"
            ? [7, 8].includes(j)
              ? pct(x)
              : fmt(x)
            : (x ?? "—")
        }
        click={(i) => open(data[i].symbol)}
      />
      <p>
        Retorno de precio a 52 semanas y beta del proveedor. Revisa moneda y
        normas contables antes de comparar múltiplos. Selecciona un símbolo para
        abrir su ficha.
      </p>
    </Box>
  );
}
export function Economy({ data }: { data: Macro[] }) {
  const [key, set] = useState("Dólar observado"),
    [compare, setC] = useState(""),
    [mode, change] = useState("");
  const names = [...new Set(data.map((x) => x.name))].sort();
  const get = (s: string) =>
    data
      .filter((x) => x.name === s)
      .sort((a, b) => a.date.localeCompare(b.date));
  function selectSeries(name: string) {
    set(name);
    setC("");
    change("");
  }
  const chile = [
    "Dólar observado",
    "Cobre",
    "TPM",
    "UF",
    "IPC mensual",
    "IMACEC interanual",
    "PIB real Chile",
    "Desempleo Chile · INE",
  ];
  const a = get(key),
    b = get(compare),
    points = transform(a, mode),
    map = new Map(transform(b, mode).map((x) => [x.date, x.value]));
  const withB =
    compare &&
    a.length &&
    b.length &&
    a[0].unit === b[0].unit &&
    a[0].freq === b[0].freq;
  const rows = withB ? points.filter((x) => map.has(x.date)) : points;
  const tenors = [
    "1 Mo",
    "3 Mo",
    "6 Mo",
    "1 Yr",
    "2 Yr",
    "5 Yr",
    "10 Yr",
    "20 Yr",
    "30 Yr",
  ];
  const date = get("UST 10 Yr").at(-1)?.date;
  const curve = tenors
    .map((t) => get("UST " + t).find((x) => x.date === date))
    .filter((x): x is Macro => !!x);
  return (
    <>
      <Box
        wide
        title="Chile · Banco Central"
        note="Último período disponible · selecciona una serie"
      >
        <div className="cl-series">
          {chile.map((n) => {
            const serie = get(n),
              v = serie.at(-1);
            return (
              <button
                key={n}
                disabled={!v}
                aria-pressed={key === n}
                onClick={() => selectSeries(n)}
              >
                <span>{n}</span>
                <b>{v ? fmt(v.value) : "—"}</b>
                <small>{v ? v.unit + " · " + v.date : "Sin datos"}</small>
              </button>
            );
          })}
        </div>
        <p>
          El final del mes o trimestre identifica el período medido. El
          calendario de publicación varía entre series.{" "}
          <a
            href="https://si3.bcentral.cl/Indicadoressiete/secure/Indicadoresdiarios.aspx"
            target="_blank"
            rel="noreferrer"
          >
            Ver fuente oficial ↗
          </a>
        </p>
      </Box>
      <Box
        wide
        title={"Comparador · " + key}
        help={chile.includes(key) ? key : "Macro"}
        note="Cambio en puntos porcentuales para tasas · variación relativa para niveles"
      >
        <div className="tools">
          {[key, compare].map((v, i) => (
            <select
              key={i}
              aria-label={i ? "Comparar" : "Serie"}
              value={v}
              onChange={(e) =>
                i ? setC(e.target.value) : selectSeries(e.target.value)
              }
            >
              {!!i && <option value="">Sin comparar</option>}
              {names.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          ))}
          <select
            aria-label="Transformación"
            value={mode}
            onChange={(e) => change(e.target.value)}
          >
            <option value="">Nivel</option>
            <option disabled={["Anual", "Trimestral"].includes(a[0]?.freq)}>
              Mensual
            </option>
            <option>Anual</option>
            <option disabled={a[0]?.freq === "Anual"}>Interanual</option>
          </select>
        </div>
        {compare && !withB ? (
          <p>Comparación omitida por frecuencia o unidad incompatible.</p>
        ) : null}
        {rows.length === 1 ? (
          <p>
            Una observación · {rows[0].date} · {fmt(rows[0].value)}{" "}
            {rows[0].unit}
          </p>
        ) : (
          <Chart
            dates={rows.map((x) => x.date)}
            values={rows.map((x) => x.value)}
            other={withB ? rows.map((x) => map.get(x.date)!) : undefined}
            unit={points[0]?.unit}
          />
        )}
        {!!mode && (
          <p>
            Se usa el último valor de cada período disponible. Anual compara
            cierres de diciembre. Interanual compara el mismo mes del año
            anterior.
          </p>
        )}
        {[a, ...(withB ? [b] : [])].map((r) =>
          r.length ? (
            <p key={r[0].name}>
              {r[0].name} · {r[0].source} · {r[0].unit} · {r[0].freq} · último{" "}
              {r.at(-1)?.date} · consulta {r[0].updated.slice(0, 10)}
            </p>
          ) : null,
        )}
      </Box>
      <Box
        title="Curva soberana / US Treasury"
        help="Curva"
        note={date ? date + " · % anual" : "Sin datos"}
      >
        <Chart
          dates={curve.map((x) => x.name.slice(4))}
          values={curve.map((x) => x.value)}
          unit="%"
        />
      </Box>
      <Box title="Cobertura de series" note="Publicación diferida">
        <Grid
          click={(i) => selectSeries(names[i])}
          headers={[
            "Indicador",
            "Disponible hasta",
            "Unidad",
            "Fuente",
            "Consulta",
          ]}
          rows={names.map((k) => {
            const r = get(k).at(-1);
            return [k, r?.date, r?.unit, r?.source, r?.updated.slice(0, 10)];
          })}
        />
        <p>
          Pulsa el nombre de una serie para analizarla. Los registros anuales no
          permiten inferir variaciones mensuales.
        </p>
      </Box>
    </>
  );
}

function FrontierPlot({ rows }: { rows: ReturnType<typeof frontier> }) {
  const xs = rows.map((x) => x.vol),
    ys = rows.map((x) => x.ret);
  const low = Math.min(...xs),
    bottom = Math.min(...ys);
  const dx = Math.max(...xs) - low,
    dy = Math.max(...ys) - bottom;
  const x = (v: number) => 16 + 368 * (dx ? (v - low) / dx : 0.5);
  const y = (v: number) => 147 - 130 * (dy ? (v - bottom) / dy : 0.5);
  return (
    <div className="termchart">
      <div>
        <span>Retorno esperado ↑</span>
        <b>{pct(Math.max(...ys))}</b>
      </div>
      <svg
        viewBox="0 0 400 160"
        style={{ height: 150 }}
        role="img"
        aria-label="Frontera de riesgo y retorno"
      >
        <path d="M10 5 V151 H395" stroke="#506079" fill="none" />
        <polyline
          points={rows.map((r) => x(r.vol) + "," + y(r.ret)).join(" ")}
          stroke="#53e3ca"
          strokeWidth="2"
          fill="none"
        />
        {rows.map((r, i) => (
          <circle key={i} cx={x(r.vol)} cy={y(r.ret)} r={3} fill="#ffc376">
            <title>
              {pct(r.vol)} / {pct(r.ret)}
            </title>
          </circle>
        ))}
      </svg>
      <footer>
        <span>{pct(low)}</span>
        <span>Volatilidad →</span>
        <span>{pct(Math.max(...xs))}</span>
      </footer>
    </div>
  );
}
