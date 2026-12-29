// Especificación: spec/funciones.md §1 setup() y §2 loop()

// ---------- setup() ----------

// D-017: sin watchdog (el bootloader de la placa no soporta el reinicio por watchdog)
TEST_CASE(setup_no_activa_el_watchdog) {
  resetNode();
  setup();
  CHECK_EQ(mock::wdtArmCount, 0);
  CHECK(mock::indexOf("sht.begin") >= 0);
  CHECK(mock::indexOf("lora.begin") >= 0);
}

TEST_CASE(setup_sin_eeprom_usa_frecuencia_por_defecto) {
  resetNode();
  setup();
  CHECK_EQ(TIMER, DEFAULT_TIMER);
}

TEST_CASE(setup_recupera_frecuencia_de_eeprom) {
  resetNode();
  nodeCfg.serial = 0xABCDEF12;
  nodeCfg.timer = 10;
  saveNodeConfig();
  nodeCfg.timer = DEFAULT_TIMER;
  setup();
  CHECK_EQ(TIMER, 10);
}

TEST_CASE(setup_limita_frecuencia_guardada_fuera_de_rango) {
  resetNode();
  nodeCfg.timer = 250;
  saveNodeConfig();
  setup();
  CHECK_EQ(TIMER, MAX_TIMER);
  resetNode();
  nodeCfg.timer = 0;
  saveNodeConfig();
  setup();
  CHECK_EQ(TIMER, MIN_TIMER);
}

TEST_CASE(setup_arma_id_con_serie_del_sensor_y_la_guarda) {
  resetNode();
  setup();
  CHECK_EQ(NODE_ID, "DTA-HT-0xABCDEF12");
  NodeConfig saved;
  EEPROM.get(EE_ADDR_CFG, saved);
  CHECK_EQ(saved.serial, 0xABCDEF12u);
}

TEST_CASE(setup_sensor_ausente_usa_id_guardado) {
  resetNode();
  nodeCfg.serial = 0x1234ABCD;
  saveNodeConfig();
  sht4.present = false;
  setup();
  CHECK(!sensorOk);
  CHECK_EQ(NODE_ID, "DTA-HT-0x1234ABCD");
}

TEST_CASE(setup_sensor_ausente_sin_id_guardado_deja_id_vacio) {
  resetNode();
  sht4.present = false;
  setup();
  CHECK_EQ(NODE_ID[0], '\0');
}

TEST_CASE(setup_falla_de_lora_no_detiene_el_nodo) {
  resetNode();
  LoRa.beginOk = false;
  setup();                                                    // Debe regresar
  CHECK(!loraOk);
  CHECK_EQ(mock::count("lora.begin"), LORA_INIT_RETRIES);
}

TEST_CASE(setup_siembra_aleatorio) {
  resetNode();
  setup();
  CHECK(mock::indexOf("randomSeed") >= 0);
}

// ---------- loop() ----------

TEST_CASE(loop_primer_ciclo_transmite_y_marca_enviado_con_confirmacion) {
  startNode();
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK(hasSent);
  CHECK(!lastTxFailed);
}

TEST_CASE(loop_sin_confirmacion_no_marca_enviado) {
  startNode();
  gatewaySilent();
  loop();
  CHECK(!hasSent);
  CHECK(lastTxFailed);
  CHECK_EQ((int) LoRa.sent.size(), MAX_TX_ATTEMPTS);
}

TEST_CASE(loop_tras_un_fallo_vuelve_a_hacer_todos_los_intentos) {   // D-022: la lectura debe llegar
  startNode();
  gatewaySilent();
  loop();
  LoRa.sent.clear();
  loop();
  CHECK_EQ((int) LoRa.sent.size(), MAX_TX_ATTEMPTS);
}

TEST_CASE(espera_de_confirmacion_segun_saltos) {               // D-022
  startNode();
  CHECK_EQ(ackTimeout(), ACK_BASE_MS + 5 * ACK_PER_HOP_MS);   // Sin confirmación previa: 5 saltos
  gatewayResponds(10, 1);                                     // Llega por 4 repetidores
  loop();
  CHECK_EQ((int) knownHops, 4);
  CHECK_EQ(ackTimeout(), ACK_BASE_MS + 4 * ACK_PER_HOP_MS);
  // Peor caso con el repetidor v1.1: 4 × (800 + 400 + 330) + 500 + 250 + 4 × (350 + 250) ms
  CHECK(ackTimeout() > 4UL * (800 + 400 + 330) + 500 + 250 + 4UL * (350 + 250));
}

TEST_CASE(confirmacion_tardia_por_4_repetidores_se_recibe) {
  startNode();
  knownHops = 4;
  LoRa.onTx = [](const std::string& frame) {                 // Llega 10 s después
    LoRa.rx.push_back("");
    mock::now += 10000;
    LoRa.rx.push_back(gatewayAck(frame.substr(0, frame.find(',')), 10, 1));
  };
  loop();
  CHECK(hasSent);
  CHECK_EQ((int) LoRa.sent.size(), 1);
}

