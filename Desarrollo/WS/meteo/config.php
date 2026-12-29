<?php
declare(strict_types=1);

/*
 * REQ-184 - Estaciones meteorológicas de varias redes (WS/meteo).
 * Se publica en public_html/ws/meteo/. Las claves (Synoptic) van FUERA de public_html, en
 * meteo_claves.json junto a openweather.key: { "synoptic_token": "..." }.
 */

const METEO_VERSION = '1.261221003';

const METEO_HTTP_TIMEOUT = 20;
const METEO_HTTP_CONNECT_TIMEOUT = 6;

// caché en disco (la carpeta debe poder escribirse)
define('METEO_CACHE_DIR', __DIR__ . '/cache');

// claves fuera de public_html (public_html/ws/meteo -> carpeta del usuario)
define('METEO_CLAVES_FILE', dirname(__DIR__, 3) . '/meteo_claves.json');

// fuentes que se consultan (se puede quitar alguna sin tocar el código)
const METEO_FUENTES = ['unifrut', 'jcas', 'sih', 'noaa', 'meteostat', 'synoptic'];

// una consulta de catálogo no puede abarcar más de esto (grados), para no traer medio continente
const METEO_BBOX_MAX_GRADOS = 12.0;
// rango máximo del historial (días)
const METEO_RANGO_MAX_DIAS = 366;

// tiempos de caché (segundos)
const METEO_TTL_CATALOGO = 12 * 3600;
const METEO_TTL_DATOS = 3 * 3600;
const METEO_TTL_ACTUAL = 10 * 60;

// URLs de cada red
const METEO_UNIFRUT_URL = 'https://www.unifrut.com.mx/rem/includes/getReport.php';
// Condiciones actuales de las estaciones de una región (tabla de la página de UNIFRUT)
const METEO_UNIFRUT_TABLA_URL = 'https://www.unifrut.com.mx/rem/includes/getTable.php';
const METEO_JCAS_URL = 'https://proyectojcas.uacj.mx';
const METEO_SIH_URL = 'https://sih.conagua.gob.mx/basedatos/Climas';
const METEO_NOAA_SEARCH_URL = 'https://www.ncei.noaa.gov/access/services/search/v1/data';
const METEO_NOAA_DATA_URL = 'https://www.ncei.noaa.gov/access/services/data/v1';
const METEO_METEOSTAT_URL = 'https://data.meteostat.net/daily';
const METEO_SYNOPTIC_URL = 'https://api.synopticdata.com/v2';
