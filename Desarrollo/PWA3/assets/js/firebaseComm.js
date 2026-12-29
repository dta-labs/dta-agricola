// REQ-035: authDomain = el dominio que sirve la app cuando es Firebase Hosting.
// Con "firebaseapp.com" sirviendo la app desde "web.app", los navegadores que bloquean el
// almacenamiento de terceros devuelven de Google SIN sesion y sin error.
(function ajustarDominioDeAutenticacion() {
    try {
        var reglasLogin = (typeof DTALogic !== "undefined" && DTALogic.login) ? DTALogic.login : null;
        if (!reglasLogin || typeof location === "undefined") return;
        var dominio = reglasLogin.authDomainPara(location.host, config.authDomain);
        if (dominio !== config.authDomain) {
            console.log("[auth] authDomain:", config.authDomain, "->", dominio);
            config.authDomain = dominio;
        }
    } catch (error) {
        console.error("[auth] no se pudo ajustar authDomain:", error);
    }
})();

firebase.initializeApp(config);

// REQ-010: repositorio de datos (esquema) sobre el adaptador de Firebase.
// El controlador solo usa `repoDTA`; nadie mas construye rutas a mano.
var repoDTA = null;
try {
    repoDTA = DTALogic.repositorio.crear(DTALogic.adaptadorFirebase.crear(firebase.database()));
} catch (error) {
    console.error("No se pudo crear el repositorio de datos:", error);
}

// REQ-013: servicio de dominio de equipos (estado y suscripciones) sobre el repositorio.
var equiposDTA = null;
try {
    equiposDTA = DTALogic.equiposServicio.crear(repoDTA);
} catch (error) {
    console.error("No se pudo crear el servicio de equipos:", error);
}

// REQ-012: servicio de autenticacion sobre su adaptador.
var authDTA = null;
try {
    authDTA = DTALogic.autenticacion.crear(DTALogic.adaptadorFirebaseAuth.crear(firebase.auth()));
} catch (error) {
    console.error("No se pudo crear el servicio de autenticacion:", error);
}

// REQ-017: si la lectura de /users falla (reglas, red), la promesa DEBE rechazar.
// Antes no habia handler de error y la app se quedaba colgada en el login.
console.log("[firebase] apps:", firebase.apps.length, "| repoDTA:", !!repoDTA, "| authDTA:", !!authDTA);

function loadUserLocations(email) {
    return new Promise((resolve, reject) => {
        repoDTA.escucharUsuarioPorClave(email, users => resolve(addNewFields(users)), reject);
    });
}

/**
 * REQ-180: claves de TODOS los equipos (administrador y desarrollador, que no estan vinculados a ninguno).
 * 1) /systems.json?shallow=true (solo las claves; las reglas solo lo permiten a quien tiene profile.role de
 *    administrador o desarrollador). 2) Si falla: la union de users/{*}/systems.
 */
function listarTodosLosSistemas() {
    const porRest = () => {
        const usuario = firebase.auth().currentUser;
        if (!usuario || typeof fetch !== "function") return Promise.reject(new Error("sin sesion o sin fetch"));
        // sin respuesta en 8 s se usa la otra via (una red colgada no debe dejar la app sin equipos)
        const control = typeof AbortController === "function" ? new AbortController() : null;
        const espera = setTimeout(() => { if (control) control.abort(); }, 8000);
        return usuario.getIdToken()
            .then(token => fetch(config.databaseURL + "/systems.json?shallow=true&auth=" + encodeURIComponent(token),
                control ? { signal: control.signal } : undefined))
            .then(respuesta => {
                if (!respuesta.ok) throw new Error("HTTP " + respuesta.status);
                return respuesta.json();
            })
            .then(valor => Object.keys(valor || {}))
            .finally(() => clearTimeout(espera));
    };
    const porUsuarios = () => firebase.database().ref("users").once("value").then(snapshot => {
        const claves = new Set();
        snapshot.forEach(usuario => {
            const sistemas = usuario.child("systems").val();
            Object.keys(sistemas || {}).forEach(clave => claves.add(clave));
        });
        return Array.from(claves);
    });
    return porRest().catch(error => {
        console.warn("[roles] lista de equipos por /systems no disponible (" + ((error && error.message) || error) + "); se usa users/*/systems");
        return porUsuarios();
    });
}

function loadUserData(email) {
    return new Promise((resolve, reject) => {
        repoDTA.escucharUsuarioPorClave(email, users => resolve(addNewFields(users)), reject);
    });
}

function addNewFields(table) {
    let result = {};
    table.forEach(item => {
        let newItem = item.val();
        newItem.key = item.key;
        result[item.key] = newItem;
    });
    return result;
}

function updateNewAccessInFB(id, accessType, data) {
    return repoDTA.registrarAcceso(id, accessType, data === undefined ? "No data send" : data);
}

function setMachineState(system) {
    return repoDTA.escribirEstadoSistema(system.key, system.status);
}

function setMachineSettings(system) {
    var key = system.key;
    deleteFakeFiels(system);
    return repoDTA.guardarSettingsSistema(key, system);
}

function deleteFakeFiels(system){
    delete system.log;
    if (system.$$hashKey) delete system.$$hashKey;
    if (system.plans) {
        for (let plan in system.plans) {
            delete system.plans[plan].$$hashKey;
        }
    }
    if (system.sensors) {
        for (let id in system.sensors.sensorNumber) {
            let sensorId = "S" + id;
            delete system.sensors[sensorId].$$hashKey;
        }
    }
    if (system.irrigationPlan && system.irrigationPlan.schedule) {
        for (let sch in system.irrigationPlan.schedule) {
            delete system.irrigationPlan.schedule[sch].$$hashKey;
        }
    }
    // if (system.plots) {
    //     for (plot in system.plots) {
    //         if (system.plots[plot].schedule) {
    //             for (sch in system.plots[plot].schedule) {
    //                 delete system.plots[plot].schedule[sch].$$hashKey;
    //             }
    //         }
    //     }
    // }
    removeHashKeys(system);
    return system;
}

function removeHashKeys(obj) {
    if (typeof obj !== 'object' || obj === null) {
        return obj;
    }
   if (obj.hasOwnProperty('$$hashKey')) {
        delete obj['$$hashKey'];
    }
    for (let key in obj) {
        if (obj.hasOwnProperty(key)) {
            obj[key] = removeHashKeys(obj[key]);
        }
    }
    return obj;
}

function updateUserInfo(authUserKey, profile) {
    return repoDTA.guardarPerfilUsuario(authUserKey, profile);
}

function updateNewDevice(newDevice) {
    deleteFakeFiels(newDevice);
    return repoDTA.crearSistema(newDevice.key, newDevice);
}

function updateDeviceUsers(authUserKey, newDeviceKey, name, role) {
    return repoDTA.vincularUsuarioASistema(authUserKey, newDeviceKey, role, name);
}

function deleteUser(deviceKey, userKey) {
    return repoDTA.desvincularUsuarioDeSistema(deviceKey, userKey);
}

function getMeassurementValues(locationKey, registers) {
    return repoDTA.leerMediciones(locationKey, registers);
}

function setUserToken(email, token) {
    if (typeof saveFcmToken === "function") {
        return saveFcmToken(email, token);
    }

    console.warn("No se guardo token legacy; Firebase Messaging no esta disponible.");
    return Promise.resolve();
}


