/**
 * Importa a Finanzas un estado de cuenta en PDF que ya tienes en el computador: el de la tarjeta CMR o la cartola de la
 * cuenta Banco Falabella (los mismos que lee el bot del correo cada mes). Sirve para un mes que no llegó por correo.
 * Abre el PDF con las CLAVE_PDF_* del .env, no duplica lo que ya está guardado y muestra el detalle solo aquí.
 *
 *   npx tsx --env-file=../.env scripts/importar-estado.ts "../Cartolas/…/estado.pdf" --simular   # muestra qué guardaría
 *   npx tsx --env-file=../.env scripts/importar-estado.ts "../Cartolas/…/estado.pdf"             # lo guarda
 */
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { leerEstadoBancario, paginasDePdf } from '../src/lib/finanzas/estados';
import { cuentaDelEstado, importarEstado } from '../src/lib/finanzas/guardar';
import { abrirPdf, clavesPdf } from './claves-pdf.mjs';

const args = process.argv.slice(2);
const simular = args.includes('--simular');
const archivos = args.filter(a => !a.startsWith('--'));

async function main() {
  if (!archivos.length) throw new Error('Indica la ruta del PDF.');
  const url = (process.env.SUPABASE_URL ?? '').trim();
  const key = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
  const usuario = (process.env.AGENTE_USUARIO ?? '').trim();
  if (!url || !key) throw new Error('Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (usa --env-file=../.env).');
  const db = createClient(url, key, { auth: { persistSession: false } });
  const dueno = usuario || await (async () => {
    const { data } = await db.from('accounts').select('user_id').throwOnError();
    const ids = [...new Set((data ?? []).map(r => r.user_id as string))];
    if (ids.length !== 1) throw new Error('Hay cuentas de varios usuarios: define AGENTE_USUARIO.');
    return ids[0];
  })();

  for (const archivo of archivos) {
    const doc = await abrirPdf(fs.readFileSync(archivo), clavesPdf([]));
    const estado = leerEstadoBancario(await paginasDePdf(doc));
    if (!estado) { console.log(`${archivo}: no es un estado de cuenta CMR ni una cartola de Banco Falabella.`); continue; }
    const cuenta = await cuentaDelEstado(db, dueno, estado.banco);
    if (!cuenta) { console.log(`${estado.banco}: no encontré una sola cuenta de Finanzas para este documento.`); continue; }
    const r = await importarEstado(db, dueno, cuenta.id, estado, { simular });
    console.log(`${cuenta.name} (${estado.desde} a ${estado.hasta}): ${estado.movimientos.length} movimientos, ${r.yaEstaban} ya estaban, ` +
      `${simular ? `guardaría ${r.nuevos.length}` : `guardé ${r.guardados}`}${estado.sinLeer ? `, ${estado.sinLeer} filas sin leer` : ''}.`);
    for (const m of r.nuevos) console.log(`  ${m.date}  ${m.type.padEnd(8)} ${String(m.amount).padStart(9)}  ${m.raw_description}${m.interno ? '  (entre mis cuentas)' : ''}`);
  }
}

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
