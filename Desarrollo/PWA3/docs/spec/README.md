# Especificaciones (SDD)

| ID | Titulo | Estado | Pruebas |
|---|---|---|---|
| REQ-001 | Logica pura: formulas, fechas, secuencias | Implementado | 17 |
| REQ-004 | Dominio devices: estado y tiempos | Implementado | 8 |
| REQ-005 | Correccion de estado (D-07, D-08, D-10) | Implementado | 8 |
| REQ-006 | Dominio riego: programacion de parcelas | Implementado | 9 |
| REQ-007 | Correccion de la logica pura | Implementado | - |
| REQ-008 | Codigo muerto (D-05) y cierre de D-11 | Implementado | - |
| REQ-009 | Avisos de riego en la UI | Implementado | - |
| REQ-009b | Mensaje de resultado como funcion pura | Implementado | 3 |
| REQ-010 | Repositorio de datos + adaptador Firebase | Implementado | 8 |
| REQ-011 | Escrituras a traves del repositorio | Implementado | 10 |
| REQ-012 | Servicio de autenticacion | Implementado | 5 |
| REQ-013 | Servicios de dominio: equipos | Implementado | 19 |
| REQ-014 | Robustez de plantillas y auditoria de consola | Parcial | - |
| REQ-015 | Login con un solo SDK (Google no entraba) | Implementado | 5 |
| REQ-016 | Widget del tiempo de terceros bajo demanda | Implementado | - (navegador) |
| REQ-017 | El login no se queda colgado si falla /users | Implementado | 1 |
| REQ-018 | Cache-busting y trazas de arranque | Implementado | - (navegador) |
| REQ-019 | La sesion no se revierte; Google por redireccion | Confirmado | 6 |
| REQ-020 | Google ofrece elegir cuenta | Confirmado | 1 |
| REQ-021 | Claves de servicio fuera del indice | Implementado (rotar: usuario) | - |
| REQ-022 | Reglas de BD cerradas, CSP y tooling | Implementado (desplegar: usuario) | 5 |
| REQ-023 | Gestion de usuarios: menu, perfil y planes | Implementado (probar con sesion) | 10 |
| REQ-024 | Arreglos del log: imagenes, interpolaciones y CSP | Implementado | - (navegador) |
| REQ-025 | El aviso de salida no puede romper el inicio de sesion | Implementado (probar con Google) | 12 |
| REQ-026 | Diagnostico de sesion (herramienta `diagnostico.html`) | Implementado | - (headless) |
| REQ-027 | Acceso con Google sin el iframe de Firebase (GIS) | **Revertido** (REQ-028) | 9 |
| REQ-028 | Acceso con Google: flujo oficial de Firebase | Implementado | - |
| REQ-029 | Un solo boton de salida | Implementado | 5 |
| REQ-030 | Popup bloqueado por COOP: via principal redireccion | Implementado | 4 |
| REQ-031 | Acceso con Google simple (solo redireccion) | Implementado (no fiable, ver REQ-035) | 4 |
| REQ-032 | Cache de meteorologia | Implementado | 9 |
| REQ-033 | Precache ligero del service worker | Implementado | 4 |
| REQ-034 | **Refactorizacion total: especificacion base** | Propuesto | - |
| REQ-035 | **Login fiable: Google, correo y salida** | Confirmado (Google) | 13 |
| REQ-036 | Foto del usuario, perfil en el menu lateral y plan actual | Implementado (probar: usuario) | 7 |
| REQ-037 | No aparecian los equipos: CSP bloqueaba la base de datos | Implementado (probar: usuario) | 2 |
| REQ-038 | **Arquitectura por componentes** (capas, contrato, procedimiento) | Base implementada | 8 |
| REQ-039 | Componente `dta-login` (piloto) | Implementado (probar: usuario) | 28 |
| REQ-040 | Componentes `dta-ayuda` y `dta-fichas-tecnicas` | Implementado (probar: usuario) | 20 |
| REQ-041 | Componentes `dta-perfil`, `dta-planes` y `dta-notificaciones` | Propuesto | - |
| REQ-042 | Selector de cultivos del pivote (select nativo) | Implementado (probar: usuario) | 3 |
| REQ-043 | **Salida de Materialize hacia Bootstrap 5** | Fases A-B; C: Ayuda, Fichas | 13 |
| REQ-044 | Perfil desde la cabecera del menu y Plan dentro del perfil | Implementado (probar: usuario) | 3 |
| REQ-045 | "Mi perfil" moderno (Bootstrap dentro del modal; fecha de nacimiento; guardar real) | Aprobado por el usuario (con ajustes REQ-046) | 9 |
| REQ-047 | **Tema comun**: botones, modales, campos y ventanas con el estilo del perfil | Implementado (probar: usuario) | 5 |
| REQ-048 | Fichas tecnicas en un modal (lista con buscador, ficha como linea de tiempo) | Implementado (probar: usuario) | 2 |
| REQ-049 | Convivencia de modales Bootstrap / Materialize (capa blanca, contenido encimado, cabecera fija) | Implementado (probar: usuario) | 5 |
| REQ-050 | Notificaciones, Ayuda, Invitar y Programa de riego con el estilo comun (`ventana.css`) | Implementado (probar: usuario) | 9 |
| REQ-051 | **Geolocalizacion con mapa**: posiciones de sensores/equipos y poligonos de parcela, con ayuda visual | Implementado (probar: usuario) | 18 |
| REQ-052 | Parcelas sombreadas por humedad y clicables, parcela del sensor, lector QR/barras/NFC, modales de sensor | Implementado (probar: usuario) | 23 |
| REQ-053 | Modales de sensor: margenes, pasos y botones solo con icono en el movil (ver REQ-052 §8) | Implementado (probar: usuario) | - |
| REQ-054 | Alertas del sensor con umbrales separados ("Regar/No regar" segun tipo, "Helada/Exceso de calor"); iconos centrados | Implementado (probar: usuario) | 2 |
| REQ-055 | Planes con borde verde claro; ayuda (?) del pivote dentro del campo Velocidad/Volumen | Implementado (probar: usuario) | 2 |
| REQ-056 | Ventana de velocidades del pivote: estilo comun, mm, fila actual, estados; (?) de "Nuevo plan" cargaba nada | Implementado (probar: usuario) | 3 |
| REQ-057 | **"Sistema" por componentes** (paneles por tipo + modales; fases S1-S4) | S1 completa: 6 paneles (probar: usuario) | 12 |
| REQ-058 | Version y compilacion al fondo del menu lateral, en dos lineas seguidas | Implementado (probar: usuario) | 1 |
| REQ-059 | Plan de riego del pivote: un solo componente (nuevo/editar); velocidad guardada al maximo por comparar textos; suelo no guardado | Implementado (probar: usuario) | 8 |
| REQ-060 | Pivote: los sectores del plan no pueden solaparse (formulario y aviso en la lista) | Implementado (probar: usuario) | 3 |
| REQ-061 | Parcela del estacionario: E1 errores de datos (borraba la duracion del 1er riego; ceros cambiados; defaults que no llegaban) | E1 implementada (probar: usuario) | 7 |
| REQ-062 | Pivote: 0 % = zona de paro (valido; se explica en el formulario y se marca en la lista) | Implementado (probar: usuario) | 1 |
| REQ-063 | Estacionario: sin la imagen del motor; parcelas 1-7 y la M (motor) con el color de su estado | Implementado (probar: usuario) | 1 |
| REQ-064 | Estacionario: gris apagado / amarillo sin confirmar / verde encendido (blanco en el listado, REQ-065), en panel, listado y mapa | Implementado (probar: usuario) | 3 |
| REQ-066 | Sensores: umbrales de temperatura en °C/°F del sistema (guardados en °C), sin tooltips fijos, tarjetas compactas | Implementado (probar: usuario) | 5 |
| REQ-067 | Mapa de sensores: tocar la parcela muestra los datos; tocar el sensor abre su configuracion | Implementado (probar: usuario) | 1 |
| REQ-068 | Ficha del sensor: medidores con degradado (humedad 0-100 %, WM 240 cb = 0 %; temperatura -50..125 °C), umbrales y medicion | Implementado (probar: usuario) | 5 |
| REQ-069 | Ficha del sensor: barras mas gruesas y de todo el ancho (debajo del valor) | Implementado (probar: usuario) | 1 |
| REQ-070 | Ficha del sensor: tensiometro en 6 zonas no lineales con su nombre como etiqueta; temperatura helada/adecuada/calor; alto compacto | Implementado (probar: usuario) | 3 |
| REQ-071 | Ficha del sensor: iconos de humedad del suelo y temperatura centrados en vertical | Implementado (probar: usuario) | 1 |
| REQ-072 | Mapa: parcela como estimacion, punto de medicion, rayas grises si la lectura tiene mas de 24 h, area repartida entre sensores | Implementado (probar: usuario) | 4 |
| REQ-073 | Mapa: el marcador del sensor es rojo/verde/azul segun su lectura (en vez del circulo de color) | Implementado (probar: usuario) | 1 |
| REQ-074 | Fichas de sensores con el formato del listado: lectura, zona, fondo por nivel de humedad, ficha clicable | Implementado (probar: usuario) | 2 |
| REQ-075 | Fichas de sensores: textos del tamaño del listado, clima en la esquina, menos alto, degradado horizontal, boton bajo | Implementado (probar: usuario) | 1 |
| REQ-076 | Fichas de sensores: columna derecha alineada (clima, grafica, bateria con %), bateria en 4 niveles, intercambio humedad/temperatura | Implementado (probar: usuario) | 2 |
| REQ-077 | Preferencias de vista en el usuario | Sustituido por REQ-078 | - |
| REQ-078 | Vista mapa/mosaico guardada en la red y humedad/temperatura en cada sensor (ajustes del equipo); ids sin repetir | Implementado (probar: usuario) | 3 |
| REQ-079 | Fichas de sensores: degradado de oscuro a claro, borde y sombra como el listado | Implementado (probar: usuario) | - |
| REQ-080 | El sombreado de las parcelas se perdia al volver del mosaico al mapa | Diagnostico incompleto (ver REQ-081) | 1 |
| REQ-081 | Tras guardar un ajuste del equipo el mapa quedaba gris (los ajustes llegan sin log); colores que no se actualizaban con cada lectura | Corregido (probar: usuario) | 1 |
| REQ-082 | Fichas de sensores: icono en lugar del valor; Ms, Temp y Hr | Sustituido por REQ-083 | - |
| REQ-083 | Fichas de sensores: icono, valor y unidad en vertical sin crecer; "Temp." | Implementado (probar: usuario) | - |
| REQ-084 | Fichas de sensores: icono de la medicion principal mas grande (26 px) | Implementado (probar: usuario) | - |
| REQ-085 | La grafica de la ficha abre la de la medicion principal (Ms o temperatura) | Implementado (probar: usuario) | 1 |
| REQ-086 | Encabezado de la grafica segun el tipo mostrado (decia "Agua disponible" en la de temperatura) | Corregido (probar: usuario) | 1 |
| REQ-087 | Editar/Agregar sensor: el mapa de la parcela se situa en el sensor y muestra su pin | Implementado (probar: usuario) | 2 |
| REQ-088 | Marcador de equipo: pin del color del estado (como el listado) con icono del tipo, nombre y borde blanco | Implementado (probar: usuario) | 4 |
| REQ-089 | Vista satelital (NDVI): menu lateral y barra flotante; parcelas del usuario o circulo del pivote (fuente provisional Esri Sentinel-2) | Implementado (probar: usuario) | 8 |
| REQ-090 | Barra flotante: texto "Satelite" alineado con Historial y Sensores/Planes | Implementado (probar: usuario) | - |
| REQ-091 | Editar sensor: imagen centrada; nombre, tipo, cultivo, alertas (humedad, temperatura, amenazas biologicas) y geolocalizacion | Implementado (probar: usuario) | 1 |
| REQ-092 | Vista satelital: solo el borde de las parcelas, sin relleno sobre la imagen | Implementado (probar: usuario) | 1 |
| REQ-093 | Graficas del historial: clima (CSP de Open-Meteo), datos al tocar, zoom/ir a fecha, CSV e imagen | Implementado (probar: usuario) | 6 |
| REQ-094 | Graficas: sin barra de controles en la ficha de la parcela del mapa | Implementado (probar: usuario) | 1 |
| REQ-095 | Graficas: no se podia exportar la imagen (lienzo bloqueado por los iconos del clima); se exporta una copia limpia | Corregido (probar: usuario) | 1 |
| REQ-096 | Historial: al moverse tras el zoom la grafica se reconstruia (ng-click en todo el elemento); error en cada toque | Corregido (probar: usuario) | 1 |
| REQ-097 | Ajustes del sistema: abrir la configuracion WiFi del Gateway Universal (192.168.4.1) | Implementado (probar: usuario) | 4 |
| REQ-098 | Mapa de sensores: temperatura y etiqueta de humedad flotando sobre cada sensor, sin recuadro | Implementado (probar: usuario) | 1 |
| REQ-099 | Etiquetas flotantes de los sensores mas grandes (19/15 px) | Implementado (probar: usuario) | 1 |
| REQ-100 | Menu del equipo: cabecera con el pin y el estado, opciones alineadas con Ajustes, "Como llegar" al pie | Implementado (probar: usuario) | 3 |
| REQ-101 | Bandeja de notificaciones: sin avisos al iniciar, boton flotante, sin leer e historial con tipo, fecha y urgencia | Implementado (probar: usuario) | 9 |
| REQ-102 | Publicar con comprobaciones: npm run publicar:vista-previa / publicar:produccion (sustituye a deploy.bat) | Implementado (probar: usuario) | 4 |
| REQ-103 | Al iniciar se veia la expresion del contador de notificaciones (ng-cloak, ng-bind) | Corregido (probar: usuario) | 1 |
| REQ-104 | `npm run verificar` no terminaba (--smoke ignorado): prueba de arranque real de los 86 recursos | Corregido | 1 |
| REQ-105 | Pantalla de inicio animada (pivote, orbita), barra de avance real y version | Implementado (probar: usuario) | 3 |
| REQ-106 | Pantalla de inicio: se anima el icono oficial de la app (rebote, destello, pulso, orbita) | Implementado (probar: usuario) | 1 |
| REQ-107 | Pantalla de inicio: icono circular, blanco solo como aro | Implementado (probar: usuario) | 1 |
| REQ-108 | Pantalla de inicio: logotipo con lema en imagen, icono mas grande | Implementado (probar: usuario) | 1 |
| REQ-109 | Aspecto de producto: barra superior en dos lineas, tarjetas solidas con estado accionable, hora sin "::", botones flotantes por vista | Implementado (probar: usuario) | 7 |
| REQ-110 | Listado (textos, iconos negros, fondo tenue, valvulas, mensajes cortos) y mapas (carga al hacerse visible, NDVI con estado, iconos de giro, mosaico sin hueco) | Implementado (probar: usuario) | 3 |
| REQ-111 | Listado: codigo de colores que no se aplicaba (ng-style y variables CSS), alertas llamativas, iconos gris oscuro, valvulas en una fila | Corregido (probar: usuario) | 1 |
| REQ-112 | NDVI con paleta rojo-amarillo-verde (regla propia con respaldo), numero de cada parcela del estacionario, barra verde del listado | Implementado (probar: usuario) | 2 |
| REQ-113 | Cabecera de los sistemas en el mismo verde que el listado | Implementado (probar: usuario) | - |
| REQ-114 | Resumen ejecutivo como pagina de entrada (indicadores, Atiende primero, Mis cultivos, Hoy) y selector Resumen / Equipos | Implementado (probar: usuario) | 7 |
| REQ-115 | Resumen: sugerencias del dia y bienvenida sin equipos registrados | Implementado (probar: usuario) | 3 |
| REQ-116 | Listado: tarjetas de la misma altura (sin huecos en escritorio) | Corregido (probar: usuario) | 1 |
| REQ-117 | Mapa encuadrado en la zona del equipo al entrar y al volver a la vista de mapa | Corregido (probar: usuario) | 2 |
| REQ-118 | Resumen: "alertas" en lugar de "cosas" en el semaforo | Implementado | - |
| REQ-119 | Menu lateral en primer plano (encima de la cabecera) | Corregido (probar: usuario) | - |
| REQ-120 | Ajustes de la red de sensores: estacion meteorologica local (`settings.station`, texto) | **Sustituido** (REQ-121) | - |
| REQ-121 | Ajustes de la red de sensores: estacion por region y estacion (`settings.station = { region, id }`, catalogo `assets/data/estaciones.json`) | Implementado (probar: usuario) | 6 |
| REQ-122 | Catalogo de estaciones desde Firebase `/stations` (respaldo: `assets/data/estaciones.json`); regla de lectura | Implementado (probar: usuario) | 4 |
| REQ-123 | Ficha del sensor: unidades frio acumuladas de la temporada (desde el 1 nov) en lugar del valor puntual | Implementado (probar: usuario) | 6 |

