import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clasificar,
  creditBreakdown,
  type Movimiento,
  patron,
  resumen,
  type Entrada,
  type Regla,
} from "../src/lib/finanzas/motor";
import { leer, filas, comprobante, validar } from "../src/lib/finanzas/cartola";

const cats = "market food travel bills health fun shop income transfer other"
  .split(" ")
  .map((code) => ({ code, id: code }));
const compra = (raw_description: string): Entrada => ({
  raw_description,
  amount: 10000,
  type: "expense",
  date: "2026-12-15",
});
const auto = (s: string) => clasificar(compra(s), cats, [], []);
test("prefijos, acentos, precedencia y límites de palabra", () => {
  assert.equal(
    auto("POS WEBPAY COMPRA LÍDER EXPRESS VIÑA").merchant_name,
    "Lider Express",
  );
  assert.equal(auto("Uber Eats").category_id, "food");
  assert.equal(auto("UBER").category_id, "travel");
  assert.equal(auto("LIDERAZGO").classification_status, "needs_review");
  for (const s of ["Santa Isabel", "Copec", "Rappi", "Enel", "Cruz Verde"])
    assert.equal(auto(s).confidence_score, 1);
});
test("aprende la corrección antes del diccionario", () => {
  const r: Regla = {
    id: "42",
    merchant_name: "Uber",
    keyword_pattern: patron("POS UBER 123456"),
    match_type: "exact",
    category_id: "shop",
  };
  assert.equal(
    clasificar(compra("WEBPAY UBER"), cats, [r], []).category_id,
    "shop",
  );
  assert.equal(
    clasificar(compra("UBER EATS"), cats, [r], []).category_id,
    "food",
  );
});
test("similitud suficiente y empate ambiguo", () => {
  const x = { ...compra("Panaderia San Pablo"), category_id: "food" };
  const y = compra("Panaderia San Pablo 2");
  assert.equal(clasificar(y, cats, [], [x]).classification_status, "auto_ai");
  assert.equal(
    clasificar(y, cats, [], [x, { ...x, category_id: "shop" }])
      .classification_status,
    "needs_review",
  );
});
test("transferencia personal siempre se revisa inicialmente", () => {
  const x = comprobante("Transferencia recibida de Juan por $20.000");
  assert.equal(x.type, "income");
  assert.equal(
    clasificar(x, cats, [], []).classification_status,
    "needs_review",
  );
  assert.equal(comprobante("Compra por $1.500 en Lider").amount, 1500);
  assert.throws(() => comprobante("Compra $100 saldo $900"));
});
test("cartola chilena y balance", () => {
  const rows = leer(
    "Fecha;Glosa;Cargo;Abono\n15/12/2026;Lider;1.200;\n16/12/2026;Juan;;10.000\n17/12/2026;TRF Ana;500;",
  );
  assert.deepEqual(resumen(rows), {
    ingresos: 10000,
    gastos: 1700,
    neto: 8300,
  });
  assert.equal(rows[2].type, "transfer");
  assert.equal(
    filas([[new Date("2026-12-15"), "Café", -100]])[0].date,
    "2026-12-15",
  );
  assert.equal(leer('2026-12-15,"Café, Pan",-1200')[0].amount, 1200);
});
test("rechaza fechas y montos inválidos", () => {
  assert.throws(() => leer("31/02/2026;Compra;500"));
  assert.throws(() => validar({ ...compra("Lider"), amount: -10 }));
  assert.throws(() =>
    leer("Fecha;Glosa;Cargo;Abono\n15/12/2026;Doble;200;300"),
  );
});

