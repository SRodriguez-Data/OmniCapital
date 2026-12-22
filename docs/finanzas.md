# OmniCapital en el celular

En la versión publicada con HTTPS, abre OmniCapital en Safari y usa Compartir → Agregar a inicio. En Android abre el menú de Chrome y elige Instalar aplicación. La app necesita conexión para consultar y guardar movimientos. Solo se cachean iconos y recursos estáticos de Next.

## Activación para quien administra la aplicación

1. En una copia de prueba de Supabase, aplicar en orden `supabase/finanzas.sql` y `supabase/finanzas_claves_por_cuenta.sql`. La migración usa una transacción y crea tablas independientes de la cartera. Si ya existe algún nombre, detenerse y revisar el conflicto.
2. Mantener las variables públicas actuales de Supabase. Configurar `SUPABASE_SERVICE_ROLE_KEY` únicamente en el servidor de Next, en el mismo proyecto. Nunca incluirla en el navegador, en Git ni en Atajos. La ruta usa esa clave para validar la cuenta, registrar movimientos y gestionar claves personales.
3. En web, instalar dependencias con el archivo de bloqueo y ejecutar las pruebas y la compilación. En una vista previa con HTTPS, iniciar sesión con dos usuarios de prueba. Abrir Finanzas con ambos, registrar una compra, repetirla, confirmar la categoría y comprobar el aislamiento del historial. Probar también el acceso desde una notificación y el modo demo.
4. Tras verificar la vista previa, aplicar la migración al proyecto de destino, configurar la variable del servidor y publicar. Para volver atrás, restaurar la versión web anterior y conservar las tablas. Revocar las claves de captura antes de desactivar el módulo.

## Uso diario

- Elige Finanzas y gastos. En Ajustes crea tus cuentas en pesos chilenos. El saldo inicial es informativo. El resumen calcula flujo mensual, sin incluir ese saldo.
- Usa + para registrar una compra. En Importar puedes pegar texto o abrir un CSV o la primera hoja de un XLSX. Revisa el tipo antes de importar. Se aceptan hasta 500 filas y 3 MB. Usa fechas con año de cuatro dígitos y montos enteros.
- Ejemplo de cartola

```csv
Fecha;Glosa;Cargo;Abono
15/12/2026;COMPRA LIDER EXPRESS VINA;12.500;
16/12/2026;TRANSFERENCIA RECIBIDA DE ANA;;20.000
```

- Una transferencia recibida se registra como ingreso. Una enviada cuenta como salida. Marca cada lado de un traspaso propio como «Entre mis cuentas» para conservarlo en el historial sin contar ingresos ni gastos.
- Se omiten coincidencias de cuenta, fecha, tipo, importe y glosa normalizada en espacios y mayúsculas. Dos compras idénticas reales necesitan glosas distintas. Una notificación con texto diferente de la cartola puede pasar como otro movimiento.
- Desde Resumen o Historial toca una categoría para corregirla. Recordar crea una regla por tipo y glosa normalizada. La similitud usa hasta 300 ejemplos confirmados con aprendizaje activo. No se envían glosas a modelos externos.

## Atajos de iPhone

En Ajustes elige la cuenta de destino y crea una clave. Cópiala en ese momento. Usa una clave distinta por cuenta. Al cambiarla se invalida solo la anterior de esa cuenta. Para detener la captura, pulsa Revocar.

En Atajos, crea una automatización para el aviso bancario. Usa Obtener contenido de URL con la dirección HTTPS de tu app seguida de `/api/transactions/ingest`, método POST, encabezado `X-API-Key` con la clave personal y cuerpo JSON. Envía solo los datos de un movimiento.

```json
{"text":"Compra por $12.500 en Lider el 15/12/2026"}
```

Sin fecha se usa el día actual en Santiago. Si el banco informa más de un monto o la dirección es ambigua, usa los campos explícitos.

```json
{"date":"2026-12-15","amount":12500,"raw_description":"COMPRA LIDER EXPRESS VINA","type":"expense"}
```

