"use client";
import { age } from "@/lib/terminal/model";
import { useState, useEffect, useRef } from "react";
import {
  Activity,
  Search,
  Command,
  Settings2,
  Upload,
  ChevronRight,
  BookOpen,
} from "lucide-react";
import { usePortfolio } from "../../context/PortfolioContext";
import { snapshots, upload, type Provider } from "@/lib/terminal/provider";
import {
  type Pack,
  type Instrument,
  type History,
  type Macro,
} from "@/lib/terminal/model";
import { guide } from "@/lib/terminal/guide";
import { Des, FA, DCF, fields } from "./Company";
import { Lab, Economy, Screen, BT, YAS } from "./Lab";
import { Box, Help, fmt } from "./ui";
import "./terminal.css";

const tabs = {
  DES: "Ficha",
  FA: "Estados",
  DCF: "Valoración",
  PORT: "Cartera",
  RV: "Pares",
  RISK: "Riesgo",
  MACRO: "Economía",
  YAS: "Bonos",
  EQS: "Filtro",
  BT: "Backtest",
  LEARN: "Academia",
};
type Tab = keyof typeof tabs;
const codes = Object.keys(tabs) as Tab[];

const empty: Pack = { prices: null, sec: null };
export default function Terminal({
  provider = snapshots,
}: {
  provider?: Provider;
}) {
  const [page, go] = useState<Tab>("DES"),
    [symbol, pick] = useState("AAPL"),
    [list, catalog] = useState<Instrument[]>([]),
    [macro, econ] = useState<Macro[]>([]);
  const [cache, save] = useState<Record<string, Pack>>({}),
    [local, replace] = useState<Record<string, Partial<Pack>>>({});
  const [group, setGroup] = useState(["AAPL", "NVDA", "GOOGL"]),
    [weights, weight] = useState([1, 1, 1]),
    [bench, reference] = useState("VOO");
  const [query, set] = useState(""),
    [msg, notify] = useState(""),
    [options, config] = useState(false),
    [compact, condense] = useState(false),
    [rail, show] = useState(true),
    [div, adjust] = useState(false);
  const [today, setDay] = useState("");
  const [ready, loaded] = useState(false),
    [focus, searching] = useState(false),
    [study, term] = useState("");
  const input = useRef<HTMLInputElement>(null),
    picker = useRef<HTMLInputElement>(null);
  const { items, isDemo, isCartolaMode } = usePortfolio();
  const lab = page === "PORT" || page === "RISK";
  const required = [
    ...new Set([symbol, ...(lab ? [...group, bench] : [])]),
  ].join(",");
  useEffect(() => {
    let alive = true;
    provider
      .index()
      .then((x) => {
        if (alive) {
          setDay(
            new Intl.DateTimeFormat("sv-SE", {
              timeZone: "America/Santiago",
            }).format(new Date()),
          );
          catalog(x.catalog);
          econ(x.macro);
          loaded(true);
        }
      })
      .catch(() => {
        if (alive) {
          loaded(true);
          notify("No se pudo cargar el catálogo. Revisa la caché local.");
        }
      });
    return () => {
      alive = false;
    };
  }, [provider]);
  const requests = useRef(new Map<string, Promise<Pack>>());
  useEffect(() => {
    let alive = true;
    for (const s of required.split(",")) {
      if (!requests.current.has(s)) requests.current.set(s, provider.load(s));
      requests.current
        .get(s)!
        .then((x) => {
          if (alive) save((c) => ({ ...c, [s]: x }));
        })
        .catch(() => {
          requests.current.delete(s);
          if (alive) {
            save((c) => ({ ...c, [s]: empty }));
            notify(
              "Error al consultar " + s + ". Vuelve a seleccionar el símbolo.",
            );
          }
        });
    }
    return () => {
      alive = false;
    };
  }, [required, provider]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") ||
        (e.key === "/" &&
          !(e.target as HTMLElement).matches("input,select,textarea"))
      ) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
      if (e.key === "Escape") {
        set("");
        input.current?.blur();
        config(false);
      }
      if (e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        go(codes[Number(e.key) - 1]);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const get = (s: string) => ({ ...cache[s], ...local[s] });
  const pack = get(symbol),
    hist = pack.prices?.data,
    years = pack.sec?.data ?? [];
  const instrument = (s: string) => list.find((x) => x.symbol === s);
  const preset = (s: string) =>
    instrument(s)?.currency === "CLP" || s.endsWith(".SN")
      ? "CFMITNIPSA.SN"
      : "VOO";
  const co =
    instrument(symbol) ??
    ({
      symbol,
      name: symbol,
      currency: symbol.endsWith(".SN") ? "CLP" : "USD",
      kind: "",
      sector: "",
      market: "",
      date: "",
    } as Instrument);
  function open(s: string, t: Tab = "DES") {
    pick(s);
    go(t);
    set("");
    notify("");
    input.current?.blur();
  }
  function run(text: string) {
    const words = text
      .trim()
      .toUpperCase()
      .replace("BACKTESTING", "BT")
      .replace("AYUDA", "LEARN")
      .split(/\s+/);
    const t = codes.find((k) => words.includes(k)),
      code = words.filter((x) => x !== t).join(" ");
    const match =
      list.find((x) => x.symbol === code) ||
      list.find((x) => code && x.name?.toUpperCase().includes(code));
    if (t === "PORT" || t === "RISK") {
      if (match && !group.includes(match.symbol)) changeGroup([match.symbol]);
    }
    if (!code && t) open(symbol, t);
    else if (match) open(match.symbol, t);
    else if (["MSFT", "JPM"].includes(code)) open(code, t);
    else
      notify(
        "Busca un símbolo del catálogo o escribe un comando como AAPL FA.",
      );
  }
  const related = list
    .filter((x) => x.symbol !== symbol && x.sector === co.sector && co.sector)
    .sort((a, b) => b.cap - a.cap)
    .slice(0, 6);
  const candidates = list
    .filter((x) =>
      (x.symbol + " " + x.name)
        .toUpperCase()
        .includes(query.trim().toUpperCase()),
    )
    .slice(0, 7);
  const sidebar = [
    ...new Set([
      symbol,
      ...related.map((x) => x.symbol),
      "AAPL",
      "NVDA",
      "GOOGL",
      "JPM",
      "MSFT",
      "CHILE.SN",
      "SQM-B.SN",
      "VOO",
    ]),
  ].slice(0, 11);
  const prices = group.map(
      (s) => [s, get(s).prices?.data] as [string, History],
    ),
    bm = get(bench).prices?.data;
  function changeGroup(next: string[]) {
    setGroup(next);
    weight(next.map(() => 1));
    reference(preset(next[0]));
  }
  const symbols = [
    ...new Set([...list.map((x) => x.symbol), "JPM", "MSFT"]),
  ].sort();
  const choices = symbols.map((s) => <option key={s}>{s}</option>);
  const personal = [...new Set(items.map((i) => i.ticker))].filter(
    (s) => symbols.includes(s) && preset(s) === preset(group[0]),
  );
  const pending = required.split(",").some((s) => !cache[s]);
  const source = (x: string) =>
    local[x]?.prices ? "Archivo local" : "OmniCapital · minero Yahoo Finance";
  const lag = age(hist?.prices.at(-1)?.[0], today);
  const old = (lab ? [...group, bench] : [symbol]).filter(
    (s) => (age(get(s).prices?.data.prices.at(-1)?.[0], today) ?? 0) > 5,
  );
  const annual = local[symbol]?.sec ? "Archivo local" : "SEC EDGAR · 10-K";
  return (
    <div className={"oct" + (compact ? " compact" : "")}>
      <header className="top">
        <div className="mark">
          <Activity size={23} />
          <b>OmniCapital</b>
          <span>TERMINAL</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(query);
          }}
        >
          <Search size={17} />
          <input
            ref={input}
            aria-label="Buscar instrumento o comando"
            value={query}
            placeholder="Símbolo o comando · AAPL FA"
            onFocus={() => searching(true)}
            onBlur={() => searching(false)}
            onChange={(e) => set(e.target.value)}
          />
          <kbd>Ctrl K</kbd>
          {focus && query && (
            <div className="suggest">
              {codes
                .filter((t) => t.startsWith(query.toUpperCase()))
                .map((t) => (
                  <button
                    type="button"
                    key={t}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => open(symbol, t)}
                  >
                    {t} · {tabs[t]}
                  </button>
                ))}
              {candidates.map((x) => (
                <button
                  type="button"
                  key={x.symbol}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => open(x.symbol)}
                >
                  <b>{x.symbol}</b> {x.name}
                </button>
              ))}
            </div>
          )}
        </form>
        <button
          title="Importar CSV o Excel"
          onClick={() => {
            config(true);
            picker.current?.click();
          }}
        >
          <Upload size={16} /> Importar
        </button>
        <input
          hidden
          type="file"
          accept=".csv,.xlsx"
          ref={picker}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            e.target.value = "";
            try {
              const { prices, sec, macro: eco, date } = await upload(f, fields);
              if (eco.length) {
                econ((x) => [
                  ...x.filter((r) => r.name !== eco[0].name),
                  ...eco,
                ]);
                go("MACRO");
              } else {
                if (sec.length && co.currency !== "USD")
                  throw Error(
                    "Para estados en USD selecciona un emisor en USD.",
                  );
                replace((prev) => ({
                  ...prev,
                  [symbol]: {
                    ...prev[symbol],
                    ...(prices.length
                      ? {
                          prices: {
                            asOf: date,
                            data: { prices, checked: null, dividends: [] },
                          },
                        }
                      : { sec: { asOf: date, data: sec } }),
                  },
                }));
                go(prices.length ? "DES" : "FA");
              }
              notify("Archivo procesado localmente · " + f.name);
            } catch (e) {
              notify((e as Error).message);
            }
          }}
        />
        <button
          title="Configurar paneles"
          aria-label="Configurar paneles"
          aria-pressed={options}
          onClick={() => config(!options)}
        >
          <Settings2 size={17} />
        </button>
      </header>
      {options && (
        <div className="prefs">
          <div className="tools">
            <button aria-pressed={rail} onClick={() => show(!rail)}>
              Monitor lateral
            </button>
            <button aria-pressed={compact} onClick={() => condense(!compact)}>
              Compacto
            </button>
            <button
              onClick={() => {
                replace({});
                econ((x) => x.filter((y) => !y.name.startsWith("Local · ")));
                notify("Se restauraron las fuentes originales.");
              }}
            >
              Quitar importaciones
            </button>
          </div>
          <p>
            CSV / XLSX · primera hoja, fechas AAAA-MM-DD, decimales con punto.
            Precios de {symbol} en {co.currency} · date,close. Macro ·
            date,name,value,unit,freq. Estados en millones USD · date,
            {fields.join(",")}. Solo en memoria hasta salir de la pestaña.
          </p>
        </div>
      )}
      <nav>
        {codes.map((k, i) => (
          <button
            key={k}
            aria-pressed={k === page}
            title={i < 9 ? "Alt + " + (i + 1) : tabs[k]}
            onClick={() => {
              go(k);
              notify("");
            }}
          >
            <b>{k}</b>
            {tabs[k]}
          </button>
        ))}
      </nav>
      {msg && (
        <div className="notice" role="status">
          {msg}
          <button onClick={() => notify("")}>Cerrar</button>
        </div>
      )}
      <div className={"workspace" + (rail ? "" : " solo")}>
        {rail && (
          <aside>
            <h4>
              MONITOR <small>{list.length}</small>
            </h4>
            {sidebar.map((s) => (
              <button
                key={s}
                onClick={() => open(s, page)}
                aria-pressed={symbol === s}
              >
                <b>{s}</b>
                <span>{instrument(s)?.currency ?? "USD"}</span>
              </button>
            ))}
            <h4>MI CARTERA</h4>
            {isDemo || isCartolaMode || !items.length ? (
              <p>Solo posiciones guardadas en sesión real.</p>
            ) : (
              <select
                aria-label="Ver posición"
                value=""
                onChange={(e) => open(e.target.value)}
              >
                <option value="" disabled>
                  Ver instrumento
                </option>
                {[...new Set(items.map((x) => x.ticker))]
                  .filter((t) => symbols.includes(t))
                  .map((t) => (
                    <option key={t}>{t}</option>
                  ))}
              </select>
            )}
            <p>
              <Command size={14} /> Ctrl K · Buscar
              <br />
              Alt 1–9 · Módulos
              <br />
              Esc · Cerrar
            </p>
          </aside>
        )}
        <main>
          <div className="heading">
            <div>
              <small>
                INVESTIGACIÓN <ChevronRight size={12} /> {page}
              </small>
              <h2>
                {page === "MACRO" ||
                page === "YAS" ||
                page === "LEARN" ||
                page === "EQS" ||
                lab ? (
                  tabs[page]
                ) : (
                  <>
                    {symbol}{" "}
                    <span>{co.name !== symbol ? co.name : co.market}</span>
                  </>
                )}
              </h2>
            </div>
            <span className="tag">
              {pending ? "Consultando…" : "Solo lectura"}
            </span>
          </div>
          {!pending &&
            old.length > 0 &&
            (lab || page === "DES" || page === "BT") && (
              <div className="notice">
                Último cierre hace más de cinco días naturales ·{" "}
                {old.join(", ")}. Comprueba las fechas antes de interpretar los
                resultados.
              </div>
            )}
          <div className="body">
            {page === "DES" && <Des co={co} hist={hist} />}
            {page === "FA" && <FA years={years} />}
            {page === "DCF" && !pending && ready && (
              <DCF
                key={symbol + pack.sec?.asOf + co.sector}
                co={co}
                y={years.at(-1)}
              />
            )}
            {page === "YAS" && <YAS />}
            {page === "MACRO" && <Economy data={macro} />}
            {(page === "RV" || page === "EQS") && (
              <Screen
                key={page}
                list={list}
                co={co}
                open={open}
                rv={page === "RV"}
              />
            )}
            {(lab || page === "BT") && (
              <div className="tools">
                {lab && (
                  <>
                    {!isDemo && !isCartolaMode && personal.length > 0 && (
                      <button
                        onClick={() => {
                          const selected = personal.slice(0, 8);
                          changeGroup(selected);
                          notify(
                            "Estudio equiponderado de " +
                              selected.length +
                              " de " +
                              personal.length +
                              " símbolos compatibles de tu cartera en esta moneda. No replica tus pesos reales.",
                          );
                        }}
                      >
                        Usar mis símbolos
                      </button>
                    )}
                    <select
                      aria-label="Añadir instrumento"
                      value=""
                      onChange={(e) => changeGroup([...group, e.target.value])}
                      disabled={group.length >= 8}
                    >
                      <option value="" disabled>
                        + Activo
                      </option>
                      {symbols
                        .filter(
                          (s) =>
                            !group.includes(s) &&
                            preset(s) === preset(group[0]),
                        )
                        .map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                    </select>
                    {group.map((s) => (
                      <button
                        key={s}
                        disabled={group.length === 1}
                        onClick={() =>
                          changeGroup(group.filter((x) => x !== s))
                        }
                      >
                        {s} ×
                      </button>
                    ))}
                    <button
                      onClick={() =>
                        changeGroup(
                          group[0].endsWith(".SN")
                            ? ["AAPL", "NVDA", "GOOGL"]
                            : ["CHILE.SN", "BSANTANDER.SN", "SQM-B.SN"],
                        )
                      }
                    >
                      Cambiar a {group[0].endsWith(".SN") ? "USD" : "CLP"}
                    </button>
                    <label>
                      Benchmark{" "}
                      <select
                        aria-label="Benchmark"
                        value={bench}
                        onChange={(e) => reference(e.target.value)}
                      >
                        {choices.filter(
                          (c) => preset(String(c.key)) === preset(group[0]),
                        )}
                      </select>
                    </label>
                  </>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={div}
                    onChange={(e) => adjust(e.target.checked)}
                  />{" "}
                  Dividendos
                </label>
              </div>
            )}
            {lab &&
              (pending ? (
                <p>Cargando series…</p>
              ) : bm && prices.every((x) => x[1]?.prices.length) ? (
                <Lab
                  assets={prices}
                  bench={[bench, bm]}
                  risk={page === "RISK"}
                  div={div}
                  weights={weights}
                  change={weight}
                />
              ) : (
                <p>Faltan precios para los instrumentos elegidos.</p>
              ))}
            {page === "BT" &&
              (hist ? (
                <BT h={hist} div={div} />
              ) : (
                <p>Sin historial para la prueba.</p>
              ))}
            {page === "LEARN" && (
              <Box
                wide
                title="Diccionario / Learning desk"
                note={<BookOpen size={18} />}
              >
                <input
                  placeholder="Filtrar un indicador"
                  aria-label="Filtrar un indicador"
                  value={study}
                  onChange={(e) => term(e.target.value)}
                />
                <div className="lessons">
                  {Object.entries(guide)
                    .filter(([k, v]) =>
                      (k + v[0]).toLowerCase().includes(study.toLowerCase()),
                    )
                    .map(([k, v]) => (
                      <div key={k}>
                        <b>
                          {k}
                          <Help id={k} />
                        </b>
                        <small>{v[0]}</small>
                      </div>
                    ))}
                </div>
              </Box>
            )}
          </div>
          <footer className="sources">
            <b>PROCEDENCIA</b>
            {!lab && ["DES", "BT", "RV"].includes(page) && lag != null && (
              <span>
                Antigüedad del último cierre · {lag} días naturales al {today}
              </span>
            )}
            {page !== "YAS" && page !== "LEARN" && page !== "MACRO" && (
              <span>
                Calidad ·{" "}
                {pending
                  ? "consultando"
                  : lab
                    ? prices.every((x) => x[1]?.prices.length) && bm
                      ? "cierres disponibles, calendario común"
                      : "faltan series"
                    : hist
                      ? "cierres disponibles"
                      : "faltan cierres"}{" "}
                ·{" "}
                {page === "FA" || page === "DCF"
                  ? "cobertura contable parcial según etiquetas disponibles"
                  : "sin validación independiente"}
              </span>
            )}
            {lab ? (
              [...new Set([...group, bench])].map((s) => (
                <span key={s}>
                  {s} · {source(s)} · {instrument(s)?.currency ?? "USD"} ·
                  cierre diario{" "}
                  {get(s).prices?.data.prices.at(-1)?.[0] ?? "no disponible"} ·
                  consulta {get(s).prices?.asOf.slice(0, 10) ?? "—"} ·
                  dividendos{" "}
                  {get(s).prices?.data.checked?.slice(0, 10) ?? "sin verificar"}
                </span>
              ))
            ) : page === "YAS" ? (
              <span>
                Entradas manuales · modelo ilustrativo · tasas nominales anuales
                · cálculo local
              </span>
            ) : page === "MACRO" || page === "LEARN" ? (
              <span>Datos y ejemplos educativos · cobertura parcial</span>
            ) : (
              <>
                <span>
                  {source(symbol)} · cierre diario{" "}
                  {hist?.prices.at(-1)?.[0] ?? "no disponible"} · {co.currency}{" "}
                  por título · {fmt(hist?.prices.at(-1)?.[1])} · consulta{" "}
                  {pack.prices?.asOf.slice(0, 10) ?? "—"}
                </span>
                <span>
                  Catálogo ·{" "}
                  {co.kind === "EQUITY" && co.cap === undefined
                    ? "SEC EDGAR · submissions"
                    : "Yahoo Finance vía minero"}{" "}
                  · instantánea diaria {co.date || "sin ficha"} · múltiplos en
                  veces
                </span>
                {["FA", "DCF"].includes(page) && (
                  <span>
                    {annual} · anual · USD MM · {years.length} ejercicios ·
                    consulta {pack.sec?.asOf.slice(0, 10) ?? "sin datos"}
                  </span>
                )}
              </>
            )}
            <span>
              Datos diferidos · rezago variable sin garantía intradía · — indica
              dato ausente o no calculable
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
