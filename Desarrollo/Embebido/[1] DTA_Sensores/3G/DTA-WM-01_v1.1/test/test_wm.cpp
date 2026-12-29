// Pruebas propias del nodo WM: Id por sensor de ambiente, trama Ms,Hr,T,Vcc y conversión del Watermark.

inline void resetNodeSensors() {
  mock::dsPresent = false;
  mock::dsTemps.clear();
  mock::shtPresent = false;
  mock::shtT = 21.5f;
  mock::shtH = 63.4f;
  ambientSensor = AMB_NONE;
  t_actual = -999;
  h_actual = -1;
  moisture = 0;
}

static std::string wmFrame(const std::string& hdr, const std::string& payload) {
  std::string s = hdr + ",d,5," + payload + ",";
  return s + std::to_string(checksumOf(s));
}

TEST_CASE(wm_id_del_ds18b20) {
  resetNode();
  mock::dsPresent = true;
  CHECK(setupIdentity());
  CHECK_EQ(nodeHeader, "DTA-WM-0x28FF4A1B2C3D0E5F");            // Byte 0x0E conserva su cero
  CHECK_EQ((int) ambientSensor, (int) AMB_DS);
}

TEST_CASE(wm_id_del_sht4x_si_no_hay_ds) {
  resetNode();
  mock::shtPresent = true;
  CHECK(setupIdentity());
  CHECK_EQ(nodeHeader, "DTA-WM-0xF46A367");
  CHECK_EQ((int) ambientSensor, (int) AMB_SHT);
}

TEST_CASE(wm_trama_con_ds_humedad_menos_1) {
  resetNode();
  mock::dsPresent = true;
  mock::dsTemps = {23.44f};
  mock::analog[A0] = 1100;                                      // Fuera de rango del ADC: lectura extrema
  setupIdentity();
  gatewayAnswers(2, 5);
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
  char m[12]; std::snprintf(m, sizeof m, "%.2f", moisture);
  std::string expected = "DTA-WM-0x28FF4A1B2C3D0E5F,d,5," + std::string(m) + ",-1,23.4,3.3,";
  CHECK_EQ(LoRa.sent[0], expected + std::to_string(checksumOf(expected)));
  CHECK_EQ((int) nodeTimer, 2);
}

TEST_CASE(wm_trama_con_sht_lleva_humedad) {
  resetNode();
  mock::shtPresent = true;
  setupIdentity();
  gatewayAnswers(2, 5);
  loop();
  CHECK(contains(LoRa.sent[0], ",63,21.5,3.3,"));
  CHECK(contains(LoRa.sent[0], ".00,63,"));                        // Ms con 2 decimales (servidor)
}

TEST_CASE(wm_sin_sensor_de_ambiente_no_transmite_y_reintenta) {
  resetNode();
  setupIdentity();
  loop();
  CHECK(LoRa.sent.empty());
  CHECK(mock::powerDown8s > 0);                                 // Duerme igual
  mock::dsPresent = true;                                       // Se conecta el sensor
  gatewayAnswers(2, 5);
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
}

TEST_CASE(wm_ds_sin_lectura_es_error) {                          // D-W06: se informa -127, no la lectura anterior
  resetNode();
  CHECK_NEAR(getTemperature(18.2f), -999, 0.001);
  mock::dsTemps = {85.0f};                                      // Valor de arranque del DS: inválido
  CHECK_NEAR(getTemperature(18.2f), -999, 0.001);
  mock::dsTemps = {-30.0f};
  CHECK_NEAR(getTemperature(18.2f), -30.0, 0.001);
  mock::dsTemps = {-30.5f};
  CHECK_NEAR(getTemperature(18.2f), -999, 0.001);
}

TEST_CASE(wm_sht_sin_lectura_es_error) {                         // D-W06: T -127 y Hr -1
  resetNode();
  mock::shtPresent = true;
  setupIdentity();
  mock::shtT = NAN;
  readSensorsValues();
  CHECK_NEAR(t_actual, -999, 0.001);
  CHECK_NEAR(h_actual, -1, 0.001);
}

