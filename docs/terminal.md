# OmniCapital Terminal

La terminal es un entorno de investigación de solo lectura. Se abre en [OmniCapital Terminal](https://quantum-trader-app.vercel.app/terminal), en **Inversiones → Terminal** o en [la vista local](http://127.0.0.1:3377/terminal). La página independiente puede usarse sin iniciar sesión con las instantáneas públicas. Las posiciones personales requieren la sesión normal de OmniCapital. La aplicación no recibe archivos de importación en el servidor.

## Inicio en este equipo

1. Con el servidor local activo abre la vista local. Si está detenido, abre **Abrir Terminal.cmd** desde la carpeta del proyecto.
2. Presiona Ctrl + K o / y escribe AAPL DES, AAPL FA, AAPL DCF, PORT, RISK, MACRO, YAS, EQS, AAPL RV, BT o LEARN. Alt + 1 a Alt + 9 abre los primeros nueve módulos. Esc cierra la ayuda o la búsqueda.
3. Elige un instrumento en el monitor o escribe su nombre. Los encabezados de tabla ordenan las filas. Las flechas izquierda y derecha recorren las observaciones al enfocar el gráfico. El engranaje cambia densidad y monitor lateral.
4. PORT trabaja con hasta ocho símbolos de una moneda. Cambiar grupo restablece los pesos a partes iguales. El botón para usar símbolos conocidos copia una selección de la misma moneda en memoria. Revisa cobertura y ajusta pesos antes de interpretar. El benchmark se elige por separado.
5. Las cifras de aprendizaje y el bono son hipotéticos. Los precios son cierres. La fecha de consulta no equivale a la fecha de negociación. La antigüedad está expresada en días naturales y se advierte si el cierre supera cinco días. Este umbral visual no sustituye al calendario de cada bolsa.

## Instalación reproducible

Requiere Python 3.10 o posterior, requests, beautifulsoup4, Node compatible con Next 16 y npm. En la raíz del proyecto en Windows, para una instalación nueva:

```powershell
py -m venv .venv
.venv\Scripts\python.exe -m pip install requests beautifulsoup4
cd web
npm ci
cd ..
.venv\Scripts\python.exe scripts\terminal.py --macro --universe
cd web
npm run dev -- --hostname 127.0.0.1 --port 3377
```

Usa la configuración de lectura de la instalación existente. Python acepta SUPABASE_URL, SUPABASE_ANON_KEY y SEC_CONTACTO en el entorno o en el archivo privado .env de la raíz. En Next se conservan NEXT_PUBLIC_SUPABASE_URL y NEXT_PUBLIC_SUPABASE_ANON_KEY. El actualizador admite opcionalmente BCCH_USER, BCCH_PASS y FRED_API_KEY exclusivamente en Python. Nunca envíes esas variables al navegador. No se requiere acceso de servicio, permisos de negociación ni cambios al esquema. Ninguna clave se incluye en esta documentación.

El instalador opcional scripts/terminal_diaria.ps1 registra en Windows la tarea **OmniCapital Terminal - datos locales** a las 08:30, con red y sin ejecuciones simultáneas. Ya está instalada en el equipo de desarrollo. Para pausarla usa Deshabilitar en el Programador de tareas. No inicia el servidor. Mantén el proyecto en su ubicación y con la rama local disponible. El registro de la tarea no sustituye la verificación de cada proveedor.

Para ampliar emisores concretos usa el actualizador con símbolos en mayúscula separados por espacios, hasta 40 por ejecución. Ejemplo de desarrollo:

```powershell
.venv\Scripts\python.exe scripts\terminal.py AAPL MSFT TSLA
```

Los emisores adicionales requieren un símbolo disponible en el catálogo, una presentación compatible o ambos. En web se verifican las pruebas con npm test, la compilación con npm run build y los tipos con npx tsc --noEmit.

## Arquitectura y registro de fuentes

El proceso Python normaliza respuestas en web/.terminal, excluida de Git. Reemplaza archivos de forma atómica y conserva la última copia legible si falla una fuente. El lector Next en /api/terminal ofrece catálogo y macro sin parámetros, y una ficha con precios y estados mediante symbol. Lee solo nombres validados, limita consultas por origen mediante el limitador existente y permite caché privada de cinco minutos. Ante ausencia de precios locales consulta las tablas de mercado con acceso anónimo. La interfaz Provider en web/src/lib/terminal/provider.ts separa index y load de los componentes. Los cálculos puros residen en model.ts y reutilizan quant.ts. Las importaciones existen solo en la pestaña abierta. El navegador conserva en memoria los instrumentos consultados hasta salir o recargar. Tras una actualización diaria recarga la vista.

| Fuente | Datos y unidades | Frecuencia, caché y alcance |
|---|---|---|
| Minero de OmniCapital, Yahoo Finance vía las tablas fundamentales, precios_historicos, dividendos y series_meta | Empresas, ratios, precio local por título, capitalización en millones. CLP o USD | Cierres diarios diferidos, no intradía. Hasta 800 observaciones por instrumento. Caché de precios 6 h y catálogo 12 h. Los mercados pueden cerrar en días diferentes. Sin nueva suscripción ni redistribución de archivos. |
| [SEC EDGAR](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | Company Facts en US GAAP, submissions y listado de emisores. USD millones y acciones en millones | Hasta 8 cierres anuales, formularios 10-K y 10-K/A, períodos de flujo de 345 a 380 días. Caché 24 h, identificación 7 días. Consultas secuenciales, identificación de contacto y pausa de 0,5 segundos. Se omiten etiquetas ausentes. No cubre automáticamente 20-F ni IFRS. |
| [Banco Mundial](https://datahelpdesk.worldbank.org/knowledgebase/articles/898599-indicator-api-queries) | PIB nominal USD corrientes, inflación IPC anual y desempleo en %. Chile, Estados Unidos, Brasil, Perú y México | Anual. 31 de diciembre representa el año, no la fecha de publicación. Caché 48 h. Revisiones posibles. |
| [Tesoro de EE. UU.](https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_yield_curve) | Curva par nominal, % anual de 1 mes a 30 años | Días hábiles del año en curso. Caché 12 h. No es curva spot. |
| [Banco Central de Chile](https://si3.bcentral.cl/estadisticas/Principal1/Web_Services/documentacion.html) | BDE opcional para TPM, tipo de cambio e IMACEC | Requiere credenciales propias y verificar códigos vigentes. Caché 12 h. No validado con credenciales en este equipo. |
| [FRED](https://fred.stlouisfed.org/docs/api/fred/series_observations.html) | DGS1, DGS2, DGS5, DGS10 y DGS30 en % | Opcional, clave personal, hasta 500 observaciones diarias. Caché 12 h. |
| [Indicadores diarios del BCCh](https://si3.bcentral.cl/Indicadoressiete/secure/Indicadoresdiarios.aspx) | Tablas públicas de dólar observado, UF, cobre USD/libra y TPM. IPC mensual, IMACEC interanual, PIB trimestral encadenado base 2018 y tasa de desocupación INE | Caché 12 h. Se conservan las fechas diarias previas, se excluyen fechas futuras y se identifica el último día de cada período mensual o trimestral. Si la UF abre en el año siguiente se usa el dato fechado de portada. |
| [CMF Chile](https://www.cmfchile.cl/) y archivos del usuario | Importación local normalizada. Sin conector directo a CMF | Se conserva la fecha de cada observación. No se supone verificación externa. |

El retraso exacto depende de la publicación y las revisiones de cada fuente. El pie informa fechas de corte y disponibilidad. Una actualización puede ser parcial aun si el proceso termina. La API no entrega los archivos de configuración ni el catálogo auxiliar de identificadores internos.

## Importar datos

Primera hoja XLSX o CSV de hasta 2 MB y 10.000 observaciones. Una fecha válida por fila, sin duplicados ni fechas futuras. Usa punto decimal, sin símbolos ni separadores de miles. Los encabezados son exactos. Los siguientes ejemplos son ficticios.

```csv
date,close
2025-01-02,100
2025-01-03,102
```

Los precios sustituyen en memoria la serie del símbolo activo y deben usar su moneda. Se deshabilita la reinversión sin dividendos verificados. Para importar indicadores emplea una serie por archivo:

```csv
date,name,value,unit,freq
2025-01-31,Ejemplo,100,Índice,Mensual
2025-02-28,Ejemplo,103,Índice,Mensual
```

Para estados anuales selecciona un emisor USD e importa date y las columnas disponibles entre sales, gross, ebit, pretax, tax, income, assets, current, cash, liabilities, payable, short, long, paper, equity, shares, cfo, cfi, cff, capex, da. Importes y acciones en millones. CAPEX y D&A positivos. No se convierte automáticamente una cartola ni se supone equivalencia entre CLP y USD. El engranaje permite retirar todas las importaciones.

## Convenciones y límites

- FA usa la presentación más reciente por etiqueta y cierre. La fecha indicada es la última entre las partidas. La comparación horizontal divide la diferencia por la magnitud anterior. El análisis vertical usa activos en balance y ventas en resultados y flujos. Los retornos sobre capital usan saldos medios. ROIC aproxima impuestos con impuestos sobre resultado antes de impuestos y deuda con tramos de largo plazo más papel comercial disponible, menos caja. Los datos corregidos no representan una base histórica punto en el tiempo.
- RV agrupa por sector y muestra medianas positivas sin el emisor activo. No homologa contabilidades. EQS utiliza el retorno y beta reportados por el proveedor. Revisar moneda antes de comparar capitalización.
- DCF proyecta cinco ejercicios a fin de año. CAPM determina el costo patrimonial. WACC supone pesos de mercado constantes y descuenta FCFF. La deuda nueva altera el FCFE informativo. El [valor de continuidad](https://pages.stern.nyu.edu/~adamodar/New_Home_Page/valquestions/termvalue.html) requiere flujo positivo y crecimiento inferior al WACC. No ajusta automáticamente minoritarios, dilución, arrendamientos ni caja operativa. Revisa supuestos y moneda. Bancos y aseguradoras identificados quedan fuera del modelo operativo.
- PORT usa retornos diarios en fechas comunes, sin interpolación. Dividendos opcionales reinvertidos en fecha ex si existe cierre. El benchmark debe compartir moneda. Anualización de 252 sesiones. Markowitz aproxima 15 soluciones por gradiente proyectado en el simplex, sin cortos. No garantiza rendimientos futuros. RISK usa percentil empírico de cola izquierda al 5 %, normal paramétrica y simulación por remuestreo independiente con semilla fija.
- BT aplica la señal del cierre anterior en el cierre siguiente, cobra costos por lado y no liquida al final. La referencia no descuenta comisiones. No se utilizan fundamentales revisados para señales. Permanecen sesgos por selección del universo actual, disponibilidad, supervivencia y ajustes de datos.
- YAS resuelve la TIR por bisección para pagos iguales y redención a la par en fecha de cupón. Sin interés corrido, opciones ni riesgo de impago. MACRO compara períodos exactos y usa el último registro del mes o de diciembre para el cambio anual. Las tasas se comparan en puntos porcentuales y los niveles mediante variación relativa.

La vista no invoca rutas de órdenes, pagos, agentes de trading ni escritura de cartera. La versión web lee las instantáneas desde el contenedor privado terminal-research (current.json) cuando falta la copia local. El servidor mantiene una caché de cinco minutos. La tarea de GitHub Actions se programa para las 12:42 UTC y conserva los últimos datos disponibles si un proveedor falla. Solo sincroniza el catálogo, informes públicos seleccionados y series macroeconómicas. Las fechas de cada fuente determinan la vigencia.

En Finanzas, el desglose de tarjetas requiere sesión y titularidad de la cuenta. Se guarda por usuario y tarjeta en el contenedor privado finance-credit-shares, separado de la investigación pública. El patrimonio personal descuenta la parte propia. Si hay abonos posteriores que requieren conciliación, actualiza el saldo total y el importe pendiente de terceros en Ajustes.
