// Especificación: spec/protocolo.md (tramas LoRa) y spec/funcionamiento.md (cola LoRa)

// ---------- Inicialización ----------

TEST_CASE(initLoRa_exitoso_activa_loraOk) {
  resetGateway();
  CHECK(initLoRa());
  CHECK(loraOk);
  CHECK_EQ(mock::count("lora.begin"), 1);
}

TEST_CASE(initLoRa_falla_tras_5_intentos_sin_colgarse) {
  resetGateway();
  LoRa.beginOk = false;
  CHECK(!initLoRa());
  CHECK(!loraOk);
  CHECK_EQ(mock::count("lora.begin"), LORA_INIT_RETRIES);
}

// ---------- Validación de tramas ----------

static bool valid(const std::string& f) {
  Frame fr;
  return loraCheckData(f.c_str(), fr);
}

TEST_CASE(trama_sht_valida_se_acepta) {
  CHECK(valid(nodeFrame("DTA-SHT-0xA1")));
  CHECK(valid(nodeFrame("DTA-SHT-0xA1", "-1", "0.0")));                 // Sensor en falla
}

TEST_CASE(trama_con_checksum_alterado_se_rechaza) {
  std::string f = nodeFrame("DTA-SHT-0xA1");
  f.back() = f.back() == '9' ? '0' : f.back() + 1;
  CHECK(!valid(f));
}

TEST_CASE(trama_rechaza_encabezado_id_0x0_y_campos_faltantes) {
  CHECK(!valid(nodeFrame("XYZ-SHT-0xA1")));
  CHECK(!valid(nodeFrame("DTA-SHT-0x0")));
  CHECK(!valid("DTA-SHT-0xA1,d,5,60,4.0,123"));
}

TEST_CASE(trama_valida_tipo_ttl_hr_y_vcc) {
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "4.0", "3.30", "x")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "4.0", "3.30", "d", "6")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "101")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "-2")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "4.0", "1.9")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "4.0", "6.1")));
}

TEST_CASE(trama_sht_valida_rango_de_temperatura) {
  CHECK(valid(nodeFrame("DTA-SHT-0xA1", "60", "-30.0")));      // D-054: -30 a 85 °C o -127
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "-30.1")));
  CHECK(valid(nodeFrame("DTA-SHT-0xA1", "60", "85.0")));
  CHECK(!valid(nodeFrame("DTA-SHT-0xA1", "60", "85.1")));
  CHECK(valid(nodeFrame("DTA-SHT-0xA1", "-1", "-127")));
}

TEST_CASE(trama_sct_valida_val2) {                                       // Corrección v1.1
  CHECK(valid(nodeFrame("DTA-SCT-0xA1", "12.3", "45.6")));
  CHECK(!valid(nodeFrame("DTA-SCT-0xA1", "12.3", "150.0")));
}

TEST_CASE(isHexadecimal_acepta_minusculas_y_rechaza_no_hex) {           // Corrección v1.1
  CHECK(isHexadecimal("0xF46A367"));
  CHECK(isHexadecimal("0xf46a367"));
  CHECK(isHexadecimal("0XABC"));
  CHECK(!isHexadecimal("0xG1"));
  CHECK(!isHexadecimal("F46A"));
  CHECK(!isHexadecimal("0x"));
}

// ---------- Cola de recepción ----------

TEST_CASE(cola_llena_cuenta_los_paquetes_perdidos) {
  readyGateway();
  for (int i = 0; i < 6; i++) { LoRa.rx.push_back(nodeFrame("DTA-SHT-0xA1")); loraPoll(); }
  CHECK_EQ(rxCount, RXQ_SIZE);
  CHECK_EQ((int) rxDropped, 6 - RXQ_SIZE);
  serviceLoRa();
  CHECK_EQ(rxCount, 0);
}

TEST_CASE(cola_descarta_paquete_demasiado_largo) {
  readyGateway();
  LoRa.rx.push_back(std::string(PKT_LEN + 10, 'A'));
  loraPoll();
  CHECK_EQ(rxCount, 0);
}

TEST_CASE(sin_lora_no_se_lee_el_radio) {
  readyGateway();
  loraOk = false;
  LoRa.rx.push_back(nodeFrame("DTA-SHT-0xA1"));
  loraPoll();
  CHECK_EQ(rxCount, 0);
  CHECK_EQ((int) LoRa.rx.size(), 1);
}

