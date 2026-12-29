# Cambios de PWA3

Formato: una entrada por version publicada; cada linea apunta a su especificacion en `docs/spec/`.
Versionado semantico (`package.json -> version`):

- **MAYOR**: cambia el contrato con el firmware o el esquema de la base de datos (requiere migracion).
- **MENOR**: funcionalidad nueva o refactorizacion visible (un componente nuevo, una pantalla).
- **PARCHE**: correcciones sin cambios visibles de alcance.

Cada version publicada lleva una etiqueta de git `pwa3-vX.Y.Z` sobre el commit desplegado.

## [Sin publicar] - candidata a 1.1.0

### Agregado
- **REQ-208**: al abrir la app aparece la felicitación de Navidad 2026 (del 20 de diciembre al 6 de enero). Se cierra con la ×, "Cerrar", tocando fuera o con Escape; sale una vez por sesión y "No volver a mostrar" la oculta en ese dispositivo.
- **REQ-207**: nueva BD de cultivos (81 fichas, compartida con AgroSat): fichas corregidas y nuevas (alfalfa, pino, zacate, mezquite, roble, banana, cardamomo, mango, arroz, piña, cacao, berries, hortalizas y leguminosas por separado…). Las fichas técnicas se filtran por grupo y muestran el plan con dosis, las plagas y enfermedades con qué buscar, cuándo y cómo manejarlas, y los datos técnicos. Las recomendaciones usan el coeficiente de cada cultivo y las alertas ya activadas siguen funcionando con los nombres nuevos.
- **REQ-206**: el mapa se puede acercar más (hasta el nivel 21). Usa la imagen satelital más detallada que exista en la zona y, pasado ese punto, amplía la última imagen manteniendo alineados parcelas, sensores y pivotes; un aviso indica cuándo la imagen está ampliada.
- **REQ-205**: en el enfoque "Todo", "Mis cultivos" aparece contraída; cada enfoque recuerda qué secciones dejaste abiertas o cerradas.
- **REQ-204**: el indicador Recomendaciones destaca cuántas parcelas necesitan una decisión hoy y cuántas hay de urgencia alta, media y baja; "Decisiones de hoy" se filtra por urgencia (empieza en la más urgente que tenga parcelas).
- **REQ-203**: el indicador Recomendaciones muestra cuántas hay de confianza alta, media y baja; "Decisiones de hoy" tiene etiquetas para ver las de cada confianza (alta por defecto). "Mis cultivos" ya no dice "sin problemas" cuando hay recomendaciones de riego, vigor bajo o equipos con falla: cada cultivo junta todo eso, con su franja de color coherente y un icono del estado de su equipo.
- **REQ-202**: "Decisiones de hoy" y "Mis cultivos" se desplazan sin mostrar la barra de desplazamiento.
- **REQ-201**: "Decisiones de hoy" y "Mis cultivos" muestran todo de una vez dentro de un cuadro con desplazamiento (ya no alargan la página), y cada cultivo lleva una franja de color según su estado.
- **REQ-200**: cada indicador muestra un detalle propio: Recomendaciones agrupadas por confianza (alta con sensor, media con el modelo, baja con pocos datos) y las fuentes que las respaldan; Riego por estado de los equipos; Suelo por zona de humedad; Agua con barras frente a la demanda; Clima como mosaico de valores. Todas las secciones del Resumen se pliegan y despliegan con el mismo encabezado, y la app recuerda cómo las dejaste.
- **REQ-199**: el detalle de cada indicador se abre en una ventana; tarjetas redondeadas, la seleccionada con borde y fondo tenue, la etiqueta de certeza arriba a la derecha y sin "Ver detalle". "Inteligencia agronómica" se llama ahora "Recomendaciones" (etiqueta "Analítica").
- **REQ-198**: cada indicador del Resumen dice su estado en palabras ("Faltó agua: se aplicó 35 % de lo que pidió el cultivo en 3 días") y al tocarlo muestra el detalle que lo respalda, con acceso a cada equipo. Nuevo indicador "Inteligencia agronómica" con las parcelas que necesitan una decisión hoy. "Agua hoy" ya no muestra 0 m³ mientras se riega: dice el caudal en uso.
- **REQ-197**: ya no hace falta recargar a mano para que carguen los estilos: si la app guardó una hoja de estilos vieja, se renueva sola en la siguiente apertura. Al publicar, la app recarga una vez y borra las copias anteriores.
- **REQ-196**: en "Decisiones de hoy" el título es el cultivo y la red (ya no el nombre de cada sensor) y los sensores de una red con la misma decisión se juntan en una tarjeta; la vista satelital de un equipo carga solo sus parcelas (antes, las de todos los equipos a la vista).
- **REQ-195**: "Decisiones de hoy": una decisión de riego por parcela (regar ya, regar hoy, esperar la lluvia, no regar, detener, aumentar o reducir el riego), con cuánta agua y cuándo, las evidencias de cada fuente (sensor, satélite, cultivo y fase, clima, riego aplicado) y su nivel de confianza. Con sensor manda la medición; sin sensor decide el modelo con la imagen satelital (NDVI de cada parcela), la fase del cultivo, la época del año y el clima de la estación asociada o de Open-Meteo.
- **REQ-194**: el Resumen calcula el agua aplicada por los pivotes (horas regando × caudal) y la compara con lo que pidió el cultivo en los últimos 3 días (ET0 de Open-Meteo × Kc del cultivo, menos la lluvia). Nueva sección "Recomendaciones del día" (hasta 3): falta o exceso de agua, lluvia que permite posponer el riego y suelo seco, cada una con dónde, qué hacer y el dato que la respalda.
- **REQ-193**: Resumen reorganizado. El banner da el estado general (cuántos problemas, sin repetirlos); "Qué atender primero" y "Lo que toca hoy" son una sola lista, "Requiere tu atención", donde cada aviso trae su acción y se marca como hecho; 5 indicadores en lugar de 6 (sin "Pendientes"): Riego, Suelo (cuántos sectores necesitan agua), Agua en uso, Clima (helada, calor, lluvia o viento de las próximas 24 h) y Sanidad; cada enfoque (Riego, Agronomía, Campo, Administración) ve los suyos en su orden; "Mis cultivos" muestra primero los que piden atención.
- **REQ-192**: Resumen más claro. El suelo saturado aparece como "Exceso de agua" (antes "Adecuado"), el indicador de humedad dice cuántos sectores están bien, secos o con exceso, el caudal se captura con su unidad (L/s, m³/h o m³/s; antes decía m³/s y se usaba como L/s), plagas dice "Riesgo bajo" en lugar de "Sin riesgo" y los equipos con 7 días o más sin reportar dejan la lista diaria y se ven solo en Campo y Administración.
- **REQ-190** (servidor): las estaciones de UNIFRUT que ya no publican el reporte diario muestran sus condiciones actuales; los historiales que cruzan el año ya no salen vacíos; HR y temperaturas imposibles quedan sin dato.
- **REQ-189**: "Agregar equipo" muestra los mismos iconos del listado de equipos; en el mapa, el equipo seleccionado emite ondas del color de su estado, con borde blanco y sombra para que contrasten con cualquier fondo.
- **REQ-188**: iconos en las variables de las estaciones meteorológicas; en los Ajustes de las redes de sensores se elige la fuente de datos meteorológicos: una estación cercana de cualquier red, Open-Meteo o ninguna (requiere WS/v8 actualizado).
- **REQ-187**: en el mapa, cada sensor muestra lo que mide: la presión en psi (o "Presión no medida"), el caudal, o temperatura y Hr en los de ambiente; antes un sensor de presión decía "-- Humedad adecuada".
- **REQ-186**: lectura de los registros versión 8 de WS/v8 (un arreglo por sensor con los campos de su tipo, `version`, `sensorCounter`, `sensorList`) en la app y en las alertas; los registros anteriores se leen igual. Publicar junto con WS/v8 y las Cloud Functions. Las tarjetas de neveras e invernaderos muestran "Falla del sensor" cuando el sensor informa un código de error.
- **REQ-184**: estaciones meteorológicas de JCAS/UACJ, CONAGUA SIH, NOAA NCEI, Meteostat y Synoptic Data (con token) además de UNIFRUT, con un color por red; todas se consultan por el nuevo servidor `WS/meteo` (hay que subirlo).
- **REQ-182**: estaciones meteorológicas en el mapa del equipo, agrupadas según la zona visible, con ficha (Parámetros del día, Historial con gráfica y tabla, Cómo llegar). Requiere subir `WS/estaciones.php` (CORS y viento).
- **REQ-181**: en Notificaciones, Sin leer e Historial se abren y cierran como acordeón (Sin leer abierto, Historial cerrado). Administrador y desarrollador tienen el interruptor "Avisos de todos los equipos" (apagado por defecto) para recibir con la app abierta los avisos de los equipos de todos los usuarios.
- **REQ-180**: roles Administrador (control total en todos los equipos, ve los eliminados con un punto rojo y los puede restaurar), Desarrollador (permisos de trabajador en todos los equipos) y Técnico (solo por invitación, solo consulta). Administrador y desarrollador se marcan solo en `profile.role`: no se vinculan a los equipos ni aparecen en Usuarios. Observadores y técnicos ya no pueden cambiar nada. Solo propietario y administrador eliminan equipos. Requiere desplegar las reglas de la base.
- **REQ-179**: botón Eliminar en Ajustes del sistema (entre Cancelar y Editar): oculta el equipo para todos sus usuarios sin borrar sus datos (`active = false`) y deja de enviar sus alertas. Editar ahora desbloquea todos los campos (también Temperatura, Muestreo, Zona horaria y Horario de verano) menos Instalación e Id del equipo; Cancelar deshace lo editado. Requiere desplegar las funciones.
- **REQ-177**: al crear una red de sensores, invernadero o nevera, se abre el equipo nuevo con el asistente "Agregar sensor"; también al abrir uno sin sensores o al eliminar su último sensor.
- **REQ-175**: la gráfica de humedad del suelo de un WM3 muestra 3 series de agua disponible, una por tensiómetro.
- **REQ-173**: tensiómetro de 3 mediciones (WM3) en las redes de sensores: se da de alta como cualquier sensor, se comporta como el WM (lectura principal Ms1) y su ficha muestra Ms2 y Ms3. Requiere WS v8 y desplegar las funciones.
- **REQ-172**: nomenclatura nueva de sensores (WM, WM3, HT, PT, NS, NS5, CP, CP2): la app reconoce los Id nuevos y los nombres anteriores (NS = NPK, NS5 = NPKML, PT = Psi) y muestra el Id en las opciones de tipo. Se sigue guardando el nombre anterior mientras los equipos usen el servidor WS v7.

