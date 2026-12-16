"use client";
import { useEffect, useState, useCallback } from "react";
import { ChartPie, ListFilter, Settings2, FileUp, Plus } from "lucide-react";
import { supabase, cabecerasConSesion } from "@/lib/supabase";
import {
  patron,
  admiteRegla,
  normalizar,
  type Entrada,
  type Movimiento,
  type Cuenta,
  type CreditShare,
  type Categoria,
  type Tipo,
} from "@/lib/finanzas/motor";
import { filas, hoy, leer } from "@/lib/finanzas/cartola";

import { PanelMensual, Periodo, nombreMes, type Filtro } from "./PanelMensual";
import { desplazar } from "@/lib/finanzas/panel";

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
  const [clave, setClave] = useState("");
  const [q, setBusqueda] = useState(""),
    [tipo, setTipo] = useState(""),
    [cat, setCategoria] = useState(""),
    [banco, setBanco] = useState("");
  const [todo, setTodo] = useState(false);
  const [abierto, abrir] = useState("");
  const [soloPendientes, setSoloPendientes] = useState(false);
  const [limite, setLimite] = useState(60);
  const [edit, setEdicion] = useState<Categoria>();
  const account_id =
    cuenta || cuentas.find((a) => a.name === "Principal")?.id || cuentas[0]?.id;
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
    const accounts=await Promise.all(a.data.map(async item=>{
      if(item.type!=="Crédito")return item;
      try {
        const {share}=await api({action:"creditShare",account_id:item.id});
        return {...item,share:share as CreditShare|null};
      }catch{return {...item,shareError:true}}
    }));
    setCuentas(accounts);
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
      setTodo(true);
      abrir("");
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
    const comercioIdentificado = admiteRegla(r);
    return (
      <form
        className="fix-category"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const c = cats.find((c) => c.id === data.get("categoria"));
          if (!c) return;
          const remember =
            comercioIdentificado &&
            data.has("recordar") &&
            !["internal","investment","third_party"].includes(c.code ?? "");
          hacer(async () => {
            await supabase
              .rpc("finance_confirm", {
                movement: r.id,
                category: c.id,
                pattern: r.type + ":" + patron(r.raw_description),
                remember,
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
            abrir("");
            setMensaje(
              "Categoría guardada · " +
                c.name +
                (remember ? " · Regla guardada para futuras compras" : ""),
            );
          });
        }}
      >
        <label>
          Categoría
          <select name="categoria" defaultValue={r.category_id} required>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.icon} {c.name}
              </option>
            ))}
          </select>
        </label>
        {comercioIdentificado && (
          <label className="review-filter">
            <input type="checkbox" name="recordar" defaultChecked />
            Recordar para futuras compras en este comercio
          </label>
        )}
        <button className="primary" type="submit">
          Guardar categoría
        </button>
      </form>
    );
  }
  const excluidas = cats.filter(c => ["internal","investment","third_party"].includes(c.code ?? "")).map(c => c.id);
  const desde = [
    desplazar(hoy().slice(0, 7), -11),
    rows.at(-1)?.date.slice(0, 7) ?? hoy().slice(0, 7),
  ].sort()[0];
  function cambiarMes(s: string) {
    if (s && s < desde) return;
    setTodo(!s);
    if (s) periodo(s);
    abrir("");
    setLimite(60);
    setMensaje("");
  }
  function historial(f: Filtro) {
    setBusqueda("");
    setTipo(f.tipo ?? "");
    setCategoria(f.cat ?? "");
    setBanco(f.cuenta ?? banco);
    setSoloPendientes(!!f.pendientes);
    setTodo(false);
    setLimite(60);
    abrir(f.id ?? "");
    ir(1);
  }
  function coincide(x: Movimiento) {
    if (tipo === "salidas" || tipo === "entradas")
      return (
        !excluidas.includes(x.category_id) &&
        (x.type === "income") === (tipo === "entradas")
      );
    return !tipo || tipo === x.type;
  }
  const textoBusqueda = normalizar(q),
    montoBusqueda = q.replace(/[$.\s]/g, "");
  const lista =
    tab === 1
      ? rows.filter(
          (x) =>
            (todo || x.date.startsWith(mes)) &&
            (!soloPendientes || x.classification_status === "needs_review") &&
            coincide(x) &&
            (!cat || cat === x.category_id) &&
            (!banco || banco === x.account_id) &&
            (normalizar(x.raw_description + " " + x.merchant_name).includes(
              textoBusqueda,
            ) ||
              String(x.amount).includes(montoBusqueda)),
        )
      : [];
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
        <h2>
          {tab === 0 ? "Mis finanzas" : (tabs[tab] ?? "Nuevo movimiento")}
        </h2>
        {tab < 2 && (
          <Periodo
            mes={tab === 1 && todo ? "" : mes}
            desde={desde}
            historial={tab === 1}
            cambiar={cambiarMes}
          />
        )}
        {tab === 0 && (
          <select
            className="account-select"
            aria-label="Cuenta o tarjeta"
            value={banco}
            onChange={(e) => setBanco(e.target.value)}
          >
            <option value="">Cuentas y tarjetas</option>
            {elecciones(cuentas)}
          </select>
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
            <PanelMensual
              desde={desde}
              rows={rows}
              cats={cats}
              cuentas={cuentas}
              mes={mes}
              banco={banco}
              cambiar={cambiarMes}
              ver={historial}
            />
          )}
          {tab === 1 && (
            <>
              <article className="filter-card">
                <input
                  type="search"
                  aria-label="Buscar"
                  placeholder="Buscar comercio, glosa o monto"
                  value={q}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
                <div className="filters">
                  <select
                    aria-label="Cuenta"
                    value={banco}
                    onChange={(e) => setBanco(e.target.value)}
                  >
                    <option value="">Cuentas y tarjetas</option>
                    {elecciones(cuentas)}
                  </select>
                  <select
                    aria-label="Tipo"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value)}
                  >
                    <option value="">Todos los tipos</option>
                    <option value="salidas">Salidas externas</option>
                    <option value="entradas">Entradas externas</option>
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
                    <option value="">Todas las categorías</option>
                    {elecciones(cats)}
                  </select>
                </div>
                <div className="line-title">
                  <label className="review-filter">
                    <input
                      type="checkbox"
                      checked={soloPendientes}
                      onChange={(e) => {
                        setSoloPendientes(e.target.checked);
                        setLimite(60);
                      }}
                    />
                    Solo por confirmar
                  </label>
                  <button
                    onClick={() => {
                      setBusqueda("");
                      setCategoria("");
                      setBanco("");
                      setTipo("");
                      setSoloPendientes(false);
                      setLimite(60);
                      abrir("");
                    }}
                  >
                    Limpiar filtros
                  </button>
                </div>
              </article>
              <div className="line-title history-count">
                <span role="status">
                  {lista.length} movimientos ·{" "}
                  {todo ? "Todas las fechas" : nombreMes(mes)}
                </span>
                <button onClick={() => cambiarMes(todo ? mes : "")}>
                  {todo ? "Volver al mes" : "Todas las fechas"}
                </button>
              </div>
              {!lista.length && <p>No hay movimientos con estos filtros.</p>}
              <div className="tx-list">
                {lista.slice(0, limite).map((x) => {
                  const c = cats.find((k) => k.id === x.category_id);
                  const pendiente = x.classification_status === "needs_review";
                  return (
                    <div className="tx" key={x.id}>
                      <button
                        className="recent-row"
                        aria-expanded={abierto === x.id}
                        onClick={() => {
                          abrir(abierto === x.id ? "" : x.id);
                          setMensaje("");
                        }}
                      >
                        <span>
                          <b>{x.merchant_name}</b>
                          <small>
                            {x.date.split("-").reverse().join("/")} ·{" "}
                            {cuentas.find((a) => a.id === x.account_id)?.name}
                          </small>
                          <small>
                            {c?.icon} {c?.name}
                            {pendiente && <em>Por confirmar</em>}
                          </small>
                        </span>
                        <span>
                          <b className={x.type === "income" ? "positive" : ""}>
                            {x.type === "income" ? "+" : "−"}
                            {dinero(x.amount)}
                          </b>
                          <small>
                            {abierto === x.id
                              ? "Cerrar"
                              : pendiente
                                ? "Clasificar"
                                : "Editar"}
                          </small>
                        </span>
                      </button>
                      {abierto === x.id && (
                        <div className="tx-editor">
                          <small>
                            {tipos[x.type]} · {x.raw_description}
                          </small>
                          {corregir(x)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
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
                  <p>
                    Verifica la cuenta seleccionada. Si el dinero pasó entre
                    cuentas tuyas, elige «Entre mis cuentas» al confirmar la
                    categoría para excluirlo del balance.
                  </p>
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
              <form onSubmit={e => {
                e.preventDefault();
                const form = e.currentTarget, f = new FormData(form);
                const id = f.get("cuentaSaldo"), valor = f.get("actual");
                const flujo = rows.filter(x => x.account_id === id).reduce(
                  (s,x) => s + (x.type === "income" ? x.amount : -x.amount), 0);
                hacer(async () => {
                  await api({action:"opening",account_id:id,balance:valor === "" ? null : Number(valor)-flujo});
                  await cargar();
                  form.reset();
                  setMensaje("Saldo actualizado");
                });
              }}>
                <h3>Saldo actual · CLP</h3>
                <p>Elige la cuenta y escribe el saldo de hoy en pesos, sin puntos. En tarjetas anota la deuda con signo negativo. Para quitar el saldo, deja el monto vacío.</p>
                <select name="cuentaSaldo" required defaultValue="" aria-label="Cuenta del saldo">
                  <option value="" disabled>Elegir cuenta</option>
                  {elecciones(cuentas)}
                </select>
                <input type="number" step="1" name="actual" aria-label="Saldo actual" placeholder="Saldo de hoy"/>
                <small>Calculamos el saldo inicial a partir del historial. Si importas movimientos anteriores, vuelve a ajustar el saldo.</small>
                <button className="primary">Actualizar saldo</button>
              </form>
              {cuentas.filter(c=>c.type==="Crédito").map(c=><form key={c.id} onSubmit={e=>{
                e.preventDefault();
                const covered=Number(new FormData(e.currentTarget).get("covered"));
                hacer(async()=>{
                  await api({action:"setCreditShare",account_id:c.id,covered});
                  await cargar();
                  setMensaje("Saldo de terceros actualizado");
                });
              }}>
                <h3>{c.name} · deuda de terceros</h3>
                <p>Actualiza primero el saldo total de la tarjeta. Indica la parte que otra persona tiene pendiente de pago, en pesos positivos. Usa 0 cuando termine. Este ajuste reemplaza el desglose anterior y no registra un pago.</p>
                <input type="number" name="covered" aria-label="Pendiente de terceros" min="0" step="1" required placeholder="Monto pendiente" />
                <button className="primary">Guardar desglose</button>
              </form>)}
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
                  {[
                    "Banco de Chile",
                    "BancoEstado",
                    "Banco Falabella",
                    "Bci",
                    "Itaú",
                    "Santander",
                  ]
                    .filter(
                      (name) =>
                        !cuentas.some(
                          (c) => normalizar(c.name) === normalizar(name),
                        ),
                    )
                    .map((name) => (
                      <button
                        type="button"
                        key={name}
                        onClick={() =>
                          hacer(async () => {
                            const { data } = await supabase
                              .from("accounts")
                              .insert({ name, type: "Banco" })
                              .select("id")
                              .single()
                              .throwOnError();
                            setClave("");
                            setCuenta(data.id);
                            await cargar();
                            setMensaje(name + " agregado");
                          })
                        }
                      >
                        + {name}
                      </button>
                    ))}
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
                  onChange={(e) =>
                    setEdicion(cats.find((c) => c.id === e.target.value))
                  }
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
                  Cada cuenta tiene su propia clave. Crear otra solo reemplaza
                  la de esta cuenta.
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
                    if (
                      confirm("¿Reemplazar la clave de la cuenta seleccionada?")
                    )
                      hacer(async () =>
                        setClave(
                          (await api({ action: "rotate", account_id })).key,
                        ),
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
                  onClick={() => {
                    if (i === 1) historial({});
                    else ir(i);
                  }}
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