// ---------- Procesamiento ----------

TEST_CASE(dato_de_sensor_registrado_se_guarda_y_se_confirma) {
  readyGateway();
  receive(nodeFrame("DTA-SHT-0xB2", "55", "23.4", "3.31"));
  CHECK_EQ(dataText(1), "55,23.4,3.31");
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-SHT-0xB2"));
}

TEST_CASE(confirmacion_nunca_pide_menos_de_1_min) {
  readyGateway();
  cfg.mode = 1;
  receive(nodeFrame("DTA-SHT-0xA1"));
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-SHT-0xA1"));
  CHECK(slotFrec(0) >= 1);
}

TEST_CASE(sensor_no_registrado_se_ignora) {
  readyGateway();
  receive(nodeFrame("DTA-SHT-0xD4"));
  CHECK(LoRa.sent.empty());
  for (int i = 0; i < MAX_SENSORS; i++) CHECK(packedEmpty(dataPacked[i]));
}

TEST_CASE(trama_de_confirmacion_de_otro_gateway_se_ignora) {
  readyGateway();
  receive(nodeFrame("DTA-SHT-0xA1", "60", "4.0", "3.30", "a"));
  CHECK(LoRa.sent.empty());
  CHECK(packedEmpty(dataPacked[0]));
}

TEST_CASE(busqueda_compara_id_completo) {                               // Corrección v1.1
  readyGateway();
  const char* l = "0xF46A2A5,0xF46A2";
  setSensorList(l, l + strlen(l));
  CHECK_EQ(getPossition("0xF46A2"), 1);
  CHECK_EQ(getPossition("0xf46a2a5"), 0);
  CHECK_EQ(getPossition("0xF46A"), -1);
}

// ---------- Modo descubrimiento ----------

TEST_CASE(descubrimiento_agrega_sensores_nuevos_sin_confirmar) {
  readyGateway();
  cfg.mode = 0;
  receive(nodeFrame("DTA-SHT-0xD4"));
  CHECK_EQ(cfg.count, 4);
  CHECK_EQ(idOf(3), "0xD4");
  CHECK(LoRa.sent.empty());
}

TEST_CASE(descubrimiento_limita_la_lista_a_max_sensors) {               // Corrección v1.1 (20 desde D-044)
  readyGateway();
  cfg.mode = 0;
  for (int i = 0; i < MAX_SENSORS + 2; i++) {
    char h[24];
    std::snprintf(h, sizeof h, "DTA-SHT-0xAA%02d", i);
    receive(nodeFrame(h));
  }
  CHECK_EQ(cfg.count, MAX_SENSORS);
}

TEST_CASE(descubrimiento_muestra_las_tramas_recibidas) {        // Diagnóstico: el gateway "no ve" a los sensores
  readyGateway();
  cfg.mode = 0;
  Serial.out.clear();
  receive(nodeFrame("DTA-SHT-0xA1"));
  CHECK(contains(Serial.out, "DTA-SHT-0xA1,d,5"));
  CHECK(contains(Serial.out, "descubrimiento"));
}

TEST_CASE(sensor_fuera_de_la_lista_se_informa) {
  readyGateway();
  Serial.out.clear();
  receive(nodeFrame("DTA-SHT-0xD4"));
  CHECK(contains(Serial.out, "no registrado"));
}

TEST_CASE(trama_mas_larga_sct_cabe_y_se_procesa) {             // D-025: buffers ajustados al máximo real
  readyGateway();
  const char* l = "0x289585BD00000051";
  setSensorList(l, l + strlen(l));
  std::string f = nodeFrame("DTA-SCT-0x289585BD00000051", "100.0", "100.0", "6.0");
  CHECK((int) f.size() < PKT_LEN);
  receive(f);
  CHECK_EQ(dataText(0), "100.0,100.0,6.0");
  CHECK_EQ((int) LoRa.sent.size(), 1);
}

// ---------- Trama estándar v1.1 (D-041): nodos WM, PSI y otros tipos ----------

