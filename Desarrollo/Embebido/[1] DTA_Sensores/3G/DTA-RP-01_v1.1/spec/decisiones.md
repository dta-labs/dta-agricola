# Registro de decisiones

| Id | Fecha | Decisión | Motivo |
|---|---|---|---|
| D-R01 | 2026-12-20 | **Inundación controlada sin rutas:** el repetidor reenvía cualquier trama DTA válida una sola vez, sin tabla de rutas ni campos nuevos en la trama. | Funciona con los nodos y el gateway existentes sin cambiar el protocolo, con poca RAM, y sin configurar cada repetidor. |
| D-R02 | 2026-12-20 | **Anti-duplicados por firma** (CRC16 sin TTL ni CS, 20 firmas, 30 s). Una trama repetida con el mismo TTL o mayor, 2 s o más después, es una retransmisión y se reenvía. | Evita la tormenta entre repetidores. Sin la excepción, un dato perdido más adelante nunca volvería a pasar por el repetidor aunque el nodo lo reintentara. Las copias que rebotan desde otro repetidor siempre traen un TTL menor. |
| D-R03 | 2026-12-20 | **Espera antes de reenviar:** dato 800 ms + 0–400 ms; confirmación 50–350 ms. La confirmación del gateway cancela los datos en espera del mismo nodo. | El gateway confirma a los 500 ms; reenviar antes choca con esa confirmación. La parte aleatoria separa a repetidores vecinos. |
| D-R04 | 2026-12-20 | **TTL = saltos restantes:** se reenvía con TTL − 1; con 0 no se reenvía. El nodo envía 5 y el gateway confirma con 5, así que hay como máximo 5 repetidores en cada sentido. | Requisito: llegar hasta 5 saltos. El nodo calcula sus saltos con el TTL de la confirmación. |
| D-R05 | 2026-12-20 | Sin watchdog y sin bajo consumo: el repetidor escucha siempre. | El watchdog no funciona en los Pro Mini del proyecto; un repetidor dormido pierde tramas. |
| D-R06 | 2026-12-21 | Radio reconfigurado cada 10 min y `endPacket(true)` + espera del tiempo en el aire. | Mismo problema que los nodos (D-N11): el RFM95 se reinicia por caídas breves sin reiniciar el AVR y `endPacket()` esperaba sin límite. |
