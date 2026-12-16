import { useState } from "react";
import {
  type Statement,
  type Instrument,
  type History,
  dcf,
  base,
  ratios,
  ratio,
  type Inputs,
} from "@/lib/terminal/model";
import { Box, Grid, Help, Field, Kpi, Chart, fmt, pct } from "./ui";
const labels = {
  sales: "Ingresos",
  gross: "Utilidad bruta",
  ebit: "EBIT",
  pretax: "Resultado antes de impuestos",
  tax: "Impuestos",
  income: "Utilidad neta",
  assets: "Activos",
  current: "Activo corriente",
  cash: "Caja",
  liabilities: "Pasivos",
  payable: "Pasivo corriente",
  short: "Deuda LP corriente",
  long: "Deuda no corriente",
  paper: "Papel comercial",
  equity: "Patrimonio",
  shares: "Acciones (millones)",
  cfo: "Flujo operativo",
  cfi: "Flujo de inversión",
  cff: "Flujo de financiación",
  capex: "CAPEX",
  da: "Depreciación y amortización",
};
export const fields = Object.keys(labels) as (keyof typeof labels)[];
export function Des({ co, hist }: { co: Instrument; hist?: History }) {
  const [days, set] = useState(252);
  const points = hist?.prices.slice(-days) ?? [],
    last = points.at(-1),
    r = last && points.length > 1 ? last[1] / points[0][1] - 1 : null;
  return (
    <>
      <div className="metrics">
        <Kpi
          name="Precio"
          value={fmt(last?.[1])}
          hint={last?.[0] ?? "Sin cierre"}
        />
        <Kpi
          name="Retorno"
          value={pct(r)}
          sign={r ?? 0}
          hint="Precio · período visible"
        />
        <Kpi
          name="Capitalización"
          value={co.cap ? fmt(co.cap / 1e6, 0) : "—"}
          hint={"Millones " + co.currency}
        />
        <Kpi name="P/E" value={fmt(co.pe)} hint="Trailing · veces" />
        <Kpi name="ROE" value={pct(co.roe)} hint="Proveedor · TTM" />
      </div>
      <Box
        title="Historial de cierres"
        note={
          <>
            {[21, 63, 252, 800].map((x, i) => (
              <button key={x} aria-pressed={days === x} onClick={() => set(x)}>
                {["1M", "3M", "1A", "Máx"][i]}
              </button>
            ))}
          </>
        }
      >
        <Chart
          values={points.map((x) => x[1])}
          dates={points.map((x) => x[0])}
          unit={co.currency}
        />
      </Box>
      <Box title="Perfil del emisor" note={co.kind}>
        <p>
          {co.description ||
            [co.name, co.industry, co.sector, co.market]
              .filter(Boolean)
              .join(" · ")}
        </p>
        <Grid
          headers={["Mercado", "P/B", "EV/EBITDA", "Beta"]}
          rows={[[co.market, co.pb, co.ev, co.beta]]}
        />
        <p>
          Ratios del proveedor al {co.date}. Los campos ausentes se muestran
          como —.
        </p>
      </Box>
    </>
  );
}
export function FA({ years }: { years: Statement[] }) {
  const [mode, set] = useState(0);
  const metrics = years.map((y, i) =>
    ratios(
      y,
      i &&
        Math.abs(
          Date.parse(y.end) - Date.parse(years[i - 1].end) - 365 * 86400000,
        ) <
          25 * 86400000
        ? years[i - 1]
        : undefined,
    ),
  );
  const names = Object.keys(metrics[0] ?? {}) as (keyof ReturnType<
    typeof ratios
  >)[];
  const heads = ["Concepto", ...years.map((y) => y.end)];
  return years.length ? (
    <>
      <div className="tools">
        {["Millones USD", "Horizontal · Δ anual", "Vertical · estructura"].map(
          (t, i) => (
            <button key={t} aria-pressed={mode === i} onClick={() => set(i)}>
              {t}
            </button>
          ),
        )}
        <small>
          Vertical sobre activos para balance y ventas para resultados y flujos.
          Δ sobre |base|.
        </small>
      </div>
      {[
        "Resultados / Income statement",
        "Balance / Balance sheet",
        "Flujos / Cash flow",
      ].map((title, j) => (
        <Box key={title} title={title} wide note={mode ? "%" : "USD MM"}>
          <Grid
            headers={heads}
            rows={fields.slice([0, 6, 16][j], [6, 16, 21][j]).map((k) => [
              labels[k],
              ...years.map((y, i) => {
                const v = y[k],
                  prev =
                    i &&
                    Math.abs(
                      Date.parse(y.end) -
                        Date.parse(years[i - 1].end) -
                        365 * 86400000,
                    ) <
                      25 * 86400000
                      ? years[i - 1]?.[k]
                      : undefined;
                if (v == null) return null;
                return !mode
                  ? v
                  : mode === 1
                    ? prev
                      ? (v - prev) / Math.abs(prev)
                      : null
                    : k === "shares"
                      ? null
                      : ratio(v, j === 1 ? y.assets : y.sales);
              }),
            ])}
            render={(v, j) =>
              !j ? (
                <>
                  {v}
                  <Help id={String(v)} />
                </>
              ) : typeof v === "number" ? (
                mode ? (
                  pct(v)
                ) : (
                  fmt(v, 1)
                )
              ) : (
                "—"
              )
            }
          />
        </Box>
      ))}
      <Box
        wide
        title="Ratios y generación de caja"
        note="ROIC excluye caja · deuda LP y papel comercial disponible"
      >
        <Grid
          headers={heads}
          rows={names.map((k) => [k, ...metrics.map((x) => x[k])])}
          render={(v, j, i) =>
            !j ? (
              <>
                {v}
                <Help id={String(v)} />
              </>
            ) : typeof v === "number" ? (
              ["FCF", "Liquidez"].includes(names[i]) ? (
                fmt(v)
              ) : (
                pct(v)
              )
            ) : (
              "—"
            )
          }
        />
        <p>
          Última presentación considerada por ejercicio ·{" "}
          {years.map((y) => y.filed).join(" / ")}. Las revisiones posteriores
          impiden usar estas cifras como datos históricos disponibles en tiempo
          real.
        </p>
      </Box>
    </>
  ) : (
    <Box title="Sin estados anuales" wide>
      <p>
        Selecciona AAPL, MSFT, JPM, NVDA o GOOGL, o importa estados en USD. No
        se rellenan cifras ausentes.
      </p>
    </Box>
  );
}
const titles: Record<keyof Inputs, string> = {
  ventas: "Ventas iniciales",
  crecimiento: "Crecimiento %",
  margen: "Margen EBIT %",
  tasa: "Impuesto %",
  capex: "CAPEX / ventas %",
  da: "D&A / ventas %",
  ct: "CT / Δ ventas %",
  rf: "Libre de riesgo %",
  prima: "Prima mercado %",
  beta: "Beta",
  kd: "Costo deuda %",
  peso: "Deuda / valor %",
  g: "Perpetuidad %",
  deuda: "Deuda inicial",
  caja: "Caja",
  acciones: "Acciones MM",
  neta: "Deuda neta nueva / año",
};
function estimate(a: Inputs) {
  try {
    return dcf(a);
  } catch {
    return null;
  }
}
export function DCF({ co, y }: { co: Instrument; y?: Statement }) {
  const start: Inputs = {
    ...base,
    ventas: y?.sales ?? NaN,
    margen: 100 * (ratio(y?.ebit, y?.sales) ?? NaN),
    capex: 100 * (ratio(y?.capex, y?.sales) ?? NaN),
    da: 100 * (ratio(y?.da, y?.sales) ?? NaN),
    deuda: (y?.short ?? NaN) + (y?.long ?? NaN) + (y?.paper ?? 0),
    caja: y?.cash ?? NaN,
    acciones: y?.shares ?? NaN,
    beta: co.beta ?? NaN,
  };
  const [a, set] = useState(start),
    [scenario, choose] = useState(0),
    [demo, example] = useState(false);
  const missing = (Object.keys(a) as (keyof Inputs)[]).filter(
    (k) => !Number.isFinite(a[k]),
  );
  const fund =
    /^(ETF|MUTUALFUND)$/.test(co.kind) || co.symbol.startsWith("CFI");
  const financial = /financ|bank|seguro|insurance/i.test(
    [co.sector, co.industry].join(" "),
  );
  const [kind, select] = useState(
    financial ? "bank" : co.kind === "EQUITY" && co.sector ? "op" : "",
  );
  const current = {
    ...a,
    crecimiento: a.crecimiento + scenario * 2,
    margen: a.margen + scenario,
  };
  const m = estimate(current);
  let msg = "";
  if (!m)
    try {
      dcf(current);
    } catch (e) {
      msg = (e as Error).message;
    }
  const keys = [
    "sales",
    "ebit",
    "da",
    "capex",
    "ct",
    "fcff",
    "fcfe",
    "actual",
  ] as const;
  return (
    <>
      <div className="tools">
        <select
          aria-label="Tipo de empresa"
          value={kind}
          disabled={financial || fund}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">Elegir tipo</option>
          <option value="op">Empresa operativa</option>
          <option value="bank">Banco o aseguradora</option>
        </select>
        <small>
          {demo
            ? "EJEMPLO SIMULADO · sin relación con el emisor"
            : (y ? "Base " + y.end : "Sin estados") +
              " · supuestos editables, completa los vacíos"}{" "}
          · USD MM
        </small>
      </div>
      {kind === "op" && !fund ? (
        <>
          <Box
            wide
            title="Supuestos / Drivers"
            note={
              <>
                <button
                  onClick={() => {
                    set(base);
                    choose(0);
                    example(true);
                  }}
                >
                  Ejemplo simulado
                </button>
                <button
                  onClick={() => {
                    set(start);
                    choose(0);
                    example(false);
                  }}
                >
                  Restablecer
                </button>
              </>
            }
          >
            <p>
              Hipótesis iniciales editables · crecimiento, impuesto, capital de
              trabajo, tasa libre de riesgo, prima, costo y peso de deuda,
              perpetuidad y deuda nueva. La deuda inicial incluye deuda de largo
              plazo corriente y no corriente, más papel comercial si consta.
            </p>
            <div className="fields">
              {(Object.keys(titles) as (keyof Inputs)[]).map((k) => (
                <Field
                  key={k}
                  label={titles[k]}
                  value={a[k]}
                  set={(v) => set({ ...a, [k]: v })}
                  step={0.1}
                />
              ))}
            </div>
            <div className="tools">
              {[-1, 0, 1].map((i) => (
                <button
                  key={i}
                  aria-pressed={scenario === i}
                  onClick={() => choose(i)}
                >
                  {["Adverso", "Base", "Favorable"][i + 1]}
                </button>
              ))}
              <small>
                Crecimiento {fmt(current.crecimiento)} % · margen{" "}
                {fmt(current.margen)} %
              </small>
            </div>
          </Box>
          {m ? (
            <>
              <div className="metrics">
                <Kpi name="CAPM" value={pct(m.ke)} />
                <Kpi name="WACC" value={pct(m.wacc)} />
                <Kpi name="Terminal" value={fmt(m.tv)} />
                <Kpi name="EV" value={fmt(m.ev)} />
                <Kpi
                  name="Valor por acción"
                  value={fmt(m.price)}
                  hint="USD · modelo"
                />
              </div>
              <Box title="Proyección anual" note="USD MM">
                <Grid
                  headers={[
                    "Concepto",
                    ...m.rows.map((_, i) => "Año " + (i + 1)),
                  ]}
                  rows={keys.map((k, i) => [
                    [
                      "Ventas",
                      "EBIT",
                      "D&A",
                      "CAPEX",
                      "ΔCT",
                      "FCFF",
                      "FCFE",
                      "VP FCFF",
                    ][i],
                    ...m.rows.map((r) => r[k]),
                  ])}
                  render={(v, j) =>
                    j ? (
                      fmt(Number(v))
                    ) : (
                      <>
                        {v}
                        <Help id={String(v)} />
                      </>
                    )
                  }
                />
              </Box>
              <Box
                title="Sensibilidad · USD por acción"
                note="Filas WACC · columnas g"
              >
                <Grid
                  headers={[
                    "WACC",
                    ...[-1, 0, 1].map((n) => fmt(a.g + n) + " %"),
                  ]}
                  rows={[-2, -1, 0, 1, 2].map((n) => {
                    const w = m.wacc + n / 100;
                    return [
                      pct(w),
                      ...[-1, 0, 1].map((z) => {
                        const g = (a.g + z) / 100;
                        if (g >= w || g <= -1) return null;
                        return (
                          (m.rows.reduce(
                            (s, r, i) => s + r.fcff / (1 + w) ** (i + 1),
                            0,
                          ) +
                            (m.rows[4].fcff * (1 + g)) /
                              (w - g) /
                              (1 + w) ** 5 -
                            a.deuda +
                            a.caja) /
                          a.acciones
                        );
                      }),
                    ];
                  })}
                />
                <p>
                  EV = Σ FCFFₜ / (1 + WACC)ᵗ + TV / (1 + WACC)⁵. Patrimonio = EV
                  − deuda + caja. FCFE informativo, sin doble descuento.
                </p>
              </Box>
              <Box
                wide
                title="Escenarios / Scenarios"
                note="±2 pp de crecimiento y ±1 pp de margen"
              >
                <Grid
                  headers={["Caso", "Valor por acción", "EV"]}
                  rows={[-1, 0, 1].map((n) => {
                    const r = estimate({
                      ...a,
                      crecimiento: a.crecimiento + n * 2,
                      margen: a.margen + n,
                    });
                    return [
                      ["Adverso", "Base", "Favorable"][n + 1],
                      r?.price,
                      r?.ev,
                    ];
                  })}
                />
              </Box>
            </>
          ) : (
            <p role="alert">
              {missing.length
                ? "Faltan datos · " + missing.map((k) => titles[k]).join(", ")
                : msg}
            </p>
          )}
        </>
      ) : (
        <Box wide title="Elegibilidad del modelo">
          <p>
            {kind === "bank"
              ? "Para entidades financieras los depósitos son parte de la operación. El descuento FCFF queda desactivado. Evalúa P/B y ROE en RV y FA."
              : "Confirma que es una empresa operativa. Este modelo no aplica a fondos."}
          </p>
        </Box>
      )}
    </>
  );
}