TEST_CASE(trama_wm_de_4_campos_se_acepta_y_se_guarda) {          // DTA_LoRa_WM_v1.1
  readyGateway();
  receive(nodeFrameV("DTA-WM-0xA1", {"120", "55", "23.4", "3.3"}));
  CHECK_EQ(dataText(0), "120,55,23.4,3.3");
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-WM-0xA1"));
}

TEST_CASE(trama_wm_valida_rangos_de_ms_hr_y_t) {
  // D-052: Ms 0–240 cb, Hr 0–100 % (-1 = sin sensor de humedad), T -25–85 °C (-1 = no leída)
  CHECK(valid(nodeFrameV("DTA-WM-0xA1", {"240.00", "-1", "-1", "3.3"})));    // Error del Watermark, sin Hr ni T aún
  CHECK(valid(nodeFrameV("DTA-WM-0xA1", {"0.00", "100", "-25.0", "3.3"})));
  CHECK(valid(nodeFrameV("DTA-WM-0xA1", {"120.00", "0", "85.0", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"241", "55", "23.4", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"255", "55", "23.4", "3.3"})));     // Circuito abierto de la v1.1 anterior: ahora 240
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"-1", "55", "23.4", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "101", "23.4", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "-2", "23.4", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "55", "85.1", "3.3"})));
  CHECK(valid(nodeFrameV("DTA-WM-0xA1", {"120", "55", "-30.0", "3.3"})));   // D-054
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "55", "-30.1", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "55", "-999.0", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-WM-0xA1", {"120", "55", "3.3"})));            // Falta un campo
}

TEST_CASE(trama_psi_con_id_de_ceros_a_la_izquierda_se_acepta) {   // DTA_LoRa_Node_PSI_v1 usaba 0x0001
  readyGateway();
  const char* l = "0x0001";
  setSensorList(l, l + strlen(l));
  CHECK(valid(nodeFrameV("DTA-PSI-0x0001", {"45.00", "-1", "-1", "4.2"})));
  receive(nodeFrameV("DTA-PSI-0x0001", {"45.00", "-1", "-1", "4.2"}));
  CHECK_EQ(dataText(0), "45.00,-1,-1,4.2");
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-PSI-0x0001"));
  CHECK(!valid(nodeFrameV("DTA-PSI-0x0001", {"1000.1", "-1", "-1", "4.2"})));
  CHECK(!valid(nodeFrameV("DTA-PSI-0x0", {"45.00", "-1", "-1", "4.2"})));   // Id 0 no es válido
}

TEST_CASE(tipo_sin_regla_propia_acepta_de_1_a_5_valores_numericos) {
  CHECK(valid(nodeFrameV("DTA-NPK-0xA1", {"12", "3.4", "-5", "6", "3.3"})));
  CHECK(valid(nodeFrameV("DTA-XYZ-0xA1", {"7", "3.3"})));
  CHECK(valid(nodeFrameV("DTA-NPK-0xA1", {"1", "2", "3", "4", "5", "3.3"})));    // 5 valores (MAX_VALUES, D-052)
  CHECK(!valid(nodeFrameV("DTA-NPK-0xA1", {"1", "2", "3", "4", "5", "6", "3.3"})));   // 6 valores
  CHECK(!valid(nodeFrameV("DTA-NPK-0xA1", {"3.3"})));                            // Solo Vcc
  CHECK(!valid(nodeFrameV("DTA-NPK-0xA1", {"1a", "3.3"})));                      // No numérico
  CHECK(!valid(nodeFrameV("DTA-NPK-0xA1", {"", "3.3"})));
  CHECK(!valid(nodeFrameV("DTA-NPK-0xA1", {"10000", "3.3"})));
}

TEST_CASE(sht_con_un_campo_de_mas_se_rechaza) {
  CHECK(!valid(nodeFrameV("DTA-SHT-0xA1", {"60", "4.0", "1", "3.3"})));
}

TEST_CASE(trama_con_caracteres_no_imprimibles_se_rechaza) {
  std::string f = nodeFrameV("DTA-WM-0xA1", {"120", "55", "23.4", "3.3"});
  f[12] = '\x01';
  CHECK(!valid(f));
}