Los tipos son `expense`, `income` y `transfer` (enviada). La respuesta indica cuántos registros se guardaron y cuántos se omitieron. La clave personal solo permite capturar un movimiento por petición. La aplicación web no lee el buzón; los estados de cuenta mensuales los lee el bot del correo (abajo).

## Compras con Apple Pay (automático)

Si pagas con el iPhone, cada compra se anota sola en el momento. En Atajos crea una automatización personal de tipo **Transacción** (en iOS 26 se llama **Wallet**), elige la tarjeta y marca «Ejecutar inmediatamente». Su única acción es Obtener contenido de URL hacia `/api/transactions/ingest`, método POST, encabezado `X-API-Key` con la clave de la cuenta de esa tarjeta y cuerpo JSON con dos campos de texto tomados de la entrada del atajo:

```json
{"comercio":"<Comerciante>","monto":"<Importe>"}
```

El importe se acepta tal como lo muestra Wallet (`$12.500`, `CLP 12.500`). Queda como gasto del día, hora de Santiago. La respuesta trae `mensaje` («Guardado en Finanzas: $12.500 en Lider») para mostrarlo como notificación si quieres. Una compra en otra moneda se rechaza: entra en pesos con el estado de cuenta. Usa una automatización por tarjeta, cada una con la clave de su cuenta.

Atajos solo se activa con pagos sin contacto. Lo que pagues con la tarjeta física o por internet entra con el estado de cuenta del mes. Cuando llega ese estado, una compra ya anotada al momento se reconoce aunque el banco escriba distinto el comercio: mismo tipo y monto, dentro del período del documento y hasta 3 días de diferencia, primero la más cercana. No se duplica.

## Estados de cuenta por correo (CMR y Banco Falabella)

El bot del correo (`web/scripts/leer-correo.ts`, cada 3 horas en GitHub Actions) también lee los estados de cuenta que los bancos mandan una vez al mes y pasa sus movimientos a Finanzas:

- Estado de cuenta de la tarjeta CMR (llega cerca del día 9) a la cuenta de tipo Crédito con «CMR» en el nombre.
- Cartola de la cuenta Banco Falabella (llega cerca del día 10) a la cuenta con «Falabella» en el nombre.

Para que funcione, el correo principal debe reenviar al buzón del bot los mensajes de `cmr.cl` y `bancofalabella.cl`, y deben existir los secretos `CLAVE_PDF_CMR` y `CLAVE_PDF_FALABELLA` con la clave de cada PDF. El bot reconoce el documento por su contenido; los correos promocionales de esos bancos no traen estado de cuenta y se marcan como leídos sin guardar nada.

Cómo quedan los movimientos:

- Las compras guardan la glosa del banco en mayúsculas, sin números de 7 o más dígitos (referencias, tarjetas).
- Una compra en cuotas se guarda como «C COMERCIO» por el valor de la cuota que cobra ese estado, con la fecha de su vencimiento: una por compra y por mes de pago.
- El pago de la tarjeta queda como «Pago tarjeta CMR» en ambas cuentas (gasto en Falabella, ingreso en la CMR), en la categoría «Entre mis cuentas».
- Las transferencias quedan como «Transferencia recibida» o «Transferencia enviada», sin el nombre de la otra persona. Las que son a tu propio nombre van a «Entre mis cuentas».
- La cartola se valida saldo a saldo: si no cuadra, no se guarda nada y llega un aviso por Telegram.

No se duplica lo que ya tienes: se compara con lo guardado en el mismo período (fecha, tipo, monto y las letras de la glosa; las cuotas, por mes de pago) y se cuentan los repetidos, así dos compras iguales el mismo día son dos. Si importas a mano una cartola con otras glosas para esos mismos días, puede quedar repetida.

Para cargar o revisar un PDF desde el computador:

```bash
cd web
npx tsx --env-file=../.env scripts/importar-estado.ts "ruta/al/estado.pdf" --simular   # muestra qué guardaría
npx tsx --env-file=../.env scripts/importar-estado.ts "ruta/al/estado.pdf"             # lo guarda
```
