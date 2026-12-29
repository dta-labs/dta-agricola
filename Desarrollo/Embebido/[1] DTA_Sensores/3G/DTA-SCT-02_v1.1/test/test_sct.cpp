// Pruebas propias del nodo SCT: Id único, dos fases, trama Irms1,Irms2,Vcc.

inline void resetNodeSensors() {
  mock::irms[0] = mock::irms[1] = 0;
  i_actual[0] = i_actual[1] = 0;
  setupSCT();
  sctChannels = SCT_CHANNELS;
}

TEST_CASE(sct_id_persistente_unico) {                          // Antes: 42000001 en todos los SCT
  resetNode();
  setupIdentity();
  CHECK(contains(nodeHeader, "DTA-SCT-0x"));
  CHECK(!contains(nodeHeader, "42000001"));
  CHECK_EQ((int) strlen(nodeHeader), 18);
}

TEST_CASE(sct_id_de_la_version_anterior_es_valido) {
  resetNode();
  CHECK(setNodeHeader(PSTR(NODE_TYPE), "42000001"));
  CHECK_EQ(nodeHeader, "DTA-SCT-0x42000001");
}

TEST_CASE(sct_dos_fases_sin_desbordar_la_memoria) {             // i_actual[0] escribía fuera del arreglo
  CHECK_EQ((int) (sizeof(i_actual) / sizeof(i_actual[0])), 2);
}

TEST_CASE(sct_trama_completa_y_confirmada) {
  resetNode();
  setupIdentity();
  mock::irms[0] = 12.34;
  mock::irms[1] = 0.6;                                          // Bajo el umbral: 0
  gatewayAnswers(10, 5);
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
  std::string body = std::string(nodeHeader) + ",d,5,12.3,0.0,3.3,";
  CHECK_EQ(LoRa.sent[0], body + std::to_string(checksumOf(body)));
  CHECK_EQ((int) nodeTimer, 10);
  CHECK_EQ(mock::powerDown8s, 75);
}

TEST_CASE(sct_transmite_en_cada_ciclo) {
  resetNode();
  setupIdentity();
  gatewayAnswers(10, 5);
  for (int i = 0; i < 3; i++) loop();
  CHECK_EQ((int) LoRa.sent.size(), 3);
}

TEST_CASE(sct_sin_confirmacion_3_intentos_y_duerme) {           // Antes: hasta 11 intentos de 30 s
  resetNode();
  setupIdentity();
  loop();
  CHECK_EQ((int) LoRa.sent.size(), TX_RETRIES);
  CHECK(mock::powerDown8s > 0);
}

TEST_CASE(sct_con_un_solo_sensor_envia_menos_1_en_la_fase_2) {   // WS/v7 REQ-170
  resetNode();
  setupIdentity();
  sctChannels = 1;
  mock::irms[0] = 7.25;
  mock::irms[1] = 30.0;                                         // No se lee
  gatewayAnswers(10, 5);
  loop();
  std::string body = std::string(nodeHeader) + ",d,5,7.2,-1,3.3,";
  CHECK_EQ(LoRa.sent[0], body + std::to_string(checksumOf(body)));
}

TEST_CASE(sct_modo_prueba_id_y_valores_simulados) {               // D-N09
  resetNode();
  testMode = true;
  setupIdentity();
  CHECK_EQ(nodeHeader, "DTA-SCT-0x7E574001");
  mock::irms[0] = 99;                                           // El sensor real no se usa
  gatewayAnswers(10, 5);
  loop();
  loop();
  std::string a = "DTA-SCT-0x7E574001,d,5,4.0,2.0,3.8,";
  std::string b = "DTA-SCT-0x7E574001,d,5,4.8,2.6,3.8,";
  CHECK_EQ(LoRa.sent[0], a + std::to_string(checksumOf(a)));
  CHECK_EQ(LoRa.sent[1], b + std::to_string(checksumOf(b)));
}

TEST_CASE(sct_modo_prueba_con_un_sensor_fase_2_menos_1) {
  resetNode();
  testMode = true;
  sctChannels = 1;
  setupIdentity();
  gatewayAnswers(10, 5);
  loop();
  CHECK(contains(LoRa.sent[0], ",4.0,-1,3.8,"));
}
