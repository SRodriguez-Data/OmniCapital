import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { clasificar, type Entrada } from "@/lib/finanzas/motor";
import { comprobante, validar } from "@/lib/finanzas/cartola";
import { AvisoWallet, compraWallet } from "@/lib/finanzas/wallet";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (data: object, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
// "mensaje" repite el error para que el atajo del iPhone muestre siempre el mismo campo
const fail = (error: string, status = 400) => json({ error, mensaje: error }, status);

export async function POST(request: Request) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/i)?.[1];
  const key = request.headers.get("x-api-key");
  if (!token && !key)
    return fail("Inicia sesión o usa una clave personal.", 401);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secret)
    return fail("Falta configurar Finanzas en el servidor.", 503);
  const db = createClient(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    let user_id: string, account_id: string;
    if (key) {
      const { data } = await db
        .from("finance_keys")
        .select("user_id,account_id")
        .eq("digest", hash(key))
        .maybeSingle();
      if (!data) return fail("Clave inválida.", 401);
      user_id = data.user_id;
      account_id = data.account_id;
    } else {
      const {
        data: { user },
      } = await db.auth.getUser(token!);
      if (!user) return fail("Vuelve a iniciar sesión.", 401);
      user_id = user.id;
      account_id = "";
    }
    const reader = request.body?.getReader();
    if (!reader) return fail("Faltan datos.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 500000) {
        await reader.cancel();
        return fail("Archivo demasiado grande.", 413);
      }
      chunks.push(value);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString()) ?? {};
    if (!key) {
      if (typeof body.account_id !== "string") return fail("Elige una cuenta.");
      if (body.action === "revoke") {
        await db
          .from("finance_keys")
          .delete()
          .eq("user_id", user_id)
          .eq("account_id", body.account_id)
          .throwOnError();
        return json({ revoked: true });
      }
      const { data } = await db
        .from("accounts")
        .select("id,type")
        .eq("user_id", user_id)
        .eq("id", body.account_id)
        .maybeSingle();
      if (!data) return fail("Cuenta inválida.", 403);
      account_id = data.id;
      if(body.action === "creditShare" || body.action === "setCreditShare"){
        if(data.type!=="Crédito")return fail("Elige una tarjeta de crédito");
        const store=db.storage.from("finance-credit-shares");
        const path=user_id+"/"+account_id+".json";
        if(body.action==="setCreditShare"){
          const covered=body.covered;
          if(!Number.isSafeInteger(covered)||covered<0||covered>999999999999)return fail("Importe inválido.");
          const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(new Date());
          const {error}=await store.upload(path,JSON.stringify({covered,date}),{upsert:true,contentType:"application/json",cacheControl:"0"});
          if(error)return fail("No se pudo guardar el importe de terceros.",503);
          return json({updated:true});
        }
        const {data:files,error}=await store.list(user_id,{search:account_id+".json"});
        if(error)return fail("No se pudo comprobar el saldo de terceros.",503);
        if(!files.some(f=>f.name===account_id+".json"))return json({share:null});
        const {data:file,error:readError}=await store.download(path);
        if(readError||!file)return fail("No se pudo leer el saldo de terceros.",503);
        return json({share:JSON.parse(await file.text())});
      }
      if (body.action === "opening") {
        const balance = body.balance;
        if (balance !== null && (!Number.isSafeInteger(balance) || Math.abs(balance) > 999999999999))
          return fail("Saldo fuera de rango.");
        await db.from("accounts").update({ balance }).eq("user_id", user_id).eq("id", account_id)
          .select("id").single().throwOnError();
        return json({ updated: true });
      }
      if (body.action === "rotate") {
        const personal = randomBytes(32).toString("hex");
        await db
          .from("finance_keys")
          .upsert({ user_id, account_id, digest: hash(personal) }, { onConflict: "user_id,account_id" })
          .throwOnError();
        return json({ key: personal });
      }
    } else if (body.action)
      return fail("La clave solo permite registrar movimientos.", 403);
    let entries: Entrada[];
    // Compra con Apple Pay desde Atajos: { comercio, monto } tal como los muestra Wallet
    const wallet = body.comercio !== undefined || body.monto !== undefined;
    if (wallet) {
      try {
        entries = [compraWallet(body)];
      } catch (e) {
        return fail(e instanceof AvisoWallet ? e.message : "Revisa el comercio y el importe.");
      }
    } else {
      try {
        const list =
          typeof body.text === "string"
            ? [comprobante(body.text)]
            : (body.rows ?? [body]);
        if (!Array.isArray(list) || !list.length || list.length > (key ? 1 : 500))
          return fail("Cantidad de movimientos inválida.");
        entries = list.map(validar);
      } catch {
        return fail(
          "Revisa fecha, monto CLP, tipo y glosa. Para texto usa un comprobante con un único monto.",
        );
      }
    }
    const [categories, rules, examples] = await Promise.all([
      db
        .from("categories")
        .select("id,code")
        .eq("user_id", user_id)
        .throwOnError(),
      db
        .from("merchant_rules")
        .select("*")
        .eq("user_id", user_id)
        .order("hit_count", { ascending: false })
        .throwOnError(),
      db
        .from("transactions")
        .select("category_id,raw_description,type")
        .eq("user_id", user_id)
        .eq("classification_status", "confirmed")
        .eq("learn",true)
        .order("date", { ascending: false })
        .limit(300)
        .throwOnError(),
    ]);
    const rows = entries.map((e) => ({
      ...e,
      user_id,
      account_id,
      ...clasificar(e, categories.data, rules.data, examples.data, account_id),
      dedup_hash: hash(
        JSON.stringify([
          e.date,
          e.type,
          e.amount,
          e.raw_description.toUpperCase().replace(/\s+/g, " "),
        ]),
      ),
    }));
    const { data } = await db
      .from("transactions")
      .upsert(rows, {
        onConflict: "user_id,account_id,dedup_hash",
        ignoreDuplicates: true,
      })
      .select("id")
      .throwOnError();
    const saved = data.length;
    if (wallet) {
      const e = entries[0];
      const monto = "$" + e.amount.toLocaleString("es-CL");
      return json({
        saved,
        duplicates: rows.length - saved,
        mensaje: saved
          ? `Guardado en Finanzas: ${monto} en ${e.raw_description}`
          : `Ya estaba en Finanzas: ${monto} en ${e.raw_description}`,
      });
    }
    return json({ saved, duplicates: rows.length - saved });
  } catch (error) {
    return error instanceof SyntaxError
      ? fail("JSON inválido.")
      : fail(
          "No se pudo completar la operación. Revisa la conexión y la configuración de Finanzas.",
          503,
        );
  }
}