test("Banco de Chile: monto repetido en el cuerpo y tabla, destino Falabella",()=>{
 const x=leer("Le ha transferido $4.000, Datos de la transferencia RUT 12345678-9 Cuenta 000111222 Banco Banco Falabella Fecha 02/06/2026 Monto $4.000 ID TEF_SIMULADO1")[0]
 assert.equal(x.amount,4000)
 assert.equal(x.type,"income")
 assert.equal(x.date,"2026-06-02")
 assert.match(x.raw_description,/Banco Falabella/)
 assert.doesNotMatch(x.raw_description,/12345678|000111222/)
})
test("Dos avisos por el mismo monto pueden ser movimientos diferentes",()=>{
 const recibido=comprobante("Ha instruido una transferencia de fondos a su cuenta Banco de destino Banco Estado Monto transferencia $2.500 Fecha 01-06-2026 Número de operación 123456")
 const enviado=comprobante("Acabas de realizar una Transferencia Electrónica Monto transferido: $2.500 Desde: N° de TEF: 765432 Fecha y Hora de TEF: 01/06/2026 10:00 Hacia: Nombre Ejemplo")
 assert.equal(recibido.type,"income")
 assert.equal(enviado.type,"transfer")
 assert.equal(enviado.amount,recibido.amount)
 assert.match(recibido.raw_description,/BancoEstado/)
 assert.doesNotMatch(enviado.raw_description,/Ejemplo/)
 assert.throws(()=>comprobante("Le ha transferido $5.000 Datos de la transferencia Banco Banco Falabella Fecha 01/06/2026 Monto $6.000 ID TEF_SIMULADO"))
})

import { panel } from "../src/lib/finanzas/panel";
test("las excepciones se limitan por cuenta, glosa y monto", () => {
  const c = [...cats,{id:"t",code:"third_party"}];
  const regla:Regla = {id:"r",match_type:"exact",merchant_name:"Tienda",category_id:"t",
    keyword_pattern:"account:a:expense:TIENDA:10000"};
  const aplicar = (cuenta:string, monto:number, palabra="TIENDA",r=regla) =>
    clasificar({...compra(palabra),amount:monto},c,[r],[],cuenta).category_id;
  assert.equal(aplicar("a",10000),"t");
  assert.notEqual(aplicar("b",10000),"t");
  assert.notEqual(aplicar("a",9000),"t");
  assert.notEqual(aplicar("a",10000,"OTRA TIENDA"),"t");
  assert.equal(aplicar("a",500,"TIENDA",{...regla,keyword_pattern:"account:a:expense:TIENDA:*"}),"t");
});
test("aportes, retiros y pagos de terceros no alteran ahorro ni gráficos", () => {
  const rows = ["income","shop","i","i","t","internal"].map((category_id,n) => ({
    ...compra("Tienda"),category_id,id:String(n),merchant_name:"Tienda",account_id:"a",
    amount:[100,30,40,10,20,60][n],type: n===0||n===3 ? "income" as const : "expense" as const,
    confidence_score:1,classification_status:"confirmed"
  }));
  const p = panel(rows,"2026-12","","internal","i","t");
  assert.equal(p.actual.neto,70);
  assert.equal(p.aportes,30);
  assert.equal(p.cuentas[0].total,30);
  assert.equal(p.categorias.length,1);
});

test("Tarjeta compartida separa deuda, cuotas ya financiadas y mantención", () => {
  const share = { covered:800, date:"2026-12-14", label:"TIENDA", remaining:4, installment:200 };
  const row: Movimiento = {...compra("TIENDA 2/6"), id:"1", account_id:"card", category_id:"third",
    merchant_name:"TIENDA", confidence_score:1, classification_status:"confirmed", amount:200};
  const split = creditBreakdown(-1210, share, [row, {...row, id:"2", amount:10, raw_description:"Mantención"}], "third");
  assert.deepEqual(split,{debt:1010, other:810, personal:200, review:false});
  assert.deepEqual(creditBreakdown(-1000,share,[{...row,date:share.date}],"third"),
    {debt:1000,other:800,personal:200,review:false});
  assert.equal(creditBreakdown(-1000,null,[]).personal,1000);
  assert.equal(creditBreakdown(-800,share,[{...row,type:"income"}],"third").review,true);
  assert.equal(creditBreakdown(-700,share,[]).review,true);
});