### Corregido
- **REQ-185**: "Detener búsqueda de sensores" deja la red en automático (10 min) en vez de 3 min; las alertas de sensores leen hasta 20 sensores y el orden real de `dataRaw` (ETc / horas frío). En WS/v8: mínimo 10 min en redes de sensores, ya no se guardan lecturas viejas del gateway como nuevas y la temperatura "no medida" se distingue por tipo de sensor (no por el formato).
- **REQ-183**: volvieron a verse los equipos (sobre todo redes de sensores) que tenían `active = false` desde antes: un equipo eliminado ahora se marca con `deleted = true`. Las estaciones meteorológicas no cargaban sus datos: `estaciones.php` permite que la app lo consulte (hay que subirlo).
- **REQ-178**: al eliminar un sensor de una red de sensores, su marcador y su parcela desaparecen del mapa sin recargar, y los marcadores restantes abren el sensor correcto.
- **REQ-176**: al crear una red de sensores, invernadero o nevera se guardan los valores por defecto del tipo y la ubicación (ahora obligatoria); al tocar el icono del equipo sale su menú (Historial, Sensores, Usuarios, Ajustes) y los sensores nuevos aparecen sin definir umbrales ni recargar. Se corrige el error del campo de velocidad en Ajustes.
- **REQ-168**: sin equipos siempre se ve la bienvenida (antes a veces el resumen en cero); mientras llegan los equipos, "Cargando tus equipos…".
- **REQ-166**: acceso: el autocompletado del navegador ya no tapa el texto; "Mostrar contraseñas" como casilla debajo del alta.
- **REQ-165**: la contraseña ya no se recorta (los espacios se validan); al entrar un usuario distinto la app se recarga limpia (no quedan datos del anterior); la bienvenida usa el icono de la app.
- **REQ-164**: alta de usuario con contraseña confirmada y validada (6+ caracteres, letras y numeros), correo de verificacion; recuperar contraseña con correo en español, regreso a la app y mensaje que orienta (spam, cuentas de Google).
- **REQ-163**: asistentes de alta: sin latitud/longitud repetidas en Agregar equipo; no se avanza sin tipo ni sin nombre e identificacion (equipo y sensor); cada Agregar sensor empieza de cero.
- **REQ-161**: "Agregar equipo": los tipos de equipo en 2 columnas (3 en pantallas anchas); antes salian uno por fila pegados a la derecha.
- **REQ-158**: vista satelital: solo se piden las imagenes de las areas que se ven en el mapa (y las que entran al moverlo; maximo 25 por vista), no las de todos los equipos.
- **REQ-154**: Cloud Functions en Node.js 22 (Node.js 20 ya no se puede desplegar desde el 30/10/2026).
- **REQ-153**: arranque mas rapido de la PWA en el celular (index.html con tiempo maximo de red y archivos versionados desde la copia), una sola recarga por actualizacion y sin el hueco de la barra en neveras/invernaderos.
- **REQ-151**: nombres de cultivo mal escritos en la base ("Jalape��o" → Jalapeño, "Manazana" → Manzana): la app los corrige en el catalogo y en los equipos al leerlos.
- Servidor (WS v7): el promedio diario de los tensiometros incluia las lecturas "no listo" (0) y "error" (240) y salia sesgado; ahora se ignoran. (REQ-146)
- En iOS y Android, al trabajar con el mapa la vista se descuadraba y la cabecera quedaba cortada (sin titulo ni controles). El mapa media mas que la pantalla y el navegador desplazaba la vista; ahora su alto se ajusta al espacio visible y la vista vuelve arriba si algo la desplaza. (REQ-137)
- Historial: las graficas no mostraban los iconos del clima. Al abrir un sensor se veian solo las lecturas del dia (aunque "Semana" apareciera elegido) y su unico icono, el del borde, se descartaba; ahora se carga el periodo elegido, los dias del borde se dibujan y los iconos que cargan tarde redibujan la grafica vigente. (REQ-132)
- Historial: en el celular las tablas mas anchas que la pantalla movian toda la ventana; ahora se desplazan dentro de su caja y la fecha queda fija a la izquierda. (REQ-131)
- Historial: la grafica de "Agua disponible" no se redibujaba al tocar su pestaña (el clic estaba partido); las lecturas "no listo" (0), error (240) y sin dato salian como 100 %; el eje rotulaba mal los cb. La humedad de los sensores Ms leia otra posicion del registro. (REQ-127)
- El menu lateral quedaba por debajo de la cabecera; ahora se abre en primer plano, desde arriba. (REQ-119)
- El mapa de un equipo aparecia desplazado (el equipo en una esquina o fuera de la vista): ahora, al entrar al equipo
  o volver a la vista de mapa, se encuadra en su zona (sensores y parcelas, parcelas o circulo del pivote). (REQ-117)
