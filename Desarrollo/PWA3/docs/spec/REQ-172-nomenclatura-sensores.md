# REQ-172 - Nomenclatura de sensores (Id nuevos con compatibilidad)

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-20) |
| Alcance | `logic/nomenclatura.js` (nuevo), `logic/equipos.js` (`normalizarSistema`), `index.html` (opciones de tipo) |
| Pruebas | 6 en `test/unit/nomenclatura.test.js` |
| Compilacion | `26.12.20.001` |
| Relacionado | Servidor `WS/v8` (`lib/SensorType.php`), firmware `Embebido/[1] DTA_Sensores/3G` |

**Nomenclatura** (el Id va en la trama de cada nodo: `DTA-<Id>-0x<número>`):

| Id | Sensor | Dispositivo | Nombre anterior |
|---|---|---|---|
| WM | DTA-WM-01 | Tensiómetro sin base | WM |
| WM3 | DTA-WM-03 | Tensiómetro 3 mediciones | — |
| HT | DTA-HT-01 | Humedad y temperatura: invernaderos y neveras | — |
| PT | DTA-PT-01 | Presión de agua | Psi (PSI en el servidor) |
| NS | DTA-NS-01 | Nutrientes del suelo | NPK |
| NS5 | DTA-NS-05 | Perfil del suelo | NPKML |
| CP | DTA-CP-01 | Composta: Ms y t | — |
| CP2 | DTA-CP-02 | Composta: Ms, pH, EC y t, NPK y fertilidad | — |

Tipos heredados sin Id nuevo (humedad del suelo, %): `SHT`, `SHT4`, `Ms`.

**Cambios**:
- `logic/nomenclatura.js`: catálogo, `canonico()` (nombre anterior → Id), `interno()` (Id → nombre que usan las
  plantillas), `mismo()`, `etiqueta()` y `normalizarSensores()`.
- Al leer un equipo (`normalizarSistema`) los tipos con el Id nuevo (`NS`, `NS5`, `PT`) se convierten en memoria al
  nombre interno (`NPK`, `NPKML`, `Psi`): todas las plantillas y reglas siguen funcionando sin cambios. El original
  de Firebase no se modifica.
- Las opciones de tipo de sensor muestran el Id: Perfil del suelo (NS5), Nutrientes (NS), Tensiómetro (WM),
  presión (PT). Los valores guardados no cambian.

**Por qué se sigue guardando el nombre anterior**: los equipos en campo usan el servidor `WS/v7`, que solo conoce
`NPK`, `NPKML`, `SHT4`, `WM`, `Ms`. `WS/v8` entiende los dos nombres; cuando todos los equipos usen v8 se puede
pasar a guardar el Id nuevo.

**Pendiente**: el WM3 ya se da de alta (REQ-173); HT, CP y CP2 aún no se pueden dar de alta desde la app (falta definir qué valores envía cada
uno y cómo mostrarlos). Confirmar si `SHT2` (neveras) equivale a `HT` e `Irms` a `SCT`.
