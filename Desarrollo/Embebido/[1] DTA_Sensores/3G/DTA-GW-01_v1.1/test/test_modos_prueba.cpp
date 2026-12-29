// Modo de prueba del gateway (D-050): un byte, TEST_MODE, con un bit por prueba.
//   0x01 comunicaciones por WiFi · 0x02 comunicaciones por GSM · 0x04 sistema (respuesta de prueba)

TEST_CASE(modo_0_produccion_wifi_y_gsm_de_respaldo_sin_traza) {
  readyGateway();
  CHECK_EQ((int) TEST_MODE, 0);                                 // Así se entrega el firmware
  CHECK_EQ(commChannel(), 'a');
  CHECK(!traceComm());
  CHECK(!simulatedServer());
  espSerial.wifiState = 1;                                      // Sin WiFi: va por GSM
  comunicaciones();
  CHECK_EQ(lastChannel, 'g');
  CHECK(!contains(Serial.out, "→ "));
}

TEST_CASE(modo_bits_se_combinan) {
  testMode = 0x01; CHECK_EQ(commChannel(), 'w'); CHECK(traceComm()); CHECK(!simulatedServer());
  testMode = 0x02; CHECK_EQ(commChannel(), 'g'); CHECK(traceComm()); CHECK(!simulatedServer());
  testMode = 0x03; CHECK_EQ(commChannel(), 'a'); CHECK(traceComm());
  testMode = 0x04; CHECK_EQ(commChannel(), 'a'); CHECK(!traceComm()); CHECK(simulatedServer());
  testMode = 0x05; CHECK_EQ(commChannel(), 'w'); CHECK(traceComm()); CHECK(!simulatedServer());
  testMode = 0x06; CHECK_EQ(commChannel(), 'g'); CHECK(traceComm()); CHECK(!simulatedServer());
  testMode = 0;
}

// ---------- 0x01 / 0x02: comunicaciones ----------

TEST_CASE(modo_1_solo_wifi_con_traza) {
  readyGateway();
  espSerial.wifiState = 2;
  testMode = TEST_COMM_WIFI;
  comunicaciones();
  CHECK(serverOk);
  CHECK_EQ((int) espSerial.urls.size(), 1);
  CHECK(gprs.urls.empty());
  CHECK_EQ(lastChannel, 'w');
  CHECK(contains(Serial.out, "→ [ESP] #ST,861234567890123"));
  CHECK(contains(Serial.out, "← [ESP] #ST,2,"));
  CHECK(contains(Serial.out, "← [ESP] #R,200,"));
}

TEST_CASE(modo_1_solo_wifi_sin_wifi_no_usa_gsm) {
  readyGateway();
  espSerial.wifiState = 1;                                      // Configurada pero sin conexión
  testMode = TEST_COMM_WIFI;
  comunicaciones();
  CHECK(gprs.urls.empty());
  CHECK(!serverOk);
  CHECK_EQ(commError, 1);
  CHECK_EQ(lastChannel, 'w');
  CHECK(contains(Serial.out, "solo WiFi"));
}

TEST_CASE(modo_2_solo_gsm_con_traza) {
  readyGateway();
  espSerial.wifiState = 2;                                      // Aunque haya WiFi
  testMode = TEST_COMM_GSM;
  comunicaciones();
  CHECK(espSerial.urls.empty());
  CHECK_EQ((int) gprs.urls.size(), 1);
  CHECK_EQ(lastChannel, 'g');
  CHECK(serverOk);
  CHECK(contains(Serial.out, "→ AT+HTTPACTION=0"));
  CHECK(contains(Serial.out, "ms] "));                          // ← [ms] respuesta
}

// ---------- 0x04: sistema (servidor simulado) ----------

TEST_CASE(modo_4_no_envia_y_aplica_la_respuesta_por_defecto) {
  readyGateway();
  testMode = TEST_SYSTEM;
  comunicaciones();
  CHECK(gprs.urls.empty() && espSerial.urls.empty());           // No envía nada
  CHECK(serverOk);
  CHECK_EQ(lastChannel, 't');
  CHECK_EQ(cfg.mode, 5);
  CHECK_EQ(cfg.count, 4);
  CHECK_EQ(idOf(0), "0x7E571001");
  CHECK(contains(Serial.out, "[prueba] GET http://dtaamerica.com/ws/v8/sensor.php?id=000000000000000&data=["));
  CHECK(contains(Serial.out, "&cn=t"));
}

