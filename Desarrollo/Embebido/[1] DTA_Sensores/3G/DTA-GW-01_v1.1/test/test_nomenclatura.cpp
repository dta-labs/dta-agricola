// Nomenclatura de sensores (D-051): tipos nuevos y equivalencias con los viejos.
//   WM  DTA-WM-01 · WM3 DTA-WM-03 · HT DTA-HT-01 (antes SHT) · PT DTA-PT-01 (antes PSI) · NS DTA-NS-01
//   NS5 DTA-NS-05 · CP DTA-CP-01 · CP2 DTA-CP-02 · SCT sin cambio

static bool frameOk(const std::string& f) { Frame fr; return loraCheckData(f.c_str(), fr); }

TEST_CASE(nomenclatura_ht_y_sht_se_validan_igual) {
  CHECK(frameOk(nodeFrameV("DTA-HT-0xA1", {"60", "4.0", "3.3"})));
  CHECK(frameOk(nodeFrameV("DTA-SHT-0xA1", {"60", "4.0", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-HT-0xA1", {"101", "4.0", "3.3"})));          // Hr fuera de rango
  CHECK(!frameOk(nodeFrameV("DTA-HT-0xA1", {"60", "4.0", "1", "3.3"})));      // HT lleva 2 valores
}

TEST_CASE(nomenclatura_pt_y_psi_se_validan_igual) {
  CHECK(frameOk(nodeFrameV("DTA-PT-0xA1", {"45.00", "-1", "-1", "3.3"})));
  CHECK(frameOk(nodeFrameV("DTA-PSI-0xA1", {"45.00", "-1", "-1", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-PT-0xA1", {"1200", "-1", "-1", "3.3"})));    // Sobre PSI_MAX
}

TEST_CASE(nomenclatura_tipo_completo_wm3_no_es_wm) {              // Antes WM3 se validaba como WM (3 valores)
  CHECK(frameOk(nodeFrameV("DTA-WM3-0xA1", {"20", "35", "60", "55", "18.5", "3.3"})));   // Ms1, Ms2, Ms3, Hr, T
  CHECK(frameOk(nodeFrameV("DTA-NS5-0xA1", {"120", "45", "300", "6.5", "3.3"})));
  CHECK(frameOk(nodeFrameV("DTA-CP2-0xA1", {"35", "7.1", "1.2", "45", "3.3"})));
  CHECK(frameOk(nodeFrameV("DTA-NS-0xA1", {"120", "45", "300", "3.3"})));
  CHECK(frameOk(nodeFrameV("DTA-CP-0xA1", {"35", "45", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-WM-0xA1", {"20", "35", "60", "18.5", "3.3"})));   // WM sigue con 3 valores
}

TEST_CASE(nomenclatura_wm3_rangos) {                              // D-052: Ms1–3 0–240 cb, Hr 0–100 o -1, T -25–85
  CHECK(frameOk(nodeFrameV("DTA-WM3-0xA1", {"240", "240", "240", "100", "-25.0", "4.2"})));   // La más larga: 25 caracteres
  CHECK(frameOk(nodeFrameV("DTA-WM3-0xA1", {"0", "0", "0", "-1", "-1", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-WM3-0xA1", {"241", "35", "60", "55", "18.5", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-WM3-0xA1", {"20", "35", "60", "101", "18.5", "3.3"})));
  CHECK(!frameOk(nodeFrameV("DTA-WM3-0xA1", {"20", "35", "60", "55", "-30.1", "3.3"})));   // D-054
  CHECK(!frameOk(nodeFrameV("DTA-WM3-0xA1", {"20", "35", "60", "18.5", "3.3"})));          // Faltan valores
}

TEST_CASE(nomenclatura_wm3_mas_larga_cabe_y_se_guarda_completa) {   // Id DS18B20 de 16 dígitos
  readyGateway();
  const char* l = "0x28FF4A1B2C3D4E5F";
  setSensorList(l, l + strlen(l));
  std::string f = nodeFrameV("DTA-WM3-0x28FF4A1B2C3D4E5F", {"240", "240", "240", "100", "-25.0", "4.2"});
  CHECK((int) f.size() < PKT_LEN);
  receive(f);
  CHECK_EQ(dataText(0), "240,240,240,100,-25.0,4.2");
  CHECK_EQ(LoRa.sent.size(), 1u);
}

TEST_CASE(nomenclatura_20_wm3_realistas_caben_en_la_url_gsm) {    // 35,40,50,55,18.5,3.7 por sensor
  readyGateway();
  std::string l;
  for (int i = 0; i < 20; i++) { l += "0xA" + std::to_string(10 + i) + ","; setData(i, "35,40,50,55,18.5,3.7"); dataAge[i] = 0; }
  setSensorList(l.c_str(), l.c_str() + l.size());
  std::strcpy(gatewayId, "861234567890123");
  fitUrl();
  CHECK(urlLength() <= URL_MAX);
}

TEST_CASE(nomenclatura_nodos_nuevos_en_la_lista_reciben_confirmacion) {
  readyGateway();
  const char* l = "0xA1,0xB2";
  setSensorList(l, l + strlen(l));
  receive(nodeFrameV("DTA-HT-0xA1", {"60", "4.0", "3.3"}));
  receive(nodeFrameV("DTA-PT-0xB2", {"45.00", "-1", "-1", "3.3"}));
  CHECK_EQ(dataText(0), "60,4.0,3.3");
  CHECK_EQ(dataText(1), "45.00,-1,-1,3.3");
  CHECK_EQ(LoRa.sent.size(), 2u);
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-HT-0xA1"));
}
