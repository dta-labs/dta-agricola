# REQ-198 · Indicadores comprensibles, con detalle, e "Inteligencia agronómica"

**Estado:** Implementado · compilación 26.12.21.019 · 2026-12-21
**Origen:** el usuario: cada KPI debe tener un estado comprensible (p. ej. "Agua hoy 0 m³ · 3 días: 0 m³ · ahora 94 m³/h", ¿qué significa?), permitir consultar sus detalles y sumar un KPI de "Inteligencia agronómica".

## 1. Estado en palabras (`kpis.estados`, en `logic/tablero.js`)

Cada indicador tiene `{ nivel: ok | atencion | critico | info | sin-dato, texto }`. Ese texto sustituye a las notas con cifras sueltas.

| KPI | Ejemplos de estado |
|---|---|
| Inteligencia | "2 parcelas necesitan una decisión hoy" · "Ninguna parcela necesita riego hoy" · "Registra el cultivo de tus parcelas para recibir decisiones" |
| Riego | "1 equipo detenido por falla" · "2 equipos regando sin fallas" · "Ningún equipo está regando ahora" |
| Suelo | "6 sectores necesitan agua · 2 con exceso" · "Sectores activos con humedad adecuada · 2 en reposo" · "Sin sensores de suelo con lectura" |
| Agua | "Faltó agua: se aplicó 35 % de lo que pidió el cultivo en 3 días" · "El riego cubre lo que pidió el cultivo (95 %)" · "Regando ahora a 94 m³/h; aún no hay registros suficientes para el volumen" |
| Clima | El valor dice el riesgo; el estado da la mínima y la máxima |
| Sanidad | "Riesgo alto: Tizón tardío · 78 %" · "Sin avisos de plagas en 48 h" · "Ningún sensor vigila plagas: actívalas en sus alertas" |

**Agua:** el volumen "Agua hoy" se muestra solo si hoy hay agua medida en los registros. Si no, la tarjeta dice "Agua en uso" con los m³/h de los equipos que riegan; antes mostraba "0 m³" mientras se regaba.

## 2. Detalle al tocar el indicador (`kpis.detalles`)

Las tarjetas son botones. Al tocarlas, debajo se abre un panel con:
- una explicación de cómo se calcula;
- la lista de lo que respalda el indicador, donde cada fila abre su equipo.

Tocar otra vez la tarjeta, o cambiar de enfoque, cierra el panel.

| KPI | Detalle |
|---|---|
| Inteligencia | Las decisiones del motor (REQ-195), con acción, lámina y confianza |
| Riego | Equipos de riego, primero los que tienen falla y después los que riegan |
| Suelo | Cada sensor con su lectura, zona y cultivo, del más seco al más húmedo; los que están en reposo al final |
| Agua | Por pivote: m³ de hoy y comparación de 3 días, o el motivo por el que no se compara (sin caudal, sin registros, cultivo sin Kc…). Sin equipos inactivos |
| Clima | Mínima de la noche, máxima, lluvia y viento, cada uno con su riesgo |
| Sanidad | Avisos de plagas de 48 h y botón "Ver avisos" |

## 3. KPI "Inteligencia agronómica"

- **Valor:** parcelas que piden acción, de las analizadas.
- **Estado:** las que necesitan una decisión hoy.
- **Fuente:** sensor, satélite, cultivo y clima.

Lo ve cada enfoque, en su posición:

| Enfoque | Posición |
|---|---|
| Todo, Riego y Agronomía | Primero |
| Campo | Segundo |
| Administración | Último |

## Pruebas

- Nuevas: `test/unit/resumen-kpis.test.js` (4).
- Ajustadas: `resumen-fase1` y `resumen-fase2`.
- Total: 691 pruebas.
- Revisado en el navegador: panel de Agua y de Inteligencia abiertos, sin errores de JavaScript.
