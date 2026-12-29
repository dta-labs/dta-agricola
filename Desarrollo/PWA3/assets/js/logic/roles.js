/**
 * REQ-180 - Roles de usuario por equipo (puro: sin DOM ni Firebase).
 *
 * El rol se guarda en users/{email}/systems/{equipo} y en systems/{equipo}/users/{email}.role.
 *   - propietario:   todo (usuarios, ajustes, eliminar = ocultar el equipo).
 *   - administrador: "root". Como propietario en TODOS los equipos; no aparece en la ventana Usuarios (nadie lo ve ni lo
 *                    puede quitar) y ve los equipos eliminados (con un punto rojo).
 *   - desarrollador: como trabajador en TODOS los equipos; no aparece en la ventana Usuarios.
 *   - trabajador:    opera el equipo (encender, planes, sensores) sin gestionar usuarios, ajustes ni eliminar.
 *   - observador / tecnico: solo consulta; no puede actuar sobre el equipo. El tecnico solo llega por invitacion.
 * Administradores y desarrolladores se marcan SOLO en su perfil: users/{email}/profile/role = "administrador" | "desarrollador".
 * Tienen acceso a todos los equipos sin estar vinculados a ellos (ni en users/{email}/systems ni en systems/{id}/users).
 * Su rol global manda en todos los equipos: el administrador siempre tiene control total; el desarrollador, los permisos
 * de un trabajador.
 * Un rol vacio (equipo recien creado, aun sin cargar los roles) se trata como propietario para no bloquear el alta.
 * UMD (navegador: DTALogic.roles / Node: module.exports).
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.roles = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var EQUIVALENTE = {
        "": "propietario",
        propietario: "propietario",
        administrador: "propietario",
        desarrollador: "trabajador",
        trabajador: "trabajador",
        observador: "observador",
        tecnico: "observador"
    };
    var NOMBRES = {
        propietario: "Propietario", administrador: "Administrador", desarrollador: "Desarrollador",
        trabajador: "Trabajador", observador: "Observador", tecnico: "Técnico"
    };
    /** Roles que se pueden elegir al invitar (administrador y desarrollador no: se asignan solos). */
    var INVITABLES = ["propietario", "trabajador", "observador", "tecnico"];

    function normalizar(rol) {
        var r = String(rol === undefined || rol === null ? "" : rol).trim().toLowerCase();
        if (r === "técnico") r = "tecnico";
        return r;
    }
    /** Rol con el que se comporta (desconocido = observador, por seguridad). */
    function equivalente(rol) {
        var r = normalizar(rol);
        return Object.prototype.hasOwnProperty.call(EQUIVALENTE, r) ? EQUIVALENTE[r] : "observador";
    }
    /** Usuarios, ajustes, umbrales, eliminar sensores y eliminar (ocultar) el equipo. */
    function puedeGestionar(rol) { return equivalente(rol) === "propietario"; }
    /** Actuar sobre el equipo: encender/apagar, planes, agregar sensores... */
    function puedeOperar(rol) { var e = equivalente(rol); return e === "propietario" || e === "trabajador"; }
    function puedeEliminarEquipo(rol) { return puedeGestionar(rol); }
    /** Solo el administrador ve los equipos eliminados (ocultos). */
    function veEliminados(rol) { return normalizar(rol) === "administrador"; }
    /** Administrador y desarrollador no aparecen en la ventana Usuarios del equipo. */
    function esRolOculto(rol) { var r = normalizar(rol); return r === "administrador" || r === "desarrollador"; }
    function nombre(rol) { return NOMBRES[normalizar(rol)] || String(rol || ""); }

    /** Usuarios visibles de systems/{equipo}/users (sin administradores ni desarrolladores). */
    function usuariosVisibles(usuarios) {
        var visibles = {};
        Object.keys(usuarios || {}).forEach(function (clave) {
            var u = usuarios[clave];
            if (u && !esRolOculto(u.role)) visibles[clave] = u;
        });
        return visibles;
    }

    /** Rol global del perfil (users/{email}/profile/role): "administrador", "desarrollador" o "". */
    function rolGlobal(perfil) {
        var r = normalizar(perfil && perfil.role);
        return r === "administrador" || r === "desarrollador" ? r : "";
    }

    /** Rol con el que actua en un equipo: el global (administrador / desarrollador) manda; si no tiene, el del equipo. */
    function rolEfectivo(rolEnEquipo, global) {
        var g = normalizar(global);
        return g === "administrador" || g === "desarrollador" ? g : normalizar(rolEnEquipo);
    }

    function claveDeEmail(email) { return String(email || "").trim().replace(/\./g, "-"); }   // como repositorio.js

    /** Administrador y desarrollador ven todos los equipos y no se vinculan a ellos. */
    function accedeATodos(perfil) { return !!rolGlobal(perfil); }

    return {
        INVITABLES: INVITABLES,
        normalizar: normalizar,
        equivalente: equivalente,
        puedeGestionar: puedeGestionar,
        puedeOperar: puedeOperar,
        puedeEliminarEquipo: puedeEliminarEquipo,
        veEliminados: veEliminados,
        esRolOculto: esRolOculto,
        nombre: nombre,
        usuariosVisibles: usuariosVisibles,
        claveDeEmail: claveDeEmail,
        rolGlobal: rolGlobal,
        rolEfectivo: rolEfectivo,
        accedeATodos: accedeATodos
    };
}));