TEST_CASE(modo_4_aplica_la_respuesta_escrita) {
  readyGateway();
  testMode = TEST_SYSTEM;
  Serial.in = "\"10\"0xA1\"0xB2\"\r\n";
  comunicaciones();
  CHECK_EQ(cfg.mode, 10);
  CHECK_EQ(cfg.count, 2);
  CHECK(contains(Serial.out, "[prueba] Respuesta que se aplica: \"10\"0xA1\"0xB2\""));
}

TEST_CASE(modo_4_respuesta_invalida_no_cambia_nada) {
  readyGateway();                                               // Lista 0xA1,0xB2,0xC3, modo 5
  testMode = TEST_SYSTEM;
  Serial.in = "hola\n";
  comunicaciones();
  CHECK(!serverOk);
  CHECK_EQ(cfg.count, 3);
  CHECK_EQ(commError, 0);                                       // Sin red: no cuenta errores ni reinicia
}

TEST_CASE(modo_4_sigue_confirmando_a_los_nodos) {
  readyGateway();
  testMode = TEST_SYSTEM;
  loraOk = true;
  LoRa.rx.push_back(nodeFrame("DTA-SHT-0xA1"));                 // Llega durante la espera
  comunicaciones();
  CHECK_EQ(LoRa.sent.size(), 1u);
  CHECK(LoRa.sent[0].rfind("DTA-SHT-0xA1,a,", 0) == 0);
}

// ---------- 0x05 / 0x06: sistema + comunicaciones ----------

TEST_CASE(modo_5_envia_por_wifi_y_aplica_la_respuesta_de_prueba) {
  readyGateway();
  espSerial.wifiState = 2;
  espSerial.body = "\"3\"0xD4\"";                                // Lo que responde el servidor real
  testMode = TEST_SYSTEM | TEST_COMM_WIFI;
  Serial.in = "\"15\"0xA1\"0xB2\"\n";
  comunicaciones();
  CHECK_EQ((int) espSerial.urls.size(), 1);                     // Sí envía, por WiFi
  CHECK(gprs.urls.empty());
  CHECK(serverOk);
  CHECK_EQ(cfg.mode, 15);                                       // Se aplica la de prueba, no la del servidor
  CHECK_EQ(idOf(1), "0xB2");
  CHECK(contains(Serial.out, "[prueba] Respuesta del servidor (no se aplica): \"3\"0xD4\""));
  CHECK(contains(Serial.out, "← [ESP] #R,200,"));
}

TEST_CASE(modo_6_envia_por_gsm_y_aplica_la_respuesta_por_defecto) {
  readyGateway();
  espSerial.wifiState = 2;
  testMode = TEST_SYSTEM | TEST_COMM_GSM;
  comunicaciones();
  CHECK(espSerial.urls.empty());
  CHECK_EQ((int) gprs.urls.size(), 1);                          // Sí envía, por GSM
  CHECK(serverOk);
  CHECK_EQ(cfg.count, 4);                                       // TEST_SERVER_RESPONSE
  CHECK_EQ(idOf(3), "0x7E574001");
  CHECK(contains(Serial.out, "[prueba] Respuesta del servidor (no se aplica): +HTTPREAD:"));
  CHECK(contains(Serial.out, "→ AT+HTTPREAD"));
}

TEST_CASE(modo_6_si_falla_el_servidor_no_se_aplica_nada) {        // La prueba de comunicación debe mostrar la falla
  readyGateway();
  testMode = TEST_SYSTEM | TEST_COMM_GSM;
  gprs.body = "<html>Error</html>";                            // El servidor responde mal
  comunicaciones();
  CHECK(!serverOk);
  CHECK_EQ(cfg.count, 3);
  CHECK(!contains(Serial.out, "[prueba] Respuesta que se aplica"));
}
