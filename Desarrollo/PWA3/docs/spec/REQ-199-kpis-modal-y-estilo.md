# REQ-199 · Indicadores: detalle en ventana modal y ajustes visuales

**Estado:** Implementado · compilación 26.12.21.020 · 2026-12-21
**Origen:** ajustes de UI/UX del usuario sobre REQ-198.

## Cambios

- **Detalle en ventana modal.** Antes se abría debajo de las tarjetas y no se notaba.
  - La ventana muestra: título con icono, estado en palabras, explicación y lista que respalda el indicador; cada fila abre su equipo y cierra la ventana.
  - Se cierra con la X, tocando fuera o con Escape.
  - En el celular sale como hoja desde abajo.
- **Tarjetas redondeadas.** Radio de 14 px. Materialize y Bootstrap las dejaban cuadradas y pintaban el foco de verde azulado.
- **Tarjeta seleccionada:** borde de 2 px verde oscuro y fondo muy tenue (`#f3f9f6`), en lugar del relleno fuerte.
- **Etiqueta de certeza** (Reportado, Medido, Estimado, Pronóstico, Modelo, Analítica): arriba a la derecha, también en el celular.
- **Sin "Ver detalle":** la tarjeta completa es el botón.
- **"Inteligencia agronómica" pasa a llamarse "Recomendaciones"**, con el icono `tips_and_updates` y la etiqueta "Analítica".

## Pruebas

`test/unit/resumen-kpis.test.js` ajustada (ventana modal, nombre, etiqueta, certeza arriba, estilos). Total: 691 pruebas. Revisado en el navegador.
