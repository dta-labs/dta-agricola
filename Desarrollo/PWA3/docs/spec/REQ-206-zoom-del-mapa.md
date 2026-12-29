# REQ-206 · Zoom del mapa más allá del límite

**Estado:** Implementado · compilación 26.12.22.004 · 2026-12-22
**Origen:** el usuario: el mapa de Leaflet no deja acercar más y se pierden detalles. Propuso tres variantes: cambiar de proveedor, un "zoom ficticio" o una mezcla de ambas.

## Diagnóstico

- **El tope no era del proveedor sino de la configuración.** La capa de Esri World Imagery se creaba sin `maxZoom`, y Leaflet la dejaba en su valor por defecto: 18.
- **Imagen que existe en Esri** (consulta del 22 de diciembre de 2026, servicio `tilemap`):

  | Zona | Último nivel con imagen |
  |---|---|
  | Delicias, Cuauhtémoc, Jiménez | 18 (~0.5 m por píxel) |
  | Ciudad de Chihuahua, Ojinaga | 19 |
  | Las cinco zonas | No hay nivel 20 |

- **Ningún proveedor gratuito** tiene en esas zonas una imagen más nítida y actualizada con frecuencia:
  - la imagen frecuente (Sentinel-2, cada ~5 días) es de 10 m, y la app ya la usa para el NDVI;
  - la submétrica se actualiza cada 1 a 3 años.

## Solución (variante mixta, sin costo)

1. **Imagen real hasta donde exista.** Al acercarse al nivel 18 o más, la app pregunta una vez por zona (tesela de nivel 12) si Esri tiene niveles 19 y 20 (`satelite.urlDisponibilidadEsri`, `nivelNativo`), y usa el último disponible (`maxNativeZoom`).
2. **Zoom ampliado hasta 21.** Pasado ese nivel, Leaflet agranda la última imagen. A diferencia de un zoom del navegador, parcelas, sensores, pivotes y estaciones siguen alineados sobre la imagen y no se piden teselas inexistentes (cuadros grises "sin imagen").
3. **Aviso honesto.** Abajo a la izquierda aparece "Imagen ampliada ×N · sin más detalle" mientras se amplía.
4. Los grupos de estaciones se separan hasta el nivel 18, no hasta el ampliado.
5. CSP: `connect-src` agrega `https://server.arcgisonline.com`.

## Pendiente opcional (variante 1)

Un proveedor con imagen más reciente requiere una cuenta con clave (token):
- Mapbox Satellite: plan gratuito de unas 200 mil teselas al mes.
- MapTiler Satellite.

Se podría ofrecer como capa alternativa si se consigue la clave. Antes hay que verificar que su imagen en las zonas de los clientes sea mejor que la de Esri.

## Pruebas

`test/unit/mapa-zoom.test.js` (3). Total: 699 pruebas. Revisado en el navegador: zoom 21, solo se piden teselas hasta el nivel 18 y el aviso dice "×8".
