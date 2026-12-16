export type Tipo = "income" | "expense" | "transfer";
export type Entrada = {
  date: string;
  type: Tipo;
  raw_description: string;
  amount: number;
};
export type Categoria = {
  id: string;
  code: string | null;
  name: string;
  icon: string;
  color: string;
};
export type Cuenta = {
  id: string;
  name: string;
  type: string;
  balance: number | null;
  share?: CreditShare|null;
  shareError?:boolean;
};
export type Movimiento = Entrada & {
  id: string;
  account_id: string;
  category_id: string;
  merchant_name: string;
  classification_status: string;
  confidence_score: number;
};
export type Regla = {
  id: string;
  keyword_pattern: string;
  category_id: string;
  merchant_name: string;
  match_type: "contains" | "regex" | "exact";
};
export function normalizar(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}
export function patron(s: string) {
  return normalizar(s.split(" · ref ")[0])
    .replace(
      /^(?:(?:COMPRA|WEBPAY|POS|TRF|TRANSFERENCIA|RECIBIDA|ENVIADA|PAGO|POR|DEBITO|CREDITO|EN|A|DE)\s+)+/,
      "",
    )
    .replace(/\s+\d{4,}$/, "");
}
export function admiteRegla(e: Entrada) {
  const key = patron(e.raw_description);
  return e.type === "expense" && key.length >= 3 && /[A-Z]/.test(key)
    && !/^(?:PAGO|COMPRA|POS|CON DEBITO|CON TARJETA|DEBITO|MERCADO PAGO|MERCADOPAGO|MERPAGO|PRONTOPAGA|WEBPAY|TRANSFERENCIA|GIRO EN CAJAVECINA|COMISION POR TRANSFERENCIA|ENTRE MIS CUENTAS)$/.test(key)
    && !/\b(?:TRF|TRANSFERENCIA|TEF)\b/.test(normalizar(e.raw_description));
}
const grupos: Record<string, string> = {
  food: "UBER EATS|UBEREATS|RAPPI|PEDIDOSYA|PEDIDOS YA|MCDONALDS|MC DONALDS|STARBUCKS|KFC|KENTUCKY FRIED|SUSHI|PIZZA|MELTPIZZAS|RESTAURANTE|SANDWICH|CAFETERIA|BURGER KING|SUBWAY|PAPA JOHNS|DUNKIN",
  market: "LIDER EXPRESS|LIDER|JUMBO|SANTA ISABEL|UNIMARC|TOTTUS|ACUENTA|STA ISABEL|ALVI|MINIMARKET|SUPERMERCADO|SUPERMARKET|MAGIC MARKET|MAGICMARKET",
  travel: "COPEC|SHELL|ARAMCO|PETROBRAS|UBER|DIDI|CABIFY|METRO|BIP|TUR BUS|TURBUS|PASAJEBUS|FLIXBUS|JETSMART|UBERRIDES",
  bills: "ENEL|CHILQUINTA|ESVAL|AGUAS|MOVISTAR|ENTEL|WOM|VTR",
  health: "CRUZ VERDE|SALCOBRAND|AHUMADA|FONASA|FARMACIA|FARMACIAS|CLINICA|DOCTOR SIMI",
  fun: "NETFLIX|SPOTIFY|CINEPOLIS|CINEMARK|YOUTUBE",
  exercise: "SMART FIT|SMARTFIT|GIMNASIO|GIMNASIOS",
  digital: "APPLE COM BILL|GOOGLE PLAY|ICLOUD|OPENAI|CHATGPT|GOOGLE ONE",
  shop: "FALABELLA|PARIS|RIPLEY|MERCADO LIBRE|ALIEXPRESS|TEMU|ZARA|LIBRERIA|SODIMAC",
};
const title = (s: string) =>
  s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
