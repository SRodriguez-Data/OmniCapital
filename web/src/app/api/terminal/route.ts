import type { Instrument } from "@/lib/terminal/model";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { rateLimit } from "@/lib/rateLimit";
import { supabase } from "@/lib/supabase";

const root = path.join(process.cwd(), ".terminal");
type PublicBundle=Record<string,{asOf:string;data:unknown}>;
let last:{expires:number;bundle:PublicBundle}|undefined;
let inflight:Promise<PublicBundle>|undefined;
async function remote(){
  if(last && last.expires>Date.now())return last.bundle;
  if(inflight)return inflight;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)return {};
  inflight=(async()=>{
    const headers:Record<string,string>={apikey:key};
    if(key.startsWith("ey"))headers.Authorization="Bearer "+key;
    const response=await fetch(url+"/storage/v1/object/authenticated/terminal-research/current.json",
      {headers,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error("Datos no disponibles");
    const bundle=await response.json() as PublicBundle;
    if(!bundle.catalog)throw Error("Catálogo incompleto");
    last={bundle,expires:Date.now()+300000};
    return bundle;
  })().catch(()=>last?.bundle??{}).finally(()=>{inflight=undefined});
  return inflight;
}
async function cache(name: string) {
  try {
    return JSON.parse(await readFile(path.join(root, name + ".json"), "utf8"));
  } catch {
    if(name.startsWith("px-"))return null;
    const bundle:PublicBundle=await remote();
    return bundle[name]??null;
  }
}
async function history(ticker: string) {
  const local = await cache("px-" + ticker);
  if (local) return local;
  const [prices, div, meta] = await Promise.all([
    supabase
      .from("precios_historicos")
      .select("date,close")
      .eq("ticker", ticker)
      .order("date", { ascending: false })
      .limit(800),
    supabase
      .from("dividendos")
      .select("fecha,monto")
      .eq("ticker", ticker)
      .order("fecha", { ascending: false })
      .limit(500),
    supabase
      .from("series_meta")
      .select("dividendos_revisados")
      .eq("ticker", ticker)
      .maybeSingle(),
  ]);
  if (!prices.data?.length) return null;
  return {
    asOf: new Date().toISOString(),
    data: {
      prices: prices.data
        .reverse()
        .filter((x) => x.close > 0)
        .map((x) => [String(x.date).slice(0, 10), Number(x.close)]),
      dividends: div.data ?? [],
      checked: div.error ? null : (meta.data?.dividendos_revisados ?? null),
    },
  };
}
export async function GET(req: Request) {
  if (!rateLimit(req, "terminal", 90))
    return Response.json(
      { error: "Límite de consultas. Espera un minuto." },
      { status: 429 },
    );
  const s = new URL(req.url).searchParams.get("symbol");
  const send = (x: unknown) =>
    Response.json(x, { headers: { "Cache-Control": "private, max-age=300" } });
  try {
    if (!s) {
      const names = await readdir(root).catch(() => [] as string[]);
      if(!names.includes("catalog.json")){
        const bundle=await remote();
        names.push(...Object.keys(bundle).map(k=>k+".json"));
        if(!names.includes("catalog.json"))return Response.json({error:"Sin catálogo de investigación"},{status:503});
      }
      const series = await Promise.all(
        names
          .filter((x) => /^macro-[\w.-]+\.json$/.test(x))
          .map((x) => cache(x.slice(0, -5))),
      );
      const catalog = await cache("catalog");
      const issuers = await Promise.all(
        names
          .filter((x) => /^issuer-[A-Z0-9.-]+\.json$/.test(x))
          .map((x) => cache(x.slice(0, -5))),
      );
      const rows: Instrument[] = catalog?.data ?? [];
      for (const x of issuers)
        if (x?.data && !rows.some((row) => row.symbol === x.data.symbol))
          rows.push({
            ...x.data,
            market: [...new Set(x.data.market.split(", "))].join(", "),
          });
      return send({
        catalog: rows,
        asOf: catalog?.asOf,
        macro: series
          .filter(Boolean)
          .flatMap((p) =>
            p.data.map((r: object) => ({ ...r, updated: p.asOf })),
          ),
      });
    }
    if (!/^[A-Z0-9][A-Z0-9.-]{0,18}$/.test(s))
      return Response.json({ error: "Símbolo inválido" }, { status: 400 });
    const [sec, prices] = await Promise.all([
      cache("sec-" + s),
      history(s).catch(() => null),
    ]);
    return send({ sec, prices });
  } catch {
    return Response.json({ error: "Proveedor no disponible" }, { status: 503 });
  }
}