- Listado en escritorio: tarjetas de alturas distintas dejaban huecos en la cuadricula; ahora todas miden lo mismo.
  (REQ-116)
- Login con Google fiable: `authDomain` = dominio de hosting; popup solo en local; errores visibles. (REQ-035)
- "Salir" cierra de verdad la sesion de Firebase. (REQ-035)
- Foto del usuario en la barra superior y en el menu lateral. (REQ-036)
- No aparecian los equipos: la CSP bloqueaba la conexion de respaldo de Realtime Database. (REQ-037)
- Mensajes de error del login visibles, debajo del formulario; `auth/internal-error` por credenciales se explica. (REQ-039)
- Los cultivos no se cargaban nunca (fichas, plan de riego, selector de cultivo, enfermedades). (REQ-040 F-5)
- Abrir una ficha tecnica por segunda vez ponia todas las etapas en el dia 0. (REQ-040 F-1)
- Enlace "Ver mas" de Ayuda roto (la URL estaba en `class`). (REQ-043)
- La fecha de nacimiento del perfil daba error al reabrirlo y salia vacia. (REQ-045 P-6)
- "Perfil actualizado" se anunciaba antes de guardar. (REQ-045)
- Modales de Bootstrap desfigurados por las reglas globales de Materialize/style.css (capa blanca a pantalla
  completa, contenido encima del titulo). (REQ-049)
