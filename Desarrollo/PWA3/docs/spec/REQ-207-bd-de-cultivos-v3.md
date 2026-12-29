# REQ-207 · BD de cultivos v3 (PWA + AgroSat)

**Estado:** Implementado · compilación 26.12.22.005 · 2026-12-22
**Origen:** el usuario pidió unificar la BD de cultivos de la PWA (`/cultivos`) con la de AgroSat (`cultivos.json` v2.3), corregirla y ampliarla: alfalfa, pino, zacate, mezquite, roble, café, banana, plátano, caña, cardamomo, hortalizas y legumbres por separado, mango, aguacate, berries por separado y los cultivos de la carpeta de Drive (arroz, piña, cacao, apio, repollo, melón, sandía, calabaza, chilaca, papa de invierno…).

## Decisiones (confirmadas por el usuario)

- Una sola fuente: Firebase `/cultivos`, que también lee AgroSat.
- Perennes: un cultivo con dos variantes (`_est` establecimiento, plan en días; `_prod` producción, plan por meses), con el mismo `culture`.
- Hortalizas, leguminosas y berries: una ficha por especie y un campo `grupo` para filtrar.
- Se publica directo (sin estado "por validar").

## Diagnóstico de la BD anterior

- **Umbrales copiados**: en AgroSat todas las plagas de un cultivo tenían el mismo rango (p. ej. humedad de suelo 70–100 % para un pulgón); en la PWA había Tmáx 100 (agave) y Tmín > Tmáx (caña).
- **Nombres con punto** (`Trips (Frankliniella spp.)`, `Diatraea spp.`): Firebase no acepta `.` en una clave, así que esas alertas nunca se podían guardar en el sensor.
- **Planes de plantilla**: rangos al revés (`-30~-45`), "2~3 años" (la app lo leía como día 2), `-15~20`, "12~24 meses", "Desmonte" y "Aplicar en corona" en cereales, dosis de N excesivas, riegos de 80–150 mm.
- **Plagas mal asignadas**: "Barrenador del tronco" en papa, gorgojos de almacén como plagas de campo, "Mosca de la cebblanca", vid y jalapeño sin plagas.

## Solución

### Datos (`datos/cultivos/`, fuera del hosting)

- `fuente/plagas.py`: **126** plagas, enfermedades, nematodos y fisiopatías escritas una vez, con condiciones favorables propias (T, HR y, solo en patógenos de suelo, humedad de suelo), síntomas ("qué buscar") y manejo (umbral y acciones).
- `fuente/cultivos.py`: **81** fichas (71 especificaciones; los frutales generan dos variantes).
- `fuente/generar.py`: arma los planes con las etapas FAO-56 de cada cultivo y la lámina por riego según raíz y p; conserva de AgroSat v2.3 los Kc, la raíz, p y los índices; **valida** todo (rangos, días, nombres, variantes) antes de escribir `cultivos.json`.
- Esquema compatible con v2.3 (mismos campos) más `variante`, `grupo`, `subgrupo`, `cientifico`, `familia`, `ciclo`, `siembra`, `etapas`, `satelite`, `temperaturas`, `horasFrio`, `nutricion`, `densidad`, `revision`, y en cada plaga `id`, `cientifico`, `tipo`, `organo`, `manejo`, `aliases`. Detalle en `datos/cultivos/README.md`.

### PWA

- `logic/cultivos.js`:
  - `catalogoUnico` deja un cultivo por nombre en los selectores (sin `metadata`), con las plagas de todas sus variantes, y prefiere la variante con plan en días para programar el riego.
  - Otras funciones nuevas: `cultivoPorNombre`, `alertasConNombresActuales`, `prepararFichaCompleta` (tipo, dosis, margen en días o meses, plagas y datos técnicos), `rangoTexto`, `nombreVariante`.
  - Se corrige "Nuéz" → "Nuez".
- `core.js`:
  - El catálogo crudo se corrige (REQ-151) y luego se unifica.
  - Al abrir un sensor, las alertas con nombres anteriores pasan al nombre actual.
  - El Resumen carga el catálogo cuando hay parcelas y se lo pasa al tablero.
- Fichas técnicas:
  - Filtro por grupo.
  - Pestañas: Plan (con tipo, margen y dosis, y meses en los perennes), Plagas y enfermedades (qué buscar, cuándo y dónde, condiciones de riesgo, manejo) y Datos técnicos.
- Alertas del sensor: los síntomas aparecen como texto de ayuda al pasar sobre cada plaga.
- `logic/decision.js`:
  - El Kc por etapa de la ficha manda sobre la tabla interna, así que los cultivos nuevos (pino, mango…) también tienen recomendación.
  - El umbral de "vigor bajo" sale del NDVI esperado del cultivo.
- `firebase.json`: `datos/**` fuera del hosting.

### Cloud Functions

- `findCulture` junta las plagas de las variantes con el mismo nombre e ignora `metadata`.
- `findDisease` también busca por `aliases`, así que las alertas ya activadas siguen funcionando.

## Pruebas

`test/unit/cultivos-bd-v3.test.js` (12) cubre:

- validez de toda la BD;
- presencia de los cultivos pedidos;
- compatibilidad con los nombres anteriores;
- `catalogoUnico`, la migración de alertas y la ficha completa;
- el Kc de la ficha en las decisiones, las Cloud Functions y el filtro por grupo.

Se ajustó `nombres-cultivos.test.js` (la corrección se aplica al catálogo crudo). Total: 711 pruebas.

## Despliegue

1. Importar `datos/cultivos/cultivos.json` en `/cultivos` (reemplaza el nodo; hacer antes un respaldo con "Exportar JSON").
2. Desplegar Cloud Functions (`firebase deploy --only functions`).
3. Publicar la PWA.

## Límites

- El catálogo pesa ~730 KB (antes ~93 KB). Se lee solo al abrir selectores o fichas, o cuando el Resumen tiene parcelas.
- Las dosis y los umbrales son de referencia regional (FAO-56, INIFAP, SENASICA): deben ajustarse con análisis de suelo y foliar y con la experiencia local.
- No se pudo revisar el código de AgroSat. Los campos que ya leía no cambian, pero una plaga ahora puede no traer `Msmin/Msmax` (o `Tmin`…) cuando esa variable no condiciona el riesgo.