**Total: 713 pruebas en Node (2026-12-25), todas en verde.** `npm test` funciona en Node 20 y 22.

## Bloque de autenticacion (cerrado y confirmado por el usuario)

| Reclamacion | Que resolvio |
|---|---|
| REQ-015 | dos SDK con dos sesiones -> un solo SDK (v8) |
| REQ-017 | el login se quedaba colgado si fallaba `/users` |
| REQ-018 | `core.js` cacheado + trazas de arranque |
| REQ-019 | el observador revertia la sesion (el "entro una vez y ya no") |
| REQ-020 | Google ofrece elegir cuenta (`prompt=select_account`) |

## Pendiente

| Item | Nota |
|---|---|
| REQ-014 | `TypeError` de `ngModel.$render` (solo aparece con sesion; requiere DevTools) |
| REQ-124 | Historial de sensores: boton Dia (lecturas de hoy) y hora legible en el eje | Implementado (probar: usuario) | 1 |
| REQ-125 | Historial: controles de la grafica solo en la vista de PC | Implementado (probar: usuario) | 1 |
| REQ-126 | Historial: colores por capacidad de campo, tension (cb) y umbrales de temperatura (tabla y bandas de la grafica) | Implementado (probar: usuario) | 4 |
| REQ-127 | Historial: grafica de agua disponible (pestaña, lecturas invalidas, eje en cb, tension en la informacion) y humedad de sensores Ms | Corregido (probar: usuario) | 3 |
| REQ-128 | Historial: "U.Frio acum." (unidades frio acumuladas por dia en el periodo) en lugar de "H.Frio" puntual | Implementado (probar: usuario) | 1 |
| REQ-129 | Unidades frio por temporada del cultivo: columna U.Frio solo en temporada, acumulado desde su inicio; ficha con "Fuera de temporada" / "No aplica" | Implementado (probar: usuario) | 1 (+1 ajustada) |
| REQ-130 | Historial: icono del clima por dia en la tabla (junto a la fecha) y en la grafica, tambien para los ultimos dias | Implementado (probar: usuario) | 1 |
| REQ-131 | Historial: tablas con desplazamiento horizontal propio y fecha fija | Corregido (probar: usuario) | 1 |
| REQ-132 | Historial: iconos del clima en las graficas (periodo elegido al abrir el sensor, dias del borde, redibujo al cargar) | Corregido (probar: usuario) | 1 |
| REQ-133 | Nevera: tarjetas con temperatura primero, humedad despues y estado del sensor (Helado, Adecuado, Caliente) | Implementado (probar: usuario) | 3 |
| REQ-134 | Nevera: humedad en segunda columna, fondo por estado y tarjeta comun para puerta, corriente, presion y caudal; ultima fila sin correrse | Implementado (probar: usuario) | 2 (+2 ajustadas) |
| REQ-135 | Nevera: titulo mas grande, configuracion al tocar la tarjeta, solo boton de grafica (mas grande) | Implementado (probar: usuario) | 1 |
| REQ-136 | Nevera: boton de grafica mas ancho (96 px) con la altura anterior (36 px) | Implementado (probar: usuario) | (REQ-135 ajustada) |
| REQ-137 | Cabecera cortada al trabajar con el mapa (iOS/Android): alto del mapa al espacio visible y vista siempre arriba | Corregido (probar: usuario) | 2 |
| REQ-138 | Resumen: equipo de los cultivos sin sensor, Atiende primero con desplazamiento, semaforo a notificaciones, helada segun el periodo del cultivo | Implementado (probar: usuario) | 3 |
| REQ-139 | Estacionario: tarjetas profesionales en Plan de riego \\ Parcelas (estado, cultivo, superficie, duracion, humedad) | Implementado (probar: usuario) | 2 |
| REQ-142 | Neveras e invernaderos: icono de sensor sin datos (`lo` negativo) en la tarjeta y notificacion "no se actualiza desde ..." | Implementado (probar: usuario) | 5 |
| REQ-140 | Estacionario: guardar el programa de riego sin iniciarlo | Implementado (probar: usuario) | 1 |
| REQ-141 | Estacionario: "En espera" en las tarjetas de parcelas y motor | Implementado | 1 |
| REQ-143 | Invernadero: mismo panel, sensores, logs y avisos que la nevera; alta en el asistente | Implementado (probar: usuario) | 4 |
| REQ-144 | Invernadero: varios cultivos por sensor (formulario, tarjeta y resumen) | Implementado (probar: usuario) | 4 |
| REQ-145 | Sensores: limites configurables de cada parametro medido (humedad, temperatura, humedad relativa, presion, caudal, corriente) | Implementado (probar: usuario) | 2 (+1 ajustada) |
| REQ-146 | Servidor (WS v7): el promedio diario de los tensiometros ignora 0 ("no listo") y 240 ("error") | Implementado (subir v7) | PHP 1 |
| REQ-147 | Sensor sin datos tambien en redes de sensores (`lo`); el icono de la tarjeta abre las notificaciones | Implementado (probar: usuario) | 2 (+2 ajustadas) |
| REQ-148 | Invernadero: sin rango de temperatura por defecto; estado "Sin límites" hasta que el usuario los defina | Implementado | 2 |
| REQ-149 | Alertas push: humedad relativa (redes) y neveras/invernaderos (t, h, psi, fl, i), solo con "avisar" | Implementado (desplegar funciones: usuario) | 5 |
| REQ-150 | Unidades frío: horas cálidas restan, temporada propia por sensor y recálculo de los días inflados (antes del 21/11) | Implementado (probar: usuario) | 4 (+1 ajustada) |
| REQ-151 | Corrige en la base los nombres de cultivo "Jalape��o" y "Manazana" (catálogo y equipos) | Implementado (probar: usuario) | 4 |
| REQ-152 | Neveras e invernaderos sin la barra de menú (Historial, Sensores, Usuarios) | Implementado | 1 |
| REQ-153 | PWA: arranque rápido en el celular, una sola recarga por actualización; neveras sin el hueco de la barra | Implementado (probar: usuario) | 5 |
| REQ-154 | Cloud Functions en Node.js 22 (Node.js 20 retirado) | Implementado (desplegar: usuario) | - |
| REQ-155 | Resumen por enfoques (roles): alertas sin ruido, 4 indicadores, qué atender, lo que toca hoy, cultivos por prioridad | Implementado (probar: usuario) | 4 (+7 ajustadas) |
| REQ-156 | Resumen: 6 indicadores por importancia y certeza (nuevos: consumo de agua y riesgo de plagas) | Implementado (probar: usuario) | 4 |
| REQ-157 | Satélite: progreso, todas las áreas y copia local; barra inferior en iPhone; compartir la app en el menú lateral | Implementado (probar: usuario) | 6 (+4 ajustadas) |
| REQ-158 | Satélite: solo las imágenes de las áreas visibles en el mapa (máx. 25 por vista) | Implementado (probar: usuario) | 1 |
| REQ-159 | Satélite: consultar si hay imagen más reciente solo cuando el usuario la pide | Implementado | 3 ajustadas |
| REQ-160 | Resumen: helada agrupada por impacto con acción de contención; configuración pendiente aparte del rescate de hoy | Implementado (probar: usuario) | 3 |
| REQ-161 | "Agregar equipo" en 2 columnas | Implementado | 1 |
| REQ-162 | Asistentes Agregar equipo (3 pasos) y Agregar sensor (4 pasos) con barra de pasos navegable | Implementado (probar: usuario) | 3 (+1 ajustada) |
| REQ-163 | Asistentes: sin lat/long repetidas; no se avanza sin tipo ni sin nombre e identificación | Implementado | 2 (+2 ajustadas) |
| REQ-164 | Alta con contraseña confirmada y validada; recuperación de contraseña en español con regreso a la app | Implementado (probar: usuario) | 2 (+2 ajustadas) |
| REQ-165 | Usuario nuevo: espacios en la contraseña, app limpia al cambiar de usuario, icono en la bienvenida | Implementado (probar: usuario) | 3 |
| REQ-166 | Acceso: autocompletado legible y casilla "Mostrar contraseñas" | Implementado (probar: usuario) | 1 ajustada |
| REQ-167 | No se entra sin verificar el correo (cuentas nuevas de correo y contraseña) | Implementado (probar: usuario) | 2 (+3 ajustadas) |
| REQ-168 | Resumen: bienvenida siempre que no hay equipos; "Cargando" mientras llegan | Implementado | 2 (+1 ajustada) |
| REQ-169 | Servidor (WS v8): hasta 20 sensores por sistema (sensorNumber entre 10 y 20); hasta 10, igual que v7 | Implementado (subir v8) | PHP |
| REQ-170 | Servidor (WS v8): sistemas `type = "SCT"` (Irms1, Irms2, Vcc; -1 = fase sin sensor) | Implementado (subir v8) | PHP |
| REQ-171 | Servidor (WS v8): `operationMode` 10 automático (10/30 min) y cualquier otro valor en minutos | Implementado (subir v8) | PHP |
| REQ-172 | Nomenclatura de sensores (WM, WM3, HT, PT, NS, NS5, CP, CP2) con equivalencia de los nombres anteriores (app, WS v8, firmware 3G) | Implementado (probar: usuario) | 6 (+ PHP 6) |
| REQ-173 | WM3 (tensiómetro de 3 mediciones) en las redes de sensores: se trata como WM, alta, ficha con Ms2 y Ms3 (WS v8: `dataWM3`) | Implementado (probar: usuario; desplegar funciones) | 4 (+3 ajustadas, PHP 7) |
| REQ-174 | Servidor (WS v8): Ms (0–240) con 2 decimales o entero (sensores nuevos que lo envían como byte) | Implementado (subir v8) | PHP 2 |
| REQ-175 | Gráfica del WM3: 3 series de agua disponible (una por tensiómetro) | Implementado (probar: usuario) | 2 |
| REQ-176 | Alta de redes de sensores, invernaderos y neveras: valores por defecto, ubicación obligatoria, menú del icono y sensores nuevos en el mapa | Implementado (probar: usuario) | 7 |
| REQ-177 | Equipo de sensores sin sensores (recién creado o tras eliminar el último): "Agregar sensor" se abre solo | Implementado (probar: usuario) | 4 |
| REQ-178 | El sensor eliminado sale del mapa (marcador y parcela) sin recargar; el marcador abre su sensor por Id | Implementado (probar: usuario) | 3 |
| REQ-179 | Ajustes del sistema: Eliminar (oculta el equipo, `active = false`) entre Cancelar y Editar; Editar sobre todos los campos menos Instalación e Id | Implementado (probar: usuario) | 5 |
| REQ-180 | Roles Administrador (control total en todos los equipos, ve eliminados), Desarrollador (trabajador en todos) —solo `profile.role`, sin vínculos— y Técnico (invitado, solo consulta) | Implementado (probar: usuario) | 8 |
| REQ-181 | Notificaciones: Sin leer (abierto) e Historial (cerrado) como acordeón; interruptor "Avisos de todos los equipos" para administrador y desarrollador (apagado por defecto) | Implementado (probar: usuario) | 3 |
| REQ-182 | Estaciones meteorológicas en el mapa: icono, agrupación según la zona visible, ficha (Parámetros del día, Historial, Cómo llegar); coordenadas de UNIFRUT REM; estaciones.php con CORS y viento | Implementado (probar: usuario) | 6 |
| REQ-183 | Corrección: eliminado = `deleted: true` (no `active`, que ocultaba equipos antiguos con active=false); estaciones.php con CORS `*` | Implementado (probar: usuario) | 0 (ajustadas) |
| REQ-184 | Estaciones de varias redes (UNIFRUT, JCAS/UACJ, CONAGUA SIH, NOAA NCEI, Meteostat, Synoptic) vía WS/meteo; icono por red, condiciones actuales y notas | Implementado (probar: usuario) | 5 |
| REQ-185 | Frecuencia mínima 10 min (redes de sensores), lecturas viejas del gateway (lo < 1), temperatura no medida por tipo, alertas con 20 sensores, radio robusto en el firmware | Implementado (probar: usuario) | 2 |
| REQ-186 | Registro versión 8 de tamaño variable (version, sensorCounter, sensorList, un arreglo por sensor) y códigos de error comunes (T −127, Hr −1, psi −1); la app y las alertas lo convierten al leer | Implementado (probar: usuario) | 6 |
| REQ-187 | Etiqueta del sensor en el mapa según lo que mide: presión en psi o "Presión no medida", caudal, Hr de los sensores de ambiente; ya no "-- Humedad adecuada" | Implementado (probar: usuario) | 4 |
| REQ-188 | Iconos en la ventana de la estación; Ajustes: estación meteorológica cercana (todas las redes), Open-Meteo o ninguna (`weatherSource`), respetado por WS/v8 | Implementado (probar: usuario) | 5 |
| REQ-189 | "Agregar equipo" con los iconos del listado; el equipo seleccionado emite una onda suave en el mapa | Implementado (probar: usuario) | 2 |
| REQ-190 | Estaciones sin información: UNIFRUT dejó de publicar el reporte diario de muchas estaciones; WS/meteo agrega sus condiciones actuales, reparte los rangos por año y descarta valores imposibles | Implementado (probar: usuario) | 0 (3 en WS/meteo) |
| REQ-192 | Resumen, fase 1: suelo saturado como exceso de agua, caudal con unidad explícita, plagas "Riesgo bajo" y equipos inactivos (7 días sin reportar) solo en Campo y Administración | Implementado (probar: usuario) | 5 |
| REQ-193 | Resumen, fase 2: banner = estado general; una sola lista "Requiere tu atención" con acción y casilla; 5 indicadores (Riego, Suelo, Agua en uso, Clima con riesgos, Sanidad) por enfoque; Mis cultivos primero los que piden atención | Implementado (probar: usuario) | 6 |
| REQ-194 | Resumen, fase 3: "Agua hoy" (registros de los pivotes × caudal) y porcentaje de 3 días frente a la demanda (ET0 Open-Meteo × Kc FAO-56 − lluvia); hasta 3 recomendaciones con dónde, qué, acción y dato (`logic/agua.js`) | Implementado (probar: usuario) | 6 |
| REQ-195 | Motor de decisión de riego por parcela (`logic/decision.js`): con sensor manda la medición; sin sensor, satélite (NDVI por parcela), fase (Kc FAO-56), época (reposo) y clima (estación u Open-Meteo); decisión, lámina, cuándo, evidencias y confianza en "Decisiones de hoy" | Implementado (probar: usuario) | 8 |
| REQ-196 | Decisiones de hoy: título "cultivo · red" (sin el alias del sensor) y una tarjeta por red, cultivo y decisión; vista satelital solo con las parcelas del equipo seleccionado (`satelite.areasDelEquipo`) | Implementado (probar: usuario) | 2 |
| REQ-197 | Estilos que solo cargaban al recargar a mano: el service worker revisa en segundo plano los .css y .html con ?v= (la copia con contenido viejo se corrige sola); CACHE_NAME v1.16; versiones nuevas | Implementado (probar: usuario) | 1 |
| REQ-198 | Indicadores con estado en palabras, detalle al tocarlos (lista que los respalda, cada fila abre su equipo) y nuevo KPI "Inteligencia agronómica"; "Agua hoy" solo con volumen medido | Implementado (probar: usuario) | 4 |
| REQ-199 | Indicadores: detalle en ventana modal; tarjetas redondeadas; selección con borde y fondo tenue; certeza arriba a la derecha; sin "Ver detalle"; "Recomendaciones" con etiqueta "Analítica" | Implementado (probar: usuario) | 0 (ajustadas) |
| REQ-200 | Detalle de cada indicador agrupado según lo que responde (Recomendaciones por confianza y fuentes, Riego por estado, Suelo por zona, Agua con barras, Clima en mosaico); todas las secciones del Resumen plegables con el mismo encabezado | Implementado (probar: usuario) | 2 |
| REQ-201 | Decisiones de hoy y Mis cultivos: todo de una vez (sin "Ver todos") en un cuadro de alto fijo con desplazamiento; franja de color por estado en cada cultivo | Implementado (probar: usuario) | 1 |
| REQ-202 | Decisiones de hoy y Mis cultivos: desplazamiento sin barra visible (`scrollbar-width: none` y `::-webkit-scrollbar`) | Implementado (probar: usuario) | 0 (ajustada) |
| REQ-203 | KPI Recomendaciones con conteo por confianza; etiquetas Confianza alta/media/baja que filtran Decisiones de hoy (alta por defecto); Mis cultivos con un estado que junta sensor, recomendación, vigor e incidencias de sus equipos (franja coherente, icono del equipo, sin "sin problemas") | Implementado (probar: usuario) | 2 |
| REQ-204 | KPI Recomendaciones: lo principal "N parcelas necesitan una decisión hoy" y debajo el conteo por urgencia; Decisiones de hoy con etiquetas de urgencia alta/media/baja (por defecto la más urgente con parcelas); sustituye la confianza de REQ-203 | Implementado (probar: usuario) | 0 (reemplazada) |
| REQ-205 | En el enfoque "Todo", "Mis cultivos" empieza contraída; lo abierto/cerrado se recuerda por enfoque (`dta-resumen-secciones-v2`, clave `enfoque\|sección`) | Implementado (probar: usuario) | 0 (ajustada) |
| REQ-206 | Zoom del mapa hasta 21: imagen de Esri hasta el último nivel que exista en la zona (18 o 19-20) y, después, ampliación de la última imagen con aviso "Imagen ampliada ×N" | Implementado (probar: usuario) | 3 |
| REQ-207 | BD de cultivos v3: 81 fichas (PWA + AgroSat) con variantes, grupos, 126 plagas con síntomas y manejo, Kc, índices satelitales y planes FAO-56 validados; fichas técnicas con pestañas; decisiones con el Kc de la ficha; alertas por nombres anteriores | Implementado (importar /cultivos y desplegar functions) | 3 |
| REQ-208 | Aviso de temporada al iniciar la app: felicitación de Navidad 2026 (20 dic–6 ene), una vez por sesión, con "No volver a mostrar" | Implementado | 2 |
| Prueba manual del resto | listado de equipos, retraso de comunicacion, alarma de nevera, plan de riego |
| Empaquetado nativo | Capacitor (Android/iOS), objetivo final de la refactorizacion |