- Programa de riego: "Iniciar" cerraba antes de validar; "Eliminar" sin confirmacion; "Repetir cada" vacio en
  programas nuevos; temporizadores con el mismo id. (REQ-050)
- La camara del lector QR seguia encendida al cerrar el modal sin pulsar el boton. (REQ-052)
- La tarjeta del sensor mostraba "Seco -99%" cuando no habia lectura; ahora "Sin dato". (REQ-052)
- Estacionario: "Aceptar" en Configurar parcela dejaba en 0 la duracion del primer riego programado; en el riego a
  demanda un 0 escrito se guardaba como el valor por defecto (0 °C -> 20 °C); los valores por defecto no llegaban a
  las parcelas; "Editar fecha de riego" mostraba NaN en los dias. (REQ-061 E1)
- `npm run verificar` (y por tanto publicar) no terminaba: la prueba de arranque dejaba el servidor abierto. (REQ-104)
- Al iniciar la app se veia en la esquina el contador de notificaciones como expresion sin procesar. (REQ-103)
- Publicar con `npm run publicar:vista-previa` y `npm run publicar:produccion`: comprueban exclusiones de secretos, git
  y pruebas antes de desplegar, y produccion pide confirmacion escrita. Corregido el comando de PROMOTE.md. (REQ-102)
- Vista satelital con la paleta estandar rojo-amarillo-verde de los servicios satelitales (antes amarillenta); numero
  de cada parcela en el mapa del estacionario; barra superior del listado en verde oscuro. (REQ-112)
- Listado: el color del estado no se aplicaba a las tarjetas (todas grises); ahora liston fuerte y fondo tenue por
  estado, alertas como etiqueta de color, iconos gris oscuro y valvulas en una fila. (REQ-111)
- Listado: textos mas grandes, iconos en negro, fondo tenue del color del estado, valvulas y motor del estacionario y
  mensajes cortos ("Suelo seco en Nogal", o "Requiere atencion" / "Accion inmediata"). (REQ-110)
- Los mapas no cargaban bien y las parcelas de sensores no se dibujaban al entrar (mapa creado oculto). (REQ-110)
- Aspecto de producto: barra superior oscura en dos lineas (el titulo ya no se corta), tarjetas del listado solidas con
  el estado en lenguaje claro ("Operando (237°) · Sin alertas", "Alerta: suelo seco en Sensor 2") y fecha/hora bajo el
  clima; boton flotante de mapa/mosaico en la red de sensores; notificaciones solo en el listado. (REQ-109)
- Corregida la hora con doble ":" (09::48) en la cabecera y el historial. (REQ-109)
- Pantalla de inicio con el icono de la app animado (rebote, destello, pulso y satelite en orbita) con barra de avance real de la carga y
  la version. (REQ-105)