TEST_CASE(wm_conversion_circuito_abierto_y_corto) {
  CHECK_EQ(convertR2Cb(35000.0f), open_CB);
  CHECK_EQ(convertR2Cb(60000.0f), open_CB);                     // En la v1 (int) se desbordaba
  CHECK_EQ(convertR2Cb(INFINITY), open_CB);
  CHECK_EQ(convertR2Cb(NAN), open_CB);
  CHECK_EQ(convertR2Cb(200.0f), short_CB);
  CHECK_EQ(convertR2Cb(400.0f), 0);
}

TEST_CASE(wm_conversion_valida_queda_entre_0_y_239) {
  for (float r = 301; r < 35000; r += 97) {
    int cb = convertR2Cb(r);
    CHECK(cb >= 0 && cb <= max_valid_CB);
  }
  CHECK_EQ(convertR2Cb(34000.0f), max_valid_CB);                // La fórmula daría > 255
}

TEST_CASE(wm_trama_mas_larga_cabe) {
  resetNode();
  setNodeHeader(PSTR("WM"), "28FF4A1B2C3D4E5F");
  char f[FRAME_LEN];
  CHECK(buildFrame(f, "239.00,100,-12.5,3.3") > 0);
  CHECK(strlen(f) < FRAME_LEN);
}

TEST_CASE(wm_modo_prueba_id_y_valores_simulados) {                // D-N09
  resetNode();
  testMode = true;
  mock::dsPresent = true;                                       // Aunque haya sensores, no se usan
  CHECK(setupIdentity());
  CHECK_EQ(nodeHeader, "DTA-WM-0x7E571001");
  gatewayAnswers(10, 5);
  loop();
  CHECK_EQ(LoRa.sent[0], wmFrame("DTA-WM-0x7E571001", "10.00,40,10.0,3.8"));
  loop();
  CHECK_EQ(LoRa.sent[1], wmFrame("DTA-WM-0x7E571001", "14.00,42,11.0,3.8"));   // Cambia en cada envío
  CHECK_EQ((int) mockStep, 2);
}

TEST_CASE(wm_lectura_de_10k_da_67_cb) {                         // Divisor equilibrado: R = Rx = 10 kΩ
  mock::analog[A0] = 512;
  CHECK_EQ(getMoisture(), 67);
}

TEST_CASE(wm_temperatura_nunca_leida_se_envia_como_menos_127) {   // D-W05: -1 °C es una temperatura real
  resetNode();
  mock::dsPresent = true;                                       // DS sin lecturas válidas
  setupIdentity();
  gatewayAnswers(10, 5);
  loop();
  CHECK(contains(LoRa.sent[0], ",-1,-127,3.3,"));
}

TEST_CASE(wm_trama_dentro_de_los_rangos_del_gateway) {           // D-W04/W06: Ms 0–240, Hr 0–100 o -1, T -30–85 o -127
  CHECK_EQ(open_CB, 240);
  resetNode();
  mock::shtPresent = true;
  setupIdentity();
  moisture = 255;                                               // Por si llega algo mayor
  h_actual = 100.7f;                                            // El SHT4x puede pasar de 100
  t_actual = -31.2f;
  char p[PAYLOAD_LEN];
  createPayload(p);
  CHECK_EQ(std::string(p), "240.00,100,-127,3.3");             // Fuera de -30–85: error, no se recorta
  h_actual = -1;                                                // Sin sensor de humedad (DS18B20)
  t_actual = 90;
  createPayload(p);
  CHECK_EQ(std::string(p), "240.00,-1,-127,3.3");
}

TEST_CASE(wm_radio_se_configura_en_cada_ciclo) {                  // D-N11: el RFM95 pudo reiniciarse por una caída de tensión
  resetNode();
  mock::dsPresent = true;
  setupIdentity();
  gatewayAnswers(10, 5);
  int before = mock::count("lora.begin");
  loop();
  loop();
  CHECK_EQ(mock::count("lora.begin") - before, 2);
}