## Version de los assets

`core.js?v=26.11.07.001`, `logic/login.js?v=26.11.06.002`; componentes y factories con su propio `?v=` (la prueba de estructura exige que plantilla y script coincidan). Al modificarlos hay que **subir ese
valor** en `index.html`, o el navegador puede seguir ejecutando la copia anterior.

## Recarga limpia (si algo no cuadra)

DevTools -> Application -> Service Workers -> Unregister; Storage -> Clear site data; `Ctrl+Shift+R`.
Las trazas `[app] core.js <version>` confirman que se esta ejecutando el fichero correcto.

## Versionado y push

- El repositorio es el **padre** (`dta-agricola`): PWA3 no tiene `.git` propio y se versiona ahi.
- `Desarrollo/PWA2` **si** tiene su propio `.git`, pero ademas esta versionado en el padre: es una
  situacion hibrida y explica que en GitHub Desktop aparezcan dos proyectos distintos.
- `main` puede rechazar un push por **secret scanning** si el rango toca ficheros con credenciales.
  Herramienta correcta: **rotar la clave**, no desbloquear el aviso. `git rm --cached` solo evita que
  se siga versionando: el historial conserva el secreto.
- El arbol limpio en GitHub Desktop **no** significa que no haya commits: los commits estan en
  **History** de la rama `main`, y lo que aparece en "Changes" son ficheros sin commitear
  (por ejemplo, el trabajo de `Desarrollo/Embebido`).

```powershell
git -C C:\Users\admin\Documents\GitHub\dta-agricola status -sb      # main...origin/main
git -C C:\Users\admin\Documents\GitHub\dta-agricola log --oneline -5
git -C C:\Users\admin\Documents\GitHub\dta-agricola push origin main
```