- Notificaciones: ya no aparecen avisos emergentes al iniciar; boton flotante con contador cuando hay nuevas y ventana
  con "Sin leer" e "Historial" (tipo, fecha y hora, urgencia), incluidas las push recibidas con la app cerrada. (REQ-101)
- Menu del equipo en el mapa rediseñado: cabecera con el pin del equipo y su estado, opciones alineadas (Historial,
  Sensores/Planes, Usuarios y Ajustes) y boton "Como llegar". (REQ-100)
- Mapa de la red de sensores: sobre cada sensor flotan su temperatura y su etiqueta de humedad, sin recuadro y
  legibles sobre cualquier fondo, en letra grande. (REQ-098, REQ-099)
- Graficas del historial de sensores: iconos del clima de cada dia (la CSP bloqueaba Open-Meteo), datos de todas las
  series al tocar cualquier punto, barra con acercar/alejar/ver todo/ir a una fecha, exportar datos (CSV) y guardar
  imagen (PNG); la barra solo en las ventanas de graficas, no en la ficha del mapa. (REQ-093, REQ-094)
- Editar sensor reordenado: nombre, tipo, cultivo, alertas (humedad, temperatura y amenazas biologicas) y
  geolocalizacion; imagen del sensor centrada. (REQ-091)
- Vista satelital (NDVI de Sentinel-2) desde el menu lateral y la barra flotante: en la red de sensores y el
  estacionario, todas las parcelas del usuario; en el pivote, su area circular. Fuente provisional hasta integrar
  DTA-AgroSat; con la imagen visible, las parcelas solo muestran su borde. (REQ-089, REQ-092)
- Mapa: los equipos se marcan con un pin del color de su estado (el mismo que su tarjeta del listado), con el icono
  del tipo, su nombre y borde blanco, en lugar del logo de 50 px. (REQ-088)
- Editar/Agregar sensor: el mapa de "Parcela del sensor" se situa en la ubicacion del sensor y la marca con un pin. (REQ-087)
- El boton de grafica de las fichas de sensores abria siempre la humedad del suelo; ahora abre la de la medicion
  principal (Ms o temperatura), con su titulo e icono. (REQ-085, REQ-086)
- Historial: al desplazarse por una grafica ampliada, esta volvia a empezar (el clic al soltar la reconstruia). (REQ-096)
- No se podia guardar la imagen de las graficas (los iconos del clima de otro dominio bloqueaban el lienzo). (REQ-095)
- Tras guardar cualquier ajuste del equipo (p. ej. la vista mapa/mosaico) el mapa quedaba en gris: los ajustes llegan
  sin el log y se perdian las lecturas; ademas, el color de las parcelas no se actualizaba con cada lectura. (REQ-080, REQ-081)
- Los identificadores unicos podian repetirse si se generaban en el mismo milisegundo. (REQ-078)
- Pivote: se podian guardar sectores del plan solapados (p. ej. 0°-150° y 120°-180°). (REQ-060)
- Pivote: un plan nuevo se guardaba casi siempre a la velocidad maxima (comparaba textos: "50" <= "100" es falso);
  el tipo de suelo no se guardaba. (REQ-059)
- Selector de cultivos del pivote ("Nuevo plan" y "Editar plan") vacio o desfasado. (REQ-042)
- Etiquetas que tapaban los datos y selectores que no mostraban lo elegido, en toda la app. (REQ-043 A1-A2)