TEST_CASE(trama_wm_mas_larga_cabe_en_el_buffer) {                // Id DS18B20 de 16 dígitos
  readyGateway();
  const char* l = "0x28FF4A1B2C3D4E5F";
  setSensorList(l, l + strlen(l));
  std::string f = nodeFrameV("DTA-WM-0x28FF4A1B2C3D4E5F", {"240.00", "100", "-25.0", "3.3"});
  CHECK((int) f.size() < PKT_LEN);
  receive(f);
  CHECK_EQ(dataText(0), "240.00,100,-25.0,3.3");
}

// ---------- Repetidores (D-042) ----------

TEST_CASE(trama_repetida_5_saltos_ttl_0_se_acepta) {
  readyGateway();
  std::string f = repeated(nodeFrameV("DTA-WM-0xB2", {"30", "60", "20.5", "3.4"}), 5);
  CHECK(contains(f, ",d,0,"));
  Serial.out.clear();
  receive(f);
  CHECK_EQ(dataText(1), "30,60,20.5,3.4");
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-WM-0xB2"));   // La confirmación sale con TTL 5
  CHECK(contains(Serial.out, "5 salto(s)"));
}

TEST_CASE(copia_por_repetidor_no_se_guarda_ni_se_confirma_otra_vez) {
  readyGateway();
  std::string f = nodeFrame("DTA-SHT-0xA1", "55", "20.1");
  receive(f);                                                   // Directo
  dataAge[0] = 3;                                               // Como si ya se hubiera enviado al servidor
  mock::now += 1000;                                            // 1 s después llega la copia del repetidor
  receive(repeated(f));
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ((int) dataAge[0], 3);                                // No cuenta como dato nuevo
}

TEST_CASE(retransmision_del_nodo_se_confirma_de_nuevo) {
  readyGateway();
  std::string f = nodeFrame("DTA-SHT-0xA1", "55", "20.1");
  receive(f);
  mock::now += 5000;                                            // El nodo no recibió la confirmación y repite
  receive(f);
  CHECK_EQ((int) LoRa.sent.size(), 2);
}

TEST_CASE(mismo_valor_en_el_siguiente_ciclo_es_dato_nuevo) {
  readyGateway();
  std::string f = nodeFrame("DTA-SHT-0xA1", "55", "20.1");
  receive(f);
  dataAge[0] = 2;
  mock::now += 60000UL;                                         // Siguiente ciclo del nodo, mismos valores
  receive(f);
  CHECK_EQ((int) dataAge[0], 0);
  CHECK_EQ((int) LoRa.sent.size(), 2);
}

TEST_CASE(descubrimiento_ignora_confirmaciones_de_otros_gateways) {
  readyGateway();
  cfg.mode = 0;
  receive(repeated(expectedAck("DTA-SHT-0xD4", 2)));
  CHECK_EQ(cfg.count, 3);
}

TEST_CASE(confirmacion_repetida_se_ignora_sin_mensaje_de_error) {
  readyGateway();
  Serial.out.clear();
  receive(repeated(expectedAck("DTA-SHT-0xA1", 2)));
  CHECK(!contains(Serial.out, "Error de lectura"));
  CHECK(LoRa.sent.empty());
}

// ---------- D-053 ----------

TEST_CASE(wm_temperatura_nunca_leida_menos_127_se_acepta) {       // El WM v1.1 ya no manda -1 (es una temperatura real)
  Frame f;
  std::string ok = nodeFrameV("DTA-WM-0xA1", {"30.00", "-1", "-127", "3.3"});
  CHECK(loraCheckData(ok.c_str(), f));
  std::string helada = nodeFrameV("DTA-WM-0xA1", {"30.00", "80", "-1.0", "3.3"});
  CHECK(loraCheckData(helada.c_str(), f));
  std::string fuera = nodeFrameV("DTA-WM-0xA1", {"30.00", "80", "-31.0", "3.3"});
  CHECK(!loraCheckData(fuera.c_str(), f));
  std::string wm3 = nodeFrameV("DTA-WM3-0xA2", {"30", "31", "32", "-1", "-127", "3.3"});
  CHECK(loraCheckData(wm3.c_str(), f));
}

TEST_CASE(confirmacion_sin_bloquear_espera_el_tiempo_en_el_aire) {
  CHECK(airtimeMs(63) >= 380 && airtimeMs(63) <= 450);
  unsigned long t0 = millis();
  loraTxData("DTA-WM-0xA1,a,5,10,1234");
  CHECK(millis() - t0 >= airtimeMs(23));
}
