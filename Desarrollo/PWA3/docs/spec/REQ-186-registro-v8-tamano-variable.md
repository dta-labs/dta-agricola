# REQ-186 - Registro versión 8 de tamaño variable y códigos de error comunes

| Campo | Valor |
|---|---|
| Estado | **Implementado** (2026-12-21) |
| Alcance | `WS/v8` (`lib/RecordV8.php`, `SensorDbUpdater`, `NeveraDbUpdater`, `SystemSettings::sensorTypes`), `logic/registro.js` (nuevo) + `core.js` (lectura de logs), `functions/registro.js` + `functions/index.js`, firmware 3G v1.261221002 (WM, PT, HT, gateway) |
| Pruebas | 6 en `test/unit/registro-v8.test.js`; 14 en `WS/v8/test/Req186Test.php`; firmware: WM +2, PT +1, HT y gateway ajustadas |
| Compilacion | `26.12.21.006`, ajustes en `26.12.21.007` |
| Relacionado | REQ-169 (20 sensores), REQ-173 (WM3), REQ-185 |

**Pedido**: no fijar 80 posiciones; guardar en cada registro `sensorCounter`, `sensorList` y `version`; reglas comunes:
WM 0–240, T −30 a 85 o −127, Hr 0–100 o −1, presión −1 = error. `data=[]`: crea uno si no hay registros; si el último
está vacío, solo actualiza `date` (decisión: si tiene valores no se toca).

**Registro versión 8** (decisiones del usuario: un arreglo por sensor; una sola T en cada envío y Tmin/Tmax/Tprom en
el resumen; también neveras, invernaderos y SCT):

```
"version": 8, "sensorCounter": 3, "sensorList": ["WM", "PT", "HT"],
"dataRaw": "[[30,50,15,0.07,1,4.0],[350,3.8],[55,4.5,3.9]]"
```

| Tipo | Cada envío | Resumen del día |
|---|---|---|
| WM, SHT, SHT4, Ms, NS, NS5, CP, CP2… | Ms, Hr, T, ETc, UF, Vcc | Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc |
| WM3 | Ms1, Ms2, Ms3, Hr, T, ETc, UF, Vcc | Ms1, Ms2, Ms3, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc |
| PT | psi, Vcc | psi, Vcc |
| HT, SHT2 | Hr, T, Vcc | Hr, Tmin, Tmax, Tprom, Vcc |
| SCT, Irms, Fl | V1, V2, Vcc | — |
| Contact | V1, Vcc | — |

`null` = sin dato; −127 / −1 = error del sensor.

**Lectura en la app y en las alertas**: `DTALogic.registro.aFormatoAnterior(registro, tipoSistema)` convierte un registro
versión 8 al formato anterior (red de sensores: 8 valores por sensor y `dataWM3`; neveras/SCT: 3 valores por sensor)
en el momento de leer de Firebase (`logsV8()` en `core.js`: escucha del último registro, historial, U. Frío). Así las
vistas no cambian y los registros anteriores (sin `version`) se leen igual. Las Cloud Functions usan la misma
función (`functions/registro.js`, copia idéntica verificada por la prueba).

**Ajustes (26.12.21.007)**
- La red de sensores se entrega como texto (`["30","50",…,"NaN"]`), igual que escribía WS/v7: `convertStrToJSON`
  (historial) fallaba con números. `convertStrToJSON` ahora intenta primero `JSON.parse`.
- Códigos de error: no pasan a los valores (gráficas y alertas los tomarían como lecturas); van en `log.fallas`
  = `{"<índice>": ["Hr", "T", "psi"]}` y la tarjeta de la nevera/invernadero muestra **Falla del sensor** (tono alerta)
  en lugar de "Sin lectura" o "-1 % Hr".
- Resumen del día (`logs` de redes de sensores) con los mismos campos que cada envío: `version`, `sensorCounter`,
  `sensorList`, `dataRaw`, `signal`, `qos`, `reception` y `lo` (estos cuatro, los del último registro del día).
- Probado en el navegador con Firebase simulado: red de sensores (WM, PT, HT, WM3) y nevera (SHT2, Psi, Irms) con
  registros versión 8, en vivo e historial, sin errores.

**Para publicar**: subir `WS/v8`, desplegar Cloud Functions y publicar PWA3 **juntos** (la app anterior no entiende los
registros versión 8); cargar firmware v1.261221002 en WM, PT, HT y gateway.
