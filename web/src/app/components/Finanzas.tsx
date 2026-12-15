"use client";
import { useEffect, useState, useCallback } from "react";
import { ChartPie, ListFilter, Settings2, FileUp, Plus } from "lucide-react";
import { supabase, cabecerasConSesion } from "@/lib/supabase";
import {
  patron,
  resumen,
  normalizar,
  type Entrada,
  type Movimiento,
  type Cuenta,
  type Categoria,
  type Tipo,
} from "@/lib/finanzas/motor";
import { filas, hoy, leer } from "@/lib/finanzas/cartola";

const tipos = {
  expense: "Gasto",
  income: "Ingreso o transferencia recibida",
  transfer: "Transferencia enviada",
};
const dinero = (n: number) =>
  n.toLocaleString("es-CL", { style: "currency", currency: "CLP" });
const tabs = ["Resumen", "Historial", "Importar", "Ajustes"];
const icons = [ChartPie, ListFilter, FileUp, Settings2];
async function api(body: object) {
  const r = await fetch("/api/transactions/ingest", {
    method: "POST",
    headers: await cabecerasConSesion(),
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error);
  return data;
}
function elecciones(list: { id: string; name: string }[]) {
  return list.map((x) => (
    <option key={x.id} value={x.id}>
      {x.name}
    </option>
  ));
}

export default function Finanzas({ uid }: { uid: string }) {
  const [tab, go] = useState(0),
    [mes, periodo] = useState(hoy().slice(0, 7));
  const [cuentas, setCuentas] = useState<Cuenta[]>([]),
    [cats, setCategorias] = useState<Categoria[]>([]),
    [rows, setMovimientos] = useState<Movimiento[]>([]);
  const [busy, setOcupado] = useState(true),
    [error, setError] = useState(""),
    [msg, setMensaje] = useState("");
  const [cuenta, setCuenta] = useState(""),
    [texto, setTexto] = useState(""),
    [preview, setVistaPrevia] = useState<Entrada[]>([]);
  const [recordar, setRecordar] = useState(true),
    [clave, setClave] = useState("");
  const [q, setBusqueda] = useState(""),
    [tipo, setTipo] = useState(""),
    [cat, setCategoria] = useState(""),
    [banco, setBanco] = useState("");
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [limite, setLimite] = useState(60);
  const [edit, setEdicion] = useState<Categoria>();
  const account_id = cuenta || cuentas.find(a=>a.name==="Principal")?.id || cuentas[0]?.id;
  const cargar = useCallback(async () => {
    const [a, k] = await Promise.all([
      supabase
        .from("accounts")
        .select("*")
        .eq("user_id", uid)
        .order("name")
        .throwOnError(),
      supabase
        .from("categories")
        .select("*")
        .eq("user_id", uid)
        .order("name")
        .throwOnError(),
    ]);
    const all: Movimiento[] = [];
    for (;;) {
      const { data } = await supabase
        .from("transactions")
        .select(
          "id,account_id,category_id,date,amount,type,merchant_name,raw_description,classification_status,confidence_score",
        )
        .eq("user_id", uid)
        .order("date", { ascending: false })
        .order("id")
        .range(all.length, all.length + 499)
        .throwOnError();
      all.push(...data);
      if (data.length < 500) break;
    }
    setCuentas(a.data);
    setCategorias(k.data);
    setMovimientos(all);
  }, [uid]);
  async function hacer(fn: () => Promise<void>) {
    setOcupado(true);
    setError("");
    setMensaje("");
    try {
      await fn();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo guardar. Verifica la conexión y que el nombre no esté repetido.",
      );
    } finally {
      setOcupado(false);
    }
  }
  useEffect(() => {
    let active = true;
    async function iniciar() {
      await supabase.rpc("finance_start").throwOnError();
      if (active) await cargar();
    }
    iniciar()
      .catch(() => {
        if (active)
          setError(
            "Finanzas no está disponible. Comprueba la conexión o la instalación de la base de datos.",
          );
      })
      .finally(() => {
        if (active) setOcupado(false);
      });
    return () => {
      active = false;
    };
  }, [cargar]);
  function ir(i: number) {
    go(i);
    setClave("");
    setError("");
    setMensaje("");
    window.scrollTo(0, 0);
  }
  function guardar(entries: Entrada[]) {
    return hacer(async () => {
      const data = await api({ account_id, rows: entries });
      ir(1);
      setVistaPrevia([]);
      setTexto("");
      setBusqueda("");
      setTipo("");
      setCategoria("");
      setBanco("");
      setSoloPendientes(false);
      setMensaje(
        data.saved + " guardados · " + data.duplicates + " duplicados omitidos",
      );
      await cargar();
    });
  }
  function corregir(r: Movimiento) {
    const comercioIdentificado = r.type === "expense" && !!patron(r.raw_description)
      && !r.raw_description.includes(" · ref ")
      && !/^(WEBPAY|COMPRA CON DEBITO|MERCADO PAGO|MERPAGO|PRONTOPAGA)$/.test(normalizar(r.raw_description));
    return (
      <div className="choices">
        {comercioIdentificado && <label>
          <input
            type="checkbox"
            checked={recordar}
            onChange={(e) => setRecordar(e.target.checked)}
          />{" "}
          Recordar siempre para este comercio
        </label>}
        {cats.map((c) => (
          <button
            key={c.id}
            onClick={() =>
              hacer(async () => {
                await supabase
                  .rpc("finance_confirm", {
                    movement: r.id,
                    category: c.id,
                    pattern: r.type + ":" + patron(r.raw_description),
                    remember: comercioIdentificado && recordar && c.code !== "internal",
                  })
                  .throwOnError();
                setMovimientos((prev) =>
                  prev.map((x) =>
                    x.id === r.id
                      ? {
                          ...x,
                          category_id: c.id,
                          classification_status: "confirmed",
                          confidence_score: 1,
                        }
                      : x,
                  ),
                );
                setMensaje("Categoría confirmada · " + c.name);
              })
            }
          >
            {c.icon} {c.name}
          </button>
        ))}
      </div>
    );
  }
  const pendientes = rows.filter(
      (x) => x.classification_status === "needs_review",
    ),
    primero = pendientes[0];
  const interna = cats.find(c => c.code === "internal")?.id;
  const externos = rows.filter(x => x.category_id !== interna);
  const actual = externos.filter((x) => x.date.startsWith(mes)),
    tot = resumen(actual);
  const prev = new Date(mes + "-01T12:00:00Z");
  prev.setUTCMonth(prev.getUTCMonth() - 1);
  const antes = resumen(
    externos.filter((x) => x.date.startsWith(prev.toISOString().slice(0, 7))),
  );
  const gastos = cats
    .map((c) => ({
      ...c,
      sum: resumen(actual.filter((r) => r.category_id === c.id)).gastos,
    }))
    .filter((c) => c.sum)
    .sort((a, b) => b.sum - a.sum);
  const lista = rows.filter(
    (x) =>
      (!soloPendientes || x.classification_status === "needs_review") &&
      (!tipo || tipo === x.type) &&
      (!cat || cat === x.category_id) &&
      (!banco || banco === x.account_id) &&
      normalizar(x.raw_description + " " + x.merchant_name).includes(
        normalizar(q),
      ),
  );
  const selector = (
    <label>
      Cuenta
      <select
        value={account_id}
        onChange={(e) => {
          setCuenta(e.target.value);
          setClave("");
        }}
      >
        {elecciones(cuentas)}
      </select>
    </label>
  );
  return (
    <section className="money">
      <div className="money-title">
        <h2>{tabs[tab] ?? "Nuevo movimiento"}</h2>
        {tab === 0 && (
          <input
            aria-label="Mes"
            type="month"
            min="2000-01"
            max="2099-12"
            value={mes}
            onChange={(e) => {
              if (e.target.value && e.target.validity.valid)
                periodo(e.target.value);
            }}
          />
        )}
      </div>
      {busy && <p role="status">Actualizando…</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          {!cuentas.length && (
            <button onClick={() => location.reload()}>Reintentar</button>
          )}
        </p>
      )}
      {msg && <p role="status">{msg}</p>}
      {!!cuentas.length && (
        <fieldset disabled={busy}>
          {tab === 0 && (
            <>
              <div className="flow">
                <small>Balance del mes · CLP</small>
                <strong>{dinero(tot.neto)}</strong>
                <p>
                  {dinero(tot.neto - antes.neto)} frente al mes anterior (
                  {dinero(antes.neto)})
                </p>
                <div className="pair">
                  <div>
                    ↙ Entradas<b>{dinero(tot.ingresos)}</b>
                  </div>
                  <div>
                    ↗ Salidas<b>{dinero(tot.gastos)}</b>
                  </div>
                </div>
              </div>
              {primero && (
                <article className="review">
                  <small>
                    Tienes {pendientes.length} por confirmar · todos los meses
                  </small>
                  <h3>
                    {primero.type === "income"
                      ? "¿Qué es este ingreso?"
                      : "¿Qué es este gasto?"}
                  </h3>
                  <p>
                    {cuentas.find(a => a.id === primero.account_id)?.name} · {primero.date} · {primero.raw_description} ·{" "}
                    <b>{dinero(primero.amount)}</b>
                  </p>
                  {corregir(primero)}
                  <button className="primary" onClick={() => {
                    setBusqueda(""); setTipo(""); setCategoria(""); setBanco("");
                    setSoloPendientes(true); setLimite(60); ir(1);
                  }}>Ver pendientes ({pendientes.length})</button>
                </article>
              )}
              <article>
                <h3>Salidas por categoría</h3>
                {!gastos.length && (
                  <p>
                    Aún no hay salidas en este mes. Usa + o importa una cartola.
                  </p>
                )}
                {gastos.map((c) => (
                  <div key={c.id} className="bar">
                    <div>
                      {c.icon} {c.name} ·{" "}
                      {Math.round((100 * c.sum) / tot.gastos)}%{" "}
                      <b>{dinero(c.sum)}</b>
                    </div>
                    <div>
                      <i
                        style={{
                          width: (100 * c.sum) / tot.gastos + "%",
                          background: c.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </article>
            </>
          )}
          {tab === 1 && (
            <>
              <article>
                <input
                  type="search"
                  aria-label="Buscar"
                  placeholder="Buscar comercio o glosa"
                  value={q}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
                <div className="filters">
                  <select
                    aria-label="Tipo"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                  >
                    <option value="">Todos los tipos</option>
                    {Object.entries(tipos).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Categoría"
                    value={cat}
                    onChange={(e) => setCategoria(e.target.value)}
                  >
                    <option value="">Categorías</option>
                    {elecciones(cats)}
                  </select>
                  <select
                    aria-label="Cuenta"
                    value={banco}
                    onChange={(e) => setBanco(e.target.value)}
                  >
                    <option value="">Cuentas</option>
                    {elecciones(cuentas)}
                  </select>
                </div>
                <label className="review-filter">
                  <input type="checkbox" checked={soloPendientes}
                    onChange={e => { setSoloPendientes(e.target.checked); setLimite(60); }} />
                  Solo por confirmar
                </label>
              </article>
              <p role="status">{lista.length} movimientos · todas las fechas</p>
              {!lista.length && <p>{soloPendientes ? "No hay pendientes con estos filtros." : "No hay movimientos con estos filtros."}</p>}
              {lista.slice(0, limite).map((x) => {
                const c = cats.find((k) => k.id === x.category_id);
                return (
                  <details key={x.id}>
                    <summary>
                      <b className={x.type === "income" ? "positive" : ""}>
                        {x.type === "income" ? "+" : "−"}
                        {dinero(x.amount)}
                      </b>
                      {c?.icon} {x.merchant_name}
                      <small>
                        {x.date} · {cuentas.find(a => a.id === x.account_id)?.name} ·{" "}
                        {x.classification_status === "needs_review"
                          ? "Por confirmar"
                          : c?.name}
                      </small>
                    </summary>
                    <p>
                      {tipos[x.type]} ·{" "}
                      {cuentas.find((a) => a.id === x.account_id)?.name}
                    </p>
                    <p>{x.raw_description}</p>
                    <small>
                      {
                        {
                          auto_rule: "Regla",
                          auto_ai: "Similitud",
                          needs_review: "Pendiente",
                          confirmed: "Confirmado",
                        }[x.classification_status]
                      }{" "}
                      · {Math.round(x.confidence_score * 100)}%
                    </small>
                    <h3>Cambiar categoría</h3>
                    {corregir(x)}
                  </details>
                );
              })}
              {limite < lista.length && (
                <button onClick={() => setLimite(limite + 60)}>Ver más</button>
              )}
            </>
          )}
          {tab === 2 && (
            <article>
              {selector}
              <h3>Cartola bancaria</h3>
              <p>
                CSV o primera hoja de Excel. Usa fecha, glosa y monto con signo,
                o cargo y abono. Máximo 500 filas.
              </p>
              <input
                type="file"
                accept=".csv,.xlsx"
                aria-label="Subir cartola"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    hacer(async () => {
                      setVistaPrevia([]);
                      setTexto("");
                      if (f.size > 3000000)
                        throw Error("Usa un archivo de hasta 3 MB.");
                      if (/\.xlsx$/i.test(f.name)) {
                        const { readSheet } =
                          await import("read-excel-file/browser");
                        setVistaPrevia(filas(await readSheet(f)));
                      } else setVistaPrevia(leer(await f.text()));
                    });
                }}
              />
              <label>
                O pega una cartola o comprobante
                <textarea
                  placeholder="Compra por $12.500 en Lider"
                  value={texto}
                  onChange={(e) => {
                    setTexto(e.target.value);
                    setVistaPrevia([]);
                  }}
                />
              </label>
              <button
                disabled={!texto.trim()}
                onClick={() => hacer(async () => setVistaPrevia(leer(texto)))}
              >
                Revisar texto
              </button>
              {!!preview.length && (
                <>
                  <h3>Comprueba las entradas y salidas</h3>
                  <p>Verifica la cuenta seleccionada. Si el dinero pasó entre cuentas tuyas, elige «Entre mis cuentas» al confirmar la categoría para excluirlo del balance.</p>
                  <div className="preview">
                    {preview.map((x, i) => (
                      <label key={i}>
                        {x.date} · {x.raw_description} · {dinero(x.amount)}
                        <select
                          value={x.type}
                          onChange={(e) =>
                            setVistaPrevia(
                              preview.map((r, j) =>
                                j === i
                                  ? { ...r, type: e.target.value as Tipo }
                                  : r,
                              ),
                            )
                          }
                        >
                          {Object.entries(tipos).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <button className="primary" onClick={() => guardar(preview)}>
                    Importar {preview.length} movimientos
                  </button>
                </>
              )}
            </article>
          )}
          {tab === 3 && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const el = e.currentTarget,
                    f = new FormData(el);
                  hacer(async () => {
                    await supabase
                      .from("accounts")
                      .insert({
                        name: String(f.get("name")).trim(),
                        type: f.get("type"),
                        balance: f.get("balance") || null,
                      })
                      .throwOnError();
                    el.reset();
                    await cargar();
                    setMensaje("Cuenta creada");
                  });
                }}
              >
                <h3>Mis cuentas · CLP</h3>
                <p>Agrega cada banco por separado. Solo necesitas un nombre.</p>
                <div className="choices">
                  {["Banco de Chile", "BancoEstado", "Banco Falabella", "Bci", "Itaú", "Santander"]
                    .filter(name => !cuentas.some(c => normalizar(c.name) === normalizar(name)))
                    .map(name => <button type="button" key={name} onClick={() => hacer(async () => {
                      const { data } = await supabase.from("accounts")
                        .insert({ name, type: "Banco" }).select("id").single().throwOnError();
                      setClave("");
                      setCuenta(data.id);
                      await cargar();
                      setMensaje(name + " agregado");
                    })}>+ {name}</button>)}
                </div>
                {cuentas.map((a) => (
                  <p key={a.id}>
                    {a.name} · {a.type}{" "}
                    {a.balance != null &&
                      " · Saldo inicial " + dinero(a.balance)}
                  </p>
                ))}
                <input
                  required
                  name="name"
                  placeholder="Nombre de cuenta"
                  aria-label="Nombre de cuenta"
                  maxLength={60}
                />
                <select name="type" aria-label="Clase de cuenta">
                  {["Banco", "Débito", "Crédito", "Billetera"].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <input
                  type="number"
                  name="balance"
                  aria-label="Saldo inicial"
                  placeholder="Saldo inicial opcional"
                />
                <button>Crear cuenta</button>
              </form>
              <form
                key={edit?.id ?? "new"}
                onSubmit={(e) => {
                  e.preventDefault();
                  const el = e.currentTarget,
                    f = new FormData(el);
                  const values = {
                    name: String(f.get("name")).trim(),
                    icon: f.get("icon"),
                    color: f.get("color"),
                  };
                  hacer(async () => {
                    const table = supabase.from("categories");
                    await (
                      edit
                        ? table.update(values).eq("id", edit.id)
                        : table.insert(values)
                    ).throwOnError();
                    el.reset();
                    setEdicion(undefined);
                    await cargar();
                    setMensaje("Categoría guardada");
                  });
                }}
              >
                <h3>Categorías</h3>
                <select
                  aria-label="Editar categoría"
                  value={edit?.id ?? ""}
                  onChange={(e) => setEdicion(cats.find((c) => c.id === e.target.value))}
                >
                  <option value="">Nueva categoría</option>
                  {elecciones(cats)}
                </select>
                <input
                  required
                  name="name"
                  placeholder="Nombre"
                  aria-label="Nombre"
                  maxLength={60}
                  defaultValue={edit?.name}
                />
                <div className="pair">
                  <label>
                    Icono
                    <input
                      required
                      name="icon"
                      defaultValue={edit?.icon ?? "🏷️"}
                      maxLength={12}
                    />
                  </label>
                  <label>
                    Color
                    <input
                      type="color"
                      name="color"
                      defaultValue={edit?.color ?? "#14b8a6"}
                    />
                  </label>
                </div>
                <button>Guardar categoría</button>
              </form>
              <article>
                <h3>Captura automática</h3>
                {selector}
                <p>
                  La clave permite registrar movimientos en la cuenta elegida.
                  Cada cuenta tiene su propia clave. Crear otra solo reemplaza la de esta cuenta.
                </p>
                {clave && (
                  <label>
                    Cópiala ahora. Solo se muestra una vez.
                    <input
                      readOnly
                      value={clave}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                )}
                <button
                  onClick={() => {
                    if (confirm("¿Reemplazar la clave de la cuenta seleccionada?"))
                      hacer(async () =>
                        setClave((await api({ action: "rotate", account_id })).key),
                      );
                  }}
                >
                  Crear clave
                </button>
                <button
                  onClick={() => {
                    if (confirm("¿Revocar la clave de la cuenta seleccionada?"))
                      hacer(async () => {
                        await api({ action: "revoke", account_id });
                        setClave("");
                        setMensaje("Clave revocada");
                      });
                  }}
                >
                  Revocar
                </button>
              </article>
            </>
          )}
          {tab === 4 && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                guardar([
                  {
                    amount: Number(f.get("amount")),
                    type: f.get("type") as Tipo,
                    date: String(f.get("date")),
                    raw_description: String(f.get("raw_description")),
                  },
                ]);
              }}
            >
              <label>
                Monto en pesos
                <input
                  className="big"
                  name="amount"
                  inputMode="numeric"
                  pattern="[0-9]+"
                  maxLength={12}
                  placeholder="$ 0"
                  required
                />
              </label>
              <label>
                Glosa o comercio
                <input
                  required
                  maxLength={400}
                  name="raw_description"
                  placeholder="Ej. Lider Express"
                />
              </label>
              <label>
                Tipo
                <select name="type">
                  {Object.entries(tipos).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {selector}
              <label>
                Fecha
                <input type="date" required name="date" defaultValue={hoy()} />
              </label>
              <button className="primary">Guardar movimiento</button>
            </form>
          )}
          <nav aria-label="Finanzas">
            {tabs.map((t, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={t}
                  aria-current={tab === i ? "page" : undefined}
                  onClick={() => ir(i)}
                >
                  <Icon size={19} />
                  {t}
                </button>
              );
            })}
          </nav>
          {tab !== 4 && (
            <button
              aria-label="Registrar movimiento"
              className="money-add"
              onClick={() => ir(4)}
            >
              <Plus />
            </button>
          )}
        </fieldset>
      )}
    </section>
  );
}