function similitud(a: string, b: string) {
  const pares = (s: string) =>
    new Set(Array.from(s.slice(1), (_, i) => s.slice(i, i + 2)));
  const x = pares(a),
    y = pares(b);
  return (2 * [...x].filter((p) => y.has(p)).length) / (x.size + y.size || 1);
}
export function clasificar(
  e: Entrada,
  cats: Pick<Categoria, "id" | "code">[],
  rules: Regla[],
  examples: Pick<Movimiento, "raw_description" | "category_id" | "type">[],
  cuenta?: string,
) {
  const key = patron(e.raw_description),
    name = title(key) || e.raw_description;
  const id = (code: string) => cats.find((c) => c.code === code)!.id;
  const result = (
    category_id: string,
    classification_status: string,
    confidence_score: number,
    merchant_name = name,
    matched_rule: string | null = null,
  ) => ({
    merchant_name,
    category_id,
    confidence_score,
    classification_status,
    matched_rule,
  });
  // Las excepciones privadas se limitan a la cuenta y a la glosa completa.
  const especial = (cat: string) => cats.some(c => c.id === cat && (c.code === "investment" || c.code === "third_party"));
  if (cuenta) {
    const base = "account:" + cuenta + ":" + e.type + ":" + normalizar(e.raw_description.split(" · ref ")[0]) + ":";
    for (const monto of [String(e.amount), "*"]) {
      const r = rules.find(r => r.match_type === "exact" && r.keyword_pattern === base + monto && especial(r.category_id));
      if (r) return result(r.category_id, "auto_rule", 1, r.merchant_name, r.id);
    }
  }
  rules = rules.filter(r => !especial(r.category_id) && !r.keyword_pattern.startsWith("account:"));
  examples = examples.filter(x => !especial(x.category_id));
  if (e.type === "expense" && !admiteRegla(e))
    return result(id("other"), "needs_review", 0);
  const rule =
    rules.find((r) => r.match_type === "exact" && (e.type + ":" + key === r.keyword_pattern || key === r.keyword_pattern)) ??
    rules.find((r) => {
      if (r.match_type === "contains") return key.includes(r.keyword_pattern);
      if (r.match_type !== "regex") return false;
      try {
        return new RegExp(r.keyword_pattern, "i").test(key);
      } catch {
        return false;
      }
    });
  if (rule)
    return result(
      rule.category_id,
      "auto_rule",
      1,
      rule.merchant_name,
      rule.id,
    );
  if (
    e.type === "transfer" ||
    /\b(TRF|TRANSFERENCIA)\b/.test(normalizar(e.raw_description))
  )
    return result(
      id(e.type === "income" ? "income" : "transfer"),
      "needs_review",
      0,
    );
  if (e.type === "income") return result(id("income"), "auto_rule", 1);
  for (const [code, words] of Object.entries(grupos)) {
    const found = words
      .split("|")
      .find((w) => (" " + key + " ").includes(" " + w + " "));
    if (found && cats.some(c => c.code === code)) return result(id(code), "auto_rule", 1, title(found));
  }
  const scores = new Map<string, number>();
  for (const x of examples)
    if (x.type === e.type && key.length >= 5) {
      const score = similitud(key, patron(x.raw_description));
      scores.set(
        x.category_id,
        Math.max(score, scores.get(x.category_id) ?? 0),
      );
    }
  const [best, next] = [...scores].sort((a, b) => b[1] - a[1]);
  if (best && best[1] >= 0.75 && best[1] - (next?.[1] ?? 0) > 0.08)
    return result(best[0], "auto_ai", best[1]);
  return result(id("other"), "needs_review", Math.min(0.74, best?.[1] ?? 0));
}
export function resumen(rows: Entrada[]) {
  let ingresos = 0,
    gastos = 0;
  for (const r of rows)
    if (r.type === "income") ingresos += r.amount;
    else gastos += r.amount;
  return { ingresos, gastos, neto: ingresos - gastos };
}

export type CreditShare = {covered:number;date:string;label?:string;remaining?:number;installment?:number};
export function creditBreakdown(balance:number, share:CreditShare|null, rows:Movimiento[], third?:string){
  const debt=Math.max(0,-balance);
  if(!share)return {debt,other:0,personal:debt,review:false};
  const movements=rows.filter(x=>x.date>share.date);
  // La deuda informada ya incluye las cuotas futuras de la compra.
  const charges=movements.filter(x=>x.category_id===third&&x.type!=="income");
  const included=charges.filter(x=>share.label&&normalizar(x.raw_description).split(" ").includes(normalizar(share.label))&&Math.abs(x.amount-(share.installment??0))<=3).slice(0,share.remaining??0).reduce((a,x)=>a+x.amount,0);
  const gross=Math.max(0,-balance-included);
  const other=share.covered+charges.reduce((s,x)=>s+x.amount,0)-included;
  const review=other>gross||movements.some(x=>x.type==="income"&&other>0);
  return {debt:gross,other:Math.min(gross,other),personal:Math.max(0,gross-other),review};
}
