import { useState, useRef, type ReactNode } from "react";
import { guide } from "@/lib/terminal/guide";
import { CircleHelp, ArrowDownUp } from "lucide-react";
export const fmt = (n?: number | null, d = 2) =>
  n == null || !Number.isFinite(n)
    ? "—"
    : n.toLocaleString("es-CL", {
        maximumFractionDigits: d,
        minimumFractionDigits: d,
      });
export const pct = (n?: number | null) =>
  n == null || !Number.isFinite(n) ? "—" : fmt(n * 100) + " %";
export const tone = (v: number) => (v < 0 ? "loss" : v > 0 ? "gain" : "");
export function Help({ id }: { id: string }) {
  const ref = useRef<HTMLDialogElement>(null),
    data = guide[id];
  if (!data) return null;
  return (
    <>
      <button
        className="ask"
        title={"Aprender · " + id}
        aria-label={"Aprender " + id}
        onClick={() => ref.current?.showModal()}
      >
        <CircleHelp size={14} />
      </button>
      <dialog
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) ref.current?.close();
        }}
      >
        <div>
          <button className="close" onClick={() => ref.current?.close()}>
            Cerrar · Esc
          </button>
          <small>ACADEMIA / {id}</small>
          <h2>{data[0]}</h2>
          {data.slice(1).map((t, i) => (
            <section key={t}>
              <b>
                {
                  [
                    "Interpretación",
                    "Fórmula",
                    "Ejemplo",
                    "Error frecuente",
                    "Entrevista",
                  ][i]
                }
              </b>
              <p>{t}</p>
            </section>
          ))}
        </div>
      </dialog>
    </>
  );
}
export function Box({
  title,
  note,
  children,
  wide = false,
  help,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  help?: string;
}) {
  return (
    <section className={"box" + (wide ? " wide" : "")}>
      <header>
        <h3>
          {title}
          {help && <Help id={help} />}
        </h3>
        <small>{note}</small>
      </header>
      {children}
    </section>
  );
}
export function Kpi({
  name,
  value,
  hint,
  sign = 0,
  help,
}: {
  name: string;
  value: ReactNode;
  hint?: ReactNode;
  sign?: number;
  help?: string;
}) {
  return (
    <div className="kpi">
      <label>
        {name}
        <Help id={help ?? name} />
      </label>
      <strong className={tone(sign)}>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}
type Cell = string | number | undefined | null;
export function Grid({
  headers,
  rows,
  render,
  click,
}: {
  headers: string[];
  rows: Cell[][];
  render?: (x: Cell, j: number, i: number) => ReactNode;
  click?: (i: number) => void;
}) {
  const [sort, set] = useState<[number, number]>([-1, 1]),
    [col, dir] = sort;
  const list = rows.map((r, i) => ({ r, i }));
  if (col >= 0)
    list.sort((a, b) => {
      const x = a.r[col],
        y = b.r[col];
      return x == null
        ? 1
        : y == null
          ? -1
          : dir *
            (typeof x === "number" && typeof y === "number"
              ? x - y
              : String(x).localeCompare(String(y)));
    });
  return (
    <div className="gridwrap">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>
                <button onClick={() => set([i, col === i ? -dir : 1])}>
                  {h}{" "}
                  {i === col ? (
                    dir === 1 ? (
                      "↑"
                    ) : (
                      "↓"
                    )
                  ) : (
                    <ArrowDownUp size={10} />
                  )}
                </button>
                <Help id={h} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map(({ i, r }) => (
            <tr key={i}>
              {r.map((x, j) => (
                <td key={j}>
                  {click && j === 0 ? (
                    <button className="accent" onClick={() => click(i)}>
                      {x}
                    </button>
                  ) : render ? (
                    render(x, j, i)
                  ) : typeof x === "number" ? (
                    fmt(x)
                  ) : (
                    (x ?? "—")
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p>Sin observaciones para esta selección.</p>}
    </div>
  );
}
export function Field({
  label,
  value,
  set,
  step = 0.5,
}: {
  label: string;
  value: number;
  set: (x: number) => void;
  step?: number;
}) {
  return (
    <label className="num">
      {label}
      <input
        type="number"
        step={step}
        value={Number.isFinite(value) ? Number(value.toFixed(6)) : ""}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  );
}
export function Chart({
  dates,
  values,
  other,
  unit = "",
}: {
  dates: string[];
  values: number[];
  other?: number[];
  unit?: string;
}) {
  const [active, set] = useState<number | null>(null);
  if (values.length < 2) return <p>Serie insuficiente para graficar.</p>;
  const all = values.concat(other ?? []),
    lo = Math.min(...all),
    hi = Math.max(...all),
    span = hi - lo || 1;
  const x = (i: number) => (i * 700) / (values.length - 1),
    y = (v: number) => 191 - ((v - lo) * 170) / span;
  const line = (arr: number[]) =>
    arr
      .map((v, i) => (i ? "L" : "M") + x(i).toFixed(2) + " " + y(v).toFixed(2))
      .join(" ");
  const idx = Math.min(active ?? values.length - 1, values.length - 1);
  return (
    <div
      className="termchart"
      tabIndex={0}
      role="slider"
      aria-label="Explorar serie"
      aria-valuenow={idx}
      aria-valuemin={0}
      aria-valuemax={values.length - 1}
      aria-valuetext={dates[idx] + " " + fmt(values[idx])}
      onKeyDown={(e) => {
        if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          e.preventDefault();
          set(
            Math.max(
              0,
              Math.min(
                values.length - 1,
                idx + (e.key === "ArrowLeft" ? -1 : 1),
              ),
            ),
          );
        }
      }}
    >
      <div>
        <span>{dates[idx]}</span>
        <b>
          {fmt(values[idx])} {unit}
        </b>
        {other && <em>{fmt(other[idx])}</em>}
      </div>
      <svg
        viewBox="0 0 700 205"
        preserveAspectRatio="none"
        onPointerLeave={() => set(null)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          set(
            Math.max(
              0,
              Math.round(
                ((e.clientX - b.left) / b.width) * (values.length - 1),
              ),
            ),
          );
        }}
      >
        {[0, 1, 2, 3, 4].map((k) => (
          <path
            key={k}
            d={"M0 " + (21 + 42.5 * k) + " H700"}
            stroke="#24384b"
            strokeDasharray="4 4"
          />
        ))}
        <path d={line(values) + " L700 205 H0 Z"} fill="#24c8b70d" />
        {other && (
          <path
            d={line(other)}
            fill="none"
            stroke="#ffbd64"
            strokeWidth={1.8}
          />
        )}
        <path d={line(values)} fill="none" stroke="#42e0cb" strokeWidth={2.3} />
        <path
          d={"M" + x(idx) + " 0 V205"}
          stroke="#aac7d2"
          strokeDasharray="4 3"
        />
        <circle cx={x(idx)} cy={y(values[idx])} r="4" fill="white" />
      </svg>
      <footer>
        <span>{dates[0]}</span>
        <span>
          {fmt(lo)} — {fmt(hi)}
        </span>
        <span>{dates.at(-1)}</span>
      </footer>
    </div>
  );
}
