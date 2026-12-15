import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Landmark,
  ListChecks,
  Wallet,
  ArrowRight,
} from "lucide-react";
import { desplazar, panel } from "@/lib/finanzas/panel";
import type { Movimiento, Categoria, Cuenta } from "@/lib/finanzas/motor";
import { hoy } from "@/lib/finanzas/cartola";

const meses =
  "Enero Febrero Marzo Abril Mayo Junio Julio Agosto Septiembre Octubre Noviembre Diciembre".split(
    " ",
  );
export const nombreMes = (s: string) =>
  meses[Number(s.slice(5)) - 1] + " " + s.slice(0, 4);
export const pesos = (n: number) =>
  (n < 0 ? "−" : "") +
  Math.abs(n).toLocaleString("es-CL", { style: "currency", currency: "CLP" });
const tonos = [
  "#0eaa88",
  "#6385e7",
  "#eaa448",
  "#ab81dc",
  "#e77482",
  "#32a4c4",
  "#8aa95e",
  "#aa7a64",
  "#53979a",
  "#d564b1",
  "#355bc0",
  "#b37232",
  "#9b9264",
  "#e6705f",
  "#5c65a1",
  "#85bccc",
];
export function Periodo({
  mes,
  cambiar,
  desde,
  historial,
}: {
  mes: string;
  cambiar: (s: string) => void;
  desde: string;
  historial: boolean;
}) {
  const ahora = hoy().slice(0, 7);
  const fin = mes > ahora ? mes : ahora;
  const opciones = [fin];
  while (opciones[opciones.length - 1] > desde && opciones.length < 1200)
    opciones.push(desplazar(opciones[opciones.length - 1], -1));
  return (
    <div className="month-step">
      <button
        aria-label="Mes anterior"
        disabled={!mes || mes <= desde}
        onClick={() => cambiar(desplazar(mes, -1))}
      >
        <ChevronLeft size={18} />
      </button>
      <div>
        <CalendarDays size={16} />
        {mes ? nombreMes(mes) : "Todo el historial"}
        <ChevronDown size={15} />
        <select
          aria-label="Mes"
          value={mes}
          onChange={(e) => cambiar(e.target.value)}
        >
          {historial && <option value="">Todo el historial</option>}
          {opciones.map((p) => (
            <option key={p} value={p}>
              {nombreMes(p)}
            </option>
          ))}
        </select>
      </div>
      <button
        aria-label="Mes siguiente"
        disabled={!mes || mes >= fin}
        onClick={() => cambiar(desplazar(mes, 1))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
}

export type Filtro = {
  tipo?: string;
  cat?: string;
  cuenta?: string;
  pendientes?: boolean;
  id?: string;
};
type Props = {
  desde: string;
  rows: Movimiento[];
  cats: Categoria[];
  cuentas: Cuenta[];
  mes: string;
  banco: string;
  cambiar: (s: string) => void;
  ver: (f: Filtro) => void;
};
export function PanelMensual({
  desde,
  rows,
  cats,
  cuentas,
  mes,
  banco,
  cambiar,
  ver,
}: Props) {
  const interna = cats.find((c) => c.code === "internal")?.id;
  const p = panel(rows, mes, banco, interna);
  const { actual: a, anterior: b } = p;
  const max = Math.max(1, ...p.serie.flatMap((s) => [s.gastos, s.ingresos]));
  const color = (i: number) =>
    tonos[i] ?? "hsl(" + ((i * 137) % 360) + " 55% 55%)";
  const totales = p.categorias.map((g) => g.total);
  const arcos = totales.map((n, i) => {
    const inicio =
      (totales.slice(0, i).reduce((acc, v) => acc + v, 0) * 100) / a.gastos;
    return (
      color(i) + " " + inicio + "% " + (inicio + (n * 100) / a.gastos) + "%"
    );
  });
  return (
    <div className="ledger-grid">
      <article className="ledger-hero">
        <div className="line-title">
          <span>Balance del mes</span>
          <span className="currency">CLP</span>
        </div>
        <strong>{pesos(a.neto)}</strong>
        <div className="comparison">
          {!a.cantidad
            ? "Sin movimientos externos"
            : b.cantidad
              ? (a.neto > b.neto ? "+" : "") +
                pesos(a.neto - b.neto) +
                " frente a " +
                nombreMes(b.periodo).toLowerCase()
              : "Sin datos del mes anterior"}
        </div>
        <div className="ledger-split">
          {[true, false].map((entrada) => (
            <button
              key={String(entrada)}
              onClick={() => ver({ tipo: entrada ? "entradas" : "salidas" })}
            >
              <span>
                {entrada ? (
                  <ArrowDownLeft size={17} />
                ) : (
                  <ArrowUpRight size={17} />
                )}
                {entrada ? "Entradas" : "Salidas"}
              </span>
              <b>{pesos(entrada ? a.ingresos : a.gastos)}</b>
            </button>
          ))}
        </div>
      </article>
      <article className="trend">
        <div className="line-title">
          <h3>Flujo mensual</h3>
          <small>6 meses</small>
        </div>
        <div className="keys">
          <span>Entradas</span>
          <span>Salidas</span>
        </div>
        {!p.serie.some((s) => s.cantidad) && (
          <small>Sin movimientos externos en estos meses.</small>
        )}
        <div className="columns">
          {p.serie.map((s) => (
            <button
              key={s.periodo}
              disabled={s.periodo < desde}
              aria-pressed={s.periodo === mes}
              aria-label={
                nombreMes(s.periodo) +
                ", entradas " +
                pesos(s.ingresos) +
                ", salidas " +
                pesos(s.gastos)
              }
              title={
                nombreMes(s.periodo) +
                " · " +
                pesos(s.ingresos) +
                " / " +
                pesos(s.gastos)
              }
              onClick={() => cambiar(s.periodo)}
            >
              <span>
                {[s.ingresos, s.gastos].map((n, i) => (
                  <i
                    key={i}
                    style={{
                      height: n ? Math.max(3, (n * 100) / max) + "%" : 0,
                    }}
                  />
                ))}
              </span>
              <b>{nombreMes(s.periodo).slice(0, 3)}</b>
            </button>
          ))}
        </div>
      </article>
      <article className="breakdown">
        <div className="line-title">
          <h3>Salidas por categoría</h3>
          <button onClick={() => ver({ tipo: "salidas" })}>Ver todas</button>
        </div>
        {a.gastos ? (
          <div className="donut-grid">
            <div
              className="donut"
              style={{ background: "conic-gradient(" + arcos.join(",") + ")" }}
              aria-hidden="true"
            >
              <div>
                <small>Salidas</small>
                <b>{pesos(a.gastos)}</b>
              </div>
            </div>
            <div>
              {p.categorias.map((g, i) => (
                <button
                  className="legend-item"
                  key={g.id}
                  onClick={() => ver({ cat: g.id, tipo: "salidas" })}
                >
                  <i style={{ background: color(i) }} />
                  <span>
                    {cats.find((c) => c.id === g.id)?.name ?? "Sin categoría"}
                  </span>
                  <small>
                    {(g.total * 100) / a.gastos < 1
                      ? "<1"
                      : Math.round((g.total * 100) / a.gastos)}
                    %
                  </small>
                  <b>{pesos(g.total)}</b>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <p>No hay salidas registradas en este período.</p>
        )}
      </article>
      <article className="instruments">
        <h3>¿De dónde salió el dinero?</h3>
        {p.cuentas.map((g, i) => {
          const item = cuentas.find((c) => c.id === g.id);
          const Icon =
            item?.type === "Crédito" || item?.type === "Débito"
              ? CreditCard
              : item?.type === "Billetera"
                ? Wallet
                : Landmark;
          return (
            <button
              key={g.id}
              className="account-line"
              onClick={() => ver({ cuenta: g.id, tipo: "salidas" })}
            >
              <span className="account-icon">
                <Icon size={18} />
              </span>
              <span>
                <span className="line-title">
                  <b>{item?.name}</b>
                  <b>{pesos(g.total)}</b>
                </span>
                <small>
                  {item?.type} · {g.cantidad}{" "}
                  {g.cantidad === 1 ? "salida" : "salidas"}
                </small>
                <span className="rail">
                  <i
                    style={{
                      width: (g.total * 100) / a.gastos + "%",
                      background: color(i),
                    }}
                  />
                </span>
              </span>
            </button>
          );
        })}
        {!p.cuentas.length && <p>Sin cargos en las cuentas seleccionadas.</p>}
        <small>
          Las salidas incluyen gastos y transferencias enviadas. Se excluyen los
          traspasos propios del balance y los gráficos.
        </small>
      </article>
      <button className="review-link" onClick={() => ver({ pendientes: true })}>
        <ListChecks size={23} />
        <span>
          <b>
            {p.pendientes ? p.pendientes + " por clasificar" : "Todo revisado"}
          </b>
          <small>
            {p.mensuales.length} movimientos en {nombreMes(mes).toLowerCase()} ·{" "}
            {p.internos} internos
          </small>
        </span>
        <ChevronRight size={18} />
      </button>
      <article className="recent">
        <div className="line-title">
          <h3>Últimos movimientos</h3>
          <button onClick={() => ver({})}>
            Ver todos <ArrowRight size={15} />
          </button>
        </div>
        {p.mensuales.slice(0, 5).map((x) => (
          <button
            className="recent-row"
            key={x.id}
            onClick={() => ver({ id: x.id })}
          >
            <span>
              <b>{x.merchant_name}</b>
              <small>
                {x.date.slice(8)} {nombreMes(mes).slice(0, 3).toLowerCase()} ·{" "}
                {cuentas.find((c) => c.id === x.account_id)?.name} ·{" "}
                {cats.find((c) => c.id === x.category_id)?.name}
              </small>
            </span>
            <b className={x.type === "income" ? "positive" : ""}>
              {x.type === "income" ? "+" : "−"}
              {pesos(x.amount)}
            </b>
          </button>
        ))}
        {!p.mensuales.length && (
          <p>Este mes aún no tiene movimientos registrados.</p>
        )}
      </article>
    </div>
  );
}