### Cambiado
- **REQ-167**: las cuentas nuevas de correo y contraseña no entran hasta verificar el correo; al crear la cuenta se envía el enlace y se cierra la sesión; opción "Reenviar enlace de verificación".
- **REQ-162**: "Agregar equipo" como asistente (Tipo, Identificacion, Configuracion con compatibilidad, largo y velocidad, mapa, latitud, longitud y zona horaria) y "Agregar sensor" en 4 pasos (Tipo, Identificacion, Ubicacion, Cultivo y alertas); la barra de pasos navega; en el movil ya no se ven todos los botones a la vez.
- **REQ-160**: Resumen: la helada medida en varios equipos es un solo aviso critico (equipos, sensores, hectareas) con su accion de contencion; la actividad del dia agrupa la helada; la configuracion (cultivos, parcelas, caudal, alertas de plagas) sale de las sugerencias a "Configuracion pendiente".
- **REQ-159**: vista satelital: la consulta de imagen mas reciente solo se hace cuando el usuario activa Satelite (o Reintentar), no al mover el mapa ni por plazo.
- **REQ-157**: vista satelital con progreso de carga, todas las areas del usuario (pivotes y parcelas) y copia local que solo se renueva si hay una imagen mas reciente; barra inferior de pivote/estacionario anclada abajo (iPhone); compartir la app (WhatsApp, Telegram, correo, SMS, enlace, QR, mas) en el pie del menu lateral.
- **REQ-155**: Resumen por enfoques (Todo, Riego, Agronomia, Campo, Administracion): solo lo critico en rojo, confirmaciones agrupadas, 4 indicadores por rol, "Que atender primero" (max. 5), "Lo que toca hoy" (lista de verificacion), sugerencias ligadas a datos, cultivos por prioridad y superficie; en reposo el suelo seco no es urgente.
- **REQ-152**: neveras e invernaderos sin la barra Historial / Sensores / Usuarios (siguen en el menu lateral, donde la opcion dice "Sensores").
- **REQ-150**: unidades frio: las horas calidas restan; temporada de frio propia por sensor (por defecto la del cultivo); los resumenes anteriores al WS v7 (antes del 21/11) se recalculan con Tmin/Tmax desde el 1/11.
- **REQ-148**: invernaderos: sin limites de temperatura definidos la tarjeta muestra "Sin límites" (no aplica el 0-3 °C de las neveras).
- Estacionario, Plan de riego \ Parcelas: el estado de una parcela o del motor con la orden enviada y sin confirmar dice "En espera". (REQ-141)
- Estacionario, Plan de riego \ Parcelas: tarjetas nuevas con el numero y el color del estado (regando, esperando, detenida), nombre, cultivo, superficie, duracion del riego y humedad del sensor asociado; el motor con su estado. Mismo comportamiento al tocarlas. (REQ-139)
- Resumen: en "Mis cultivos" los cultivos sin sensor muestran el equipo donde estan y su estado (y lo abren); "Maiz" y "Maíz" se agrupan. "Atiende primero" va en un area de alto fijo con desplazamiento sin barra. El semaforo abre las notificaciones. Los avisos de helada no se muestran para cultivos en su reposo invernal (p. ej. manzano o nogal de noviembre a febrero/marzo). (REQ-138)
- Nevera: el boton de la grafica es mas ancho (96 px) con la altura de antes (36 px). (REQ-136)
- Nevera: titulo de la tarjeta mas grande (sin agrandar la tarjeta); toda la tarjeta abre la configuracion del sensor, como las fichas de los sensores de suelo, y al pie queda solo el boton de la grafica, mas grande. (REQ-135)
- Nevera: la humedad pasa a una segunda columna (pequeña) junto a la temperatura y la tarjeta toma el fondo atenuado del color de su estado, como el listado. El mismo diseño sirve para sensores de puerta (abierta/cerrada), corriente, presion y caudal (1 o 2 valores) con sus iconos y estados. Tambien: en el listado y en la nevera la ultima fila de tarjetas ya no se corre a la derecha. (REQ-134)
- Nevera: tarjetas nuevas, con la temperatura grande y en el color de su estado ("Helado", "Adecuado", "Caliente", segun los umbrales del sensor o 0 y 3 °C), luego la humedad (con "Seca/Adecuada/Alta" si tiene umbrales) y al pie bateria, grafica y configuracion. (REQ-133)
- Unidades frio segun el cultivo: la columna "U.Frio" del historial solo aparece si el cultivo del sensor necesita frio y el periodo toca su temporada (p. ej. nogal 1 nov - 28 feb, manzano 1 nov - 15 mar); el acumulado cuenta solo esas fechas, desde el primer dia de la temporada. La ficha del sensor dice "Fuera de temporada" o "No aplica". (REQ-129)
- Historial: la columna "H.Frio" pasa a "U.Frio acum." (unidades frio del modelo Utah) y muestra el acumulado de cada dia en el periodo, que vuelve a 0 el 1 de noviembre; el valor del dia queda en la informacion de la celda. (REQ-128)
- Historial: colores de los datos segun la capacidad de campo (humedad %), la tension (cb: < 10 azul, < 30 verde, < 60 amarillo, 60+ rojo) y los umbrales de temperatura (o 2 y 20 °C); las bandas de la grafica siguen los mismos criterios. (REQ-126)
- Historial: los controles de la grafica (zoom, calendario, exportar datos e imagen) solo se muestran en PC; en el celular quedan el zoom con dos dedos y el arrastre. (REQ-125)
- Resumen: el semaforo dice "N alertas requieren tu atencion" (antes "cosas"). (REQ-118)
- Menu de perfil dentro del menu lateral; plan actual destacado. (REQ-036)
- Mapa del sistema: parcelas y areas de sensores sombreadas segun la humedad del suelo (con leyenda); tocar una
  parcela abre "Editar parcela" y tocar el area de un sensor abre "Editar sensor". (REQ-052)
- Lector de identificadores con camara (QR y codigos de barras) y NFC en Agregar equipo y en los sensores. (REQ-052)
- Plan de riego del pivote: "Nuevo plan" y "Planificacion" en un solo formulario con validacion en linea y el
  estilo comun; "Eliminar plan" rediseñado. (REQ-059)
- La vista de la red de sensores (mapa o mosaico) se guarda en la red y la eleccion humedad/temperatura en cada sensor
  (ajustes del equipo): todos los que comparten la red ven lo mismo. (REQ-078)
