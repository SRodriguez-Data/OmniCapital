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
  return normalizar(s)
    .replace(
      /^(?:(?:COMPRA|WEBPAY|POS|TRF|TRANSFERENCIA|RECIBIDA|ENVIADA|PAGO|POR|DEBITO|CREDITO|EN|A|DE)\s+)+/,
      "",
    )
    .replace(/\s+\d{4,}$/, "");
}
const grupos: Record<string, string> = {
  food: "UBER EATS|UBEREATS|RAPPI|PEDIDOSYA|PEDIDOS YA|MCDONALDS|STARBUCKS",
  market: "LIDER EXPRESS|LIDER|JUMBO|SANTA ISABEL|UNIMARC|TOTTUS|ACUENTA",
  travel: "COPEC|SHELL|ARAMCO|PETROBRAS|UBER|DIDI|CABIFY|METRO|BIP",
  bills: "ENEL|CHILQUINTA|ESVAL|AGUAS|MOVISTAR|ENTEL|WOM|VTR",
  health: "CRUZ VERDE|SALCOBRAND|AHUMADA",
  fun: "NETFLIX|SPOTIFY|CINEPOLIS",
  shop: "FALABELLA|PARIS|RIPLEY|MERCADO LIBRE",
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
    if (found) return result(id(code), "auto_rule", 1, title(found));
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