TEST_CASE(loop_se_recupera_cuando_el_gateway_vuelve) {
  startNode();
  gatewaySilent();
  loop();
  gatewayResponds();
  loop();
  CHECK(hasSent);
  CHECK(!lastTxFailed);
}

TEST_CASE(loop_reintenta_lora_si_fallo_en_setup) {
  resetNode();
  gatewayResponds();
  LoRa.beginOk = false;
  setup();
  LoRa.beginOk = true;
  loop();
  CHECK(loraOk);
  CHECK(hasSent);
}

TEST_CASE(loop_sin_id_no_transmite) {
  resetNode();
  gatewayResponds();
  sht4.present = false;
  setup();
  loop();
  CHECK(LoRa.sent.empty());
}

TEST_CASE(loop_no_activa_el_watchdog) {                       // D-017
  startNode();
  loop();
  gatewaySilent();
  sht4.t = 1.0;
  loop();                                                     // Incluye esperas con LowPower.idle y powerDown
  CHECK_EQ(mock::wdtArmCount, 0);
}

TEST_CASE(loop_duerme_exactamente_timer_minutos) {             // D-021: sin ±20 %
  startNode(10);
  for (int i = 0; i < 5; i++) {
    LowPower.reset();
    loop();
    CHECK_EQ(LowPower.sleptMs, 600000UL);
  }
}

TEST_CASE(loop_deja_el_radio_dormido) {
  startNode();
  loop();
  CHECK(LoRa.sleeping);
}

// D-013: el ID depende del sensor instalado
TEST_CASE(setup_cambio_de_sensor_cambia_id_y_lo_guarda) {
  resetNode();
  nodeCfg.serial = 0x11111111;                                // ID del sensor anterior
  saveNodeConfig();
  sht4.serial = 0x22222222;                                   // Sensor nuevo
  setup();
  CHECK_EQ(NODE_ID, "DTA-HT-0x22222222");
  NodeConfig saved;
  EEPROM.get(EE_ADDR_CFG, saved);
  CHECK_EQ(saved.serial, 0x22222222u);
}

TEST_CASE(setup_id_con_serie_maxima) {
  resetNode();
  sht4.serial = 0xFFFFFFFF;
  setup();
  CHECK_EQ(NODE_ID, "DTA-HT-0xFFFFFFFF");
}

TEST_CASE(setup_muestra_la_version) {                            // D-018
  resetNode();
  setup();
  CHECK(Serial.out.find(FW_VERSION) != std::string::npos);
}

// ---------- Modo de prueba (D-024) ----------

TEST_CASE(modo_prueba_id_y_lecturas_simuladas) {
  resetNode();
  testMode = true;
  gatewayResponds(DEFAULT_TIMER);
  setup();
  CHECK_EQ(std::string(NODE_ID), "DTA-HT-0x7E573001");
  CHECK_EQ(nodeCfg.serial, 0UL);                               // No guarda un Id en EEPROM
  loop();
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 2);
  std::vector<std::string> a = fields(LoRa.sent[0]), b = fields(LoRa.sent[1]);
  CHECK_EQ(a[0], "DTA-HT-0x7E573001");
  CHECK_EQ(a[3], "40");                                        // Hr
  CHECK_EQ(a[4], "-2.0");                                      // T: bajo cero, para probar las alertas de helada
  CHECK_EQ(a[5], "3.8");                                       // Vcc
  CHECK_EQ(b[3], "44");
  CHECK_EQ(b[4], "-1.2");
}

TEST_CASE(modo_prueba_no_usa_el_sensor_real) {
  resetNode();
  testMode = true;
  sht4.present = false;                                        // Sin sensor: igual transmite
  gatewayResponds(DEFAULT_TIMER);
  setup();
  CHECK(sensorOk);
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK(fields(LoRa.sent[0])[3] != "-1");                       // No informa falla del sensor
}

TEST_CASE(loop_configura_el_radio_en_cada_ciclo) {                // D-026: el RFM95 pudo reiniciarse por una caída de tensión
  startNode();
  int before = mock::count("lora.begin");
  loop();
  loop();
  CHECK_EQ(mock::count("lora.begin") - before, 2);
}

TEST_CASE(transmision_espera_el_tiempo_en_el_aire) {               // D-026: sin endPacket() bloqueante
  CHECK(airtimeMs(63) >= 380 && airtimeMs(63) <= 450);
  startNode();
  unsigned long t0 = millis();
  txData("DTA-HT-0xF46A367,d,5,55,4.5,3.3,1234");
  CHECK(millis() - t0 >= airtimeMs(36));
}
