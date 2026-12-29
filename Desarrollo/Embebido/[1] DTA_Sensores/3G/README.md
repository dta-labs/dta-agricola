# DTA_Sensores 3G

Red de sensores LoRa de DTA-Agrícola, 3ª generación: nodos con trama estándar, hasta 5 repetidores y el
[Gateway Universal](DTA_LoRa_Gateway_Universal_v1.1/README.md) (hasta 20 sensores, servidor `WS/v8`).

## Nomenclatura de sensores (REQ-172, 2026-12-20)

El Id va en la trama de cada nodo: `DTA-<Id>-0x<número>`, p. ej. `DTA-HT-0xF46A367`.

| Id | Sensor | Dispositivo | Antes | Firmware |
|---|---|---|---|---|
| WM | DTA-WM-01 | Tensiómetro sin base | WM | [`DTA_LoRa_WM_v1.1`](DTA_LoRa_WM_v1.1/README.md) |
| WM3 | DTA-WM-03 | Tensiómetro 3 mediciones | — | pendiente |
| HT | DTA-HT-01 | Humedad y temperatura: invernaderos y neveras | SHT (trama `DTA-SHT`) | [`DTA_LoRa_HT_v1.1`](DTA_LoRa_HT_v1.1/README.md) |
| PT | DTA-PT-01 | Presión de agua | PSI | [`DTA_LoRa_PT_v1.1`](DTA_LoRa_PT_v1.1/README.md) |
| NS | DTA-NS-01 | Nutrientes del suelo | NPK | pendiente |
| NS5 | DTA-NS-05 | Perfil del suelo | NPKML | pendiente |
| CP | DTA-CP-01 | Composta: Ms y t | — | pendiente |
| CP2 | DTA-CP-02 | Composta: Ms, pH, EC y t, NPK y fertilidad | — | pendiente |
| SCT | — | Corriente (SCT-013) | SCT | [`DTA_LoRa_SCT_v1.1`](DTA_LoRa_SCT_v1.1/README.md) |

- 🆕 **Reglas comunes de valores (REQ-186, 2026-12-21)**: humedad de suelo del WM 0–240 cb; temperatura −30 a 85 °C o **−127** (no presente / falla); humedad relativa 0–100 % o **−1** (falla); presión **−1** (falla). El SHT4x mide de −40 a 125 °C y el DS18B20 de −55 a 125 °C: la ventana es la del uso agrícola.
- Tipos heredados sin Id nuevo (humedad del suelo, %): `SHT`, `SHT4`, `Ms` (solo en la configuración del servidor).
- Compatibilidad: el gateway acepta las tramas con el nombre anterior (`DTA-SHT`, `DTA-PSI`) y el nuevo (`DTA-HT`,
  `DTA-PT`); el servidor `WS/v8` y PWA3 hacen la equivalencia de tipos (`PSI`/`Psi` = `PT`, `NPK` = `NS`, `NPKML` = `NS5`).
- Los tipos sin firmware todavía ya los acepta el gateway: WM3 con sus rangos; NS, NS5, CP y CP2 con validación
  genérica (1 a 5 valores numéricos) hasta definir sus rangos.
- Tramas: **WM** `Ms,Hr,T,Vcc` (Ms 0–240 cb con 2 decimales, Hr 0–100 % o −1, T −25–85 °C o −127 = nunca leída); **WM3**
  `Ms1,Ms2,Ms3,Hr,T,Vcc` (Ms enteros 0–240 cb, Hr 0–100 % o −1, T −25–85 °C). El firmware del WM3 necesitará
  `PAYLOAD_LEN` 26 en el núcleo común (hoy 24).
- Código de tipo del Id de prueba (`0x7E57<código><NNN>`): 1 WM, 2 PT, 3 HT, 4 SCT, 5 WM3, 6 NS, 7 NS5, 8 CP, 9 CP2.

## Equipos

- [Gateway Universal](DTA_LoRa_Gateway_Universal_v1.1/README.md) (con el firmware del ESP8266)
- [Repetidor](DTA_LoRa_Repetidor_v1.1/README.md) (no depende del tipo de sensor)
- Nodos: [WM](DTA_LoRa_WM_v1.1/README.md), [HT](DTA_LoRa_HT_v1.1/README.md), [PT](DTA_LoRa_PT_v1.1/README.md),
  [SCT](DTA_LoRa_SCT_v1.1/README.md)
