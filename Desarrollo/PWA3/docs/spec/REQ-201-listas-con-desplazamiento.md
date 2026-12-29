# REQ-201 · Decisiones de hoy y Mis cultivos: todo de una vez, en un cuadro con desplazamiento

**Estado:** Implementado · compilación 26.12.21.022 · 2026-12-21
**Origen:** ajustes de UI/UX del usuario.

## Cambios

- **Todo de una vez.** "Decisiones de hoy" y "Mis cultivos" muestran todos sus elementos. Se quitaron "Ver todas las parcelas" y "Ver todos".
  - Las decisiones que piden acción y los cultivos con problemas siguen saliendo primero, porque ya vienen ordenados.
  - "Ninguna parcela necesita riego hoy" y "Tus N cultivos están sin problemas" quedan como resumen encima de la lista.
- **Cuadro de alto fijo con desplazamiento** (`.tablero-lista-fija`): 560 px de alto máximo, 62 % de la pantalla en el celular. Las listas largas ya no estiran la página.
- **Franja de color en Mis cultivos**, como en las decisiones:

  | Estado del cultivo | Color |
  |---|---|
  | Helada | Rojo |
  | Seco | Naranja |
  | Exceso de agua | Azul |
  | Adecuado | Verde |
  | Reposo | Índigo |
  | Sin dato | Gris |

## Pruebas

1 nueva en `test/unit/resumen-kpis.test.js`; ajustadas `resumen-fase2` y `resumen-decision`. Total: 694 pruebas. Revisado en el navegador: el cuadro de decisiones mide 560 px con un contenido de 1,621 px que se desplaza.