- Fichas de sensores con el formato del listado: lectura grande, nombre y red, zona de humedad, temperatura y Hr,
  bateria, grafica y clima; fondo en degradado segun el nivel de humedad; toda la ficha abre la configuracion (REQ-074); textos del tamaño del listado y ficha mas baja (REQ-075); columna derecha con clima, grafica y bateria (4 niveles),
  e intercambio humedad del suelo / temperatura en cada ficha (REQ-076); degradado de oscuro a claro con el borde y la
  sombra del listado (REQ-079); icono, valor y unidad de la medicion principal en vertical y "Temp." abreviado. (REQ-083)
- Mapa: la parcela se muestra como estimacion (mas transparente) con el marcador del sensor del color de su lectura (REQ-073);
  rayas grises sobre el color si la lectura tiene mas de 24 h; si una parcela tiene varios sensores, el area se
  reparte entre ellos. (REQ-072)
- Ficha del sensor: barras de humedad (0-100 %, tensiometro 240 cb = 0 %) y temperatura (-50..125 °C) con degradado,
  umbrales en su lugar y triangulo de la medicion; la humedad ya no desborda la ficha y la temperatura se muestra
  en la unidad del sistema; barras gruesas y de todo el ancho. (REQ-068, REQ-069); humedad del tensiometro en 6 zonas (saturado ... fuera de rango) con el nombre de la zona como
  etiqueta y temperatura "Riesgo de helada / Temperatura adecuada / Calor extremo". (REQ-070); iconos centrados. (REQ-071)
- Mapa de la red de sensores: tocar la parcela muestra los datos del sensor y tocar el sensor abre su configuracion;
  la ficha abierta ya no se cierra al llegar datos nuevos. (REQ-067)
- Red de sensores: tarjetas compactas y modernas; sin tarjetas fijas sobre el mapa; los umbrales de temperatura se
  ven en la unidad del sistema (°C/°F) y se guardan en °C. (REQ-066)
- Estacionario: codigo de colores comun para parcelas y motor (gris apagado, amarillo sin confirmar, verde encendido;
  blanco en el listado por contraste) en el panel, el listado y el borde de la parcela en el mapa. (REQ-064, REQ-065)
- Estacionario: los botones inferiores son las parcelas 1-7 y la M (motor), que toma el color de su estado; sale la
  imagen del motor. (REQ-063)
- "Sistema": los 6 paneles por tipo de equipo (pivote central y lineal, estacionario, sensores, nevera, pozo) son
  componentes, sin cambio visual; `index.html` -612 lineas. (REQ-057 S1)
- Ventana de velocidades del pivote rediseñada (lamina en pulgadas y mm, fila actual resaltada); en "Nuevo plan"
  el boton (?) no cargaba la tabla y fallaba si el pivote no tenia marca. (REQ-056)
- Planes con borde verde claro; la ayuda (?) de los pivotes ya no se encima a otros campos en el movil. (REQ-055)
- Alertas del sensor: cada umbral separado con su accion (Regar / No regar segun el tipo de sensor; Helada /
  Exceso de calor); el umbral de helada admite valores bajo cero. (REQ-054)
- Modales de sensor en el movil: sin margenes dobles, pasos compactos, alertas que no se cortan y botones
  Atras/Siguiente/Agregar solo con icono. (REQ-053)
- Agregar sensor: pasos visibles, cultivo y fase fenologica (selector) juntos, identificador con lector; Editar
  sensor: parcela del sensor y fase fenologica. (REQ-052)
- Mapa para marcar la posicion de sensores y equipos y el poligono de las parcelas (con superficie y ayuda
  visual); el sensor nuevo puede guardar el area de su parcela. (REQ-051)
- Notificaciones y Ayuda pasan a modales; Notificaciones, Ayuda, Invitar a alguien y Programa de riego con el
  estilo comun de ventanas (`ventana.css`). (REQ-050)
- Fichas tecnicas en un modal sobre la pantalla actual: buscador, insignia gratis/de pago y la ficha como linea
  de tiempo de etapas. (REQ-048)
- Tema comun para toda la app: tres tipos de boton (principal verde, secundario gris, peligro rojo), modales
  con cabecera y pie fijo, campos en caja. (REQ-047)
- "Mi perfil" rediseñado: cabecera con foto y plan, campos con etiqueta encima, problemas como chips,
  botones fijos, errores dentro del perfil. (REQ-045)
- La cabecera del menu lateral (foto, nombre, correo, plan) abre el perfil; "Plan" pasa al final del perfil;
  se elimina "Cambiar de usuario". (REQ-044)
- Arquitectura por componentes: base `app/`, `ui/`, `components/`. (REQ-038)
- Login como componente `<dta-login>`: formulario real (Enter, gestor de contrasenas), botones en el campo,
  alta con "Cancelar". `autentication.js` retirado. (REQ-039)
- Ayuda y Fichas tecnicas como componentes `<dta-ayuda>` y `<dta-fichas-tecnicas>`; el aviso de ficha de pago
  se muestra en la vista. (REQ-040)
- Bootstrap 5.3 (aislado en `.bs`, servido desde la app) convive con Materialize; Ayuda y Fichas tecnicas
  migrados: acordeon, list-group y modales de Bootstrap. El login sigue en Materialize. (REQ-043 fases B-C)

### Anadido
- **REQ-156**: Resumen con 6 indicadores ordenados por importancia y certeza: nuevos Consumo de agua (m³/h en curso) y Riesgo de plagas (avisos de 48 h); cada indicador muestra su certeza.
- **REQ-149**: alertas push (Cloud Functions) de humedad relativa en redes de sensores y de neveras/invernaderos (temperatura, humedad, presion, caudal, corriente), cada una con su casilla "avisar". Requiere desplegar las funciones.
- **REQ-147**: redes de sensores: aviso "Sin datos" con `lo` del gateway (notificacion e icono en la ficha); en redes, neveras e invernaderos el icono abre la ventana de notificaciones.
- Sensores: en Agregar y Editar sensor se configuran los limites de todo lo que mide cada sensor: humedad del suelo, temperatura, humedad relativa (tambien en los sensores de suelo), presion, caudal y corriente; en neveras e invernaderos la humedad del SHT2 se trata como humedad relativa. El caudal tenia el minimo y el maximo cruzados. La tarjeta de corriente y la columna H.Relativa del historial usan esos limites. (REQ-145)
- Invernadero: cada sensor puede tener varios cultivos (Ajustes del sensor: "Cultivos del invernadero", con su fase; el primero es el principal). Se ven en la tarjeta del sensor y en "Mis cultivos" del resumen. (REQ-144)
- Neveras e invernaderos: icono de notificacion en la tarjeta del sensor cuando el gateway no recibe sus datos (`lo`
  negativo) y aviso "Sin datos" en Notificaciones con desde cuando no se actualiza. (REQ-142)
- Invernaderos (`type = "Invernadero"`): mismo panel, sensores, logs, graficas y avisos que las neveras; tarjeta
  "Invernadero" en el asistente de alta. (REQ-143)
- Estacionario, Plan de riego \ Programacion: boton "Guardar" en el programa de riego para guardarlo sin iniciarlo (se inicia despues con ▶ en la lista). (REQ-140)
- Historial: columna "Clima" (icono del dia) junto a la fecha en Semana, Mes y Ciclo; los ultimos 7 dias se piden al pronostico porque el archivo historico los publica con retraso (antes la semana salia sin iconos en la grafica). Descripcion del clima en español. (REQ-130)
- Historial de los sensores: boton "Dia" (lecturas de hoy) junto a Semana, Mes y Ciclo; el eje muestra la hora. (REQ-124)
- Ajustes de la red de sensores: "Estacion meteorologica" con selector de region y de estacion
  (`settings.station = { region, id }`) desde el catalogo `assets/data/estaciones.json` (29 estaciones, 6 regiones);
  el servidor (WS v7) usa esa estacion local para completar HR y temperatura. (REQ-121)
- El catalogo de estaciones se lee de Firebase `/stations` (respaldo: `assets/data/estaciones.json`); regla de solo
  lectura con sesion para `stations`. (REQ-122)
- Ficha del sensor ("Cultivo"): "Unidades frio acumuladas" de la temporada (desde el 1 de noviembre) en lugar de
  las unidades de la ultima hora. (REQ-123)
- Resumen: "Sugerencias del dia" al final (lo accionable de tus equipos y un consejo que rota cada dia); sin equipos
  registrados, bienvenida con las sugerencias de inicio como protagonistas (agregar equipo, conocer equipos DTA,
  instalar la app). (REQ-115)
- Resumen ejecutivo como pagina de entrada: semaforo e indicadores (equipos bien, regando, suelo adecuado, minima
  de la noche), "Atiende primero", "Mis cultivos" y "Hoy"; la cabecera alterna Resumen / Equipos. (REQ-114)
- Ajustes del sistema (red de sensores y nevera): boton "Abrir configuracion WiFi" del Gateway Universal
  (`http://192.168.4.1`), con la indicacion de conectarse antes a la red `DTA-Gateway-...`. (REQ-097)
- Fecha y hora nativas en el programa de estacionario (selector del sistema en el movil); se guarda en el
  formato de siempre. (REQ-043 A3)
- Version de la app visible al pie del menu lateral y en consola; `package.json` en `1.1.0-dev`.
- Numero de compilacion visible bajo la version (cambia en cada entrega; una prueba obliga a subirlo); ambos al
  fondo del menu lateral, en dos lineas seguidas. (REQ-058)
- Recuperar contrasena. (REQ-035)
- Especificaciones REQ-034 (refactorizacion total) a REQ-041.

## [1.0.0]
- Version de partida de PWA3 antes de la refactorizacion (REQ-001 a REQ-033).
