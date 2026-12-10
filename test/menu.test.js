import { test } from "node:test";
import assert from "node:assert/strict";
import { ESTRUCTURA_MENU, menuParaPerfil, itemVisible, clavesDelMenu } from "../js/core/menu.js";
import { MODULOS_VALIDOS, validarModulos } from "../js/core/modulos.js";

// ---------------------------------------------------------------------------
// Matriz de permisos del menú ANTERIOR a la reorganización (grupo = módulo).
// El menú nuevo agrupa por tema, pero NADIE puede ganar ni perder acceso a una
// pantalla que ya existía. Esta tabla es la referencia: pantalla → módulos
// requeridos y roles. No se modifica al reorganizar el menú.
// ---------------------------------------------------------------------------
const R4 = ["ADMIN", "GERENTE", "COCINA", "AUDITOR"];
const ANTERIOR = {
  admin_resumen: { req: ["admin"], roles: R4 }, proveedores: { req: ["admin"], roles: R4 }, facturas: { req: ["admin"], roles: R4 },
  pagos: { req: ["admin"], roles: R4 }, agenda: { req: ["admin"], roles: R4 }, caja: { req: ["admin"], roles: R4 },
  costos_resumen: { req: ["costos"], roles: R4 }, insumos: { req: ["costos"], roles: R4 }, historial: { req: ["costos"], roles: R4 },
  carta_resumen: { req: ["carta"], roles: R4 }, recetas: { req: ["carta"], roles: R4 }, carta: { req: ["carta"], roles: R4 },
  rentabilidad: { req: ["carta"], roles: R4 },
  ventas_reales: { req: ["carta", "ventas"], roles: ["ADMIN", "GERENTE", "AUDITOR"] },
  ventas_mostrador: { req: ["ventas"], roles: ["ADMIN", "GERENTE", "CAJERO"] },
  ventas_historial: { req: ["ventas"], roles: ["ADMIN", "GERENTE", "AUDITOR"] },
  ventas_config: { req: ["ventas"], roles: ["ADMIN"] },
  reparto_tablero: { req: ["reparto"], roles: ["ADMIN"] }, reparto_gastos: { req: ["reparto"], roles: ["ADMIN"] },
  reparto_config: { req: ["reparto"], roles: ["ADMIN"] },
  rrhh_empleados: { req: ["rrhh"], roles: ["ADMIN", "GERENTE"] }, rrhh_vencimientos: { req: ["rrhh"], roles: ["ADMIN", "GERENTE"] },
  rrhh_config: { req: ["rrhh"], roles: ["ADMIN"] },
  cfg_empresa: { req: [], roles: R4 }, cfg_usuarios: { req: [], roles: R4 }, cfg_catalogos: { req: [], roles: R4 },
  cfg_auditoria: { req: [], roles: ["ADMIN"] },
};
const ROLES = ["ADMIN", "GERENTE", "COCINA", "AUDITOR", "CAJERO"];
const MODULOS_ANTERIORES = ["admin", "costos", "carta", "rrhh", "ventas", "reparto"];

function combinaciones(lista) {
  return Array.from({ length: 2 ** lista.length }, (_, mask) => lista.filter((_m, i) => mask & (1 << i)));
}
const visiblesAnterior = (rol, mods) =>
  Object.entries(ANTERIOR).filter(([, d]) => d.roles.includes(rol) && d.req.every((m) => mods.includes(m))).map(([c]) => c).sort();
const visiblesNuevo = (rol, mods) => menuParaPerfil(rol, mods).flatMap((g) => g.items.map((i) => i.clave)).sort();

test("reorganización: sin ventas_resumen, cada rol ve EXACTAMENTE las mismas pantallas que antes (todas las combinaciones de módulos)", () => {
  let casos = 0;
  for (const mods of combinaciones(MODULOS_ANTERIORES)) {
    for (const rol of ROLES) {
      assert.deepEqual(visiblesNuevo(rol, mods), visiblesAnterior(rol, mods), `rol ${rol} con módulos [${mods}]`);
      casos++;
    }
  }
  assert.equal(casos, 64 * 5);
});

test("las claves de pantalla son únicas y las anteriores siguen existiendo (el último lugar guardado y los atajos no se rompen)", () => {
  const claves = clavesDelMenu();
  assert.equal(new Set(claves).size, claves.length, "clave repetida");
  for (const c of Object.keys(ANTERIOR)) assert.ok(claves.includes(c), `falta la clave ${c}`);
});

test("el menú se organiza por tema: seis grupos y ninguno repite título", () => {
  assert.deepEqual(ESTRUCTURA_MENU.map((g) => g.id), ["compras", "costos_carta", "ventas", "finanzas", "equipo", "ajustes"]);
  assert.equal(new Set(ESTRUCTURA_MENU.map((g) => g.titulo)).size, ESTRUCTURA_MENU.length);
});

test("un grupo sin pantallas habilitadas no aparece", () => {
  const ids = (rol, mods) => menuParaPerfil(rol, mods).map((g) => g.id);
  assert.deepEqual(ids("ADMIN", ["admin"]), ["compras", "finanzas", "ajustes"]);
  assert.deepEqual(ids("CAJERO", ["admin", "carta", "ventas"]), ["ventas"]);
  assert.deepEqual(ids("COCINA", ["admin", "costos", "carta"]), ["compras", "costos_carta", "finanzas", "ajustes"]);
});

test("Gastos fijos y Tablero siguen requiriendo Reparto; Flujo de caja pasa a Finanzas y solo pide Administrativo", () => {
  const fin = (mods) => menuParaPerfil("ADMIN", mods).find((g) => g.id === "finanzas").items.map((i) => i.clave);
  assert.deepEqual(fin(["admin"]), ["caja"]);
  assert.deepEqual(fin(["admin", "reparto"]), ["caja", "reparto_tablero", "reparto_gastos"]);
});

test("las tres configuraciones de módulo viven en Ajustes y solo las ve el ADMIN", () => {
  const ajustes = (rol, mods) => menuParaPerfil(rol, mods).find((g) => g.id === "ajustes").items.map((i) => i.clave);
  assert.deepEqual(ajustes("ADMIN", ["admin", "carta", "ventas", "reparto", "rrhh"]),
    ["cfg_empresa", "cfg_usuarios", "cfg_catalogos", "ventas_config", "reparto_config", "rrhh_config", "cfg_auditoria"]);
  assert.deepEqual(ajustes("GERENTE", ["admin", "carta", "ventas", "reparto", "rrhh"]), ["cfg_empresa", "cfg_usuarios", "cfg_catalogos"]);
});

// ---------------------------------------------------------------------------
// Módulo nuevo: ventas_resumen ("Ventas del día", carga manual sin mostrador)
// ---------------------------------------------------------------------------
test("ventas_resumen: es un módulo válido que requiere carta y admin", () => {
  assert.ok(MODULOS_VALIDOS.includes("ventas_resumen"));
  assert.equal(validarModulos(["admin", "carta", "ventas_resumen"]).ok, true);
  assert.equal(validarModulos(["admin", "ventas_resumen"]).ok, false);
  assert.equal(validarModulos(["carta", "ventas_resumen"]).ok, false);
});

test("ventas_resumen: habilita 'Ventas del día' y 'Ventas reales' sin Mostrador", () => {
  const mods = ["admin", "costos", "carta", "ventas_resumen"];
  const claves = (rol) => menuParaPerfil(rol, mods).find((g) => g.id === "ventas").items.map((i) => i.clave);
  assert.deepEqual(claves("ADMIN"), ["ventas_dia", "ventas_reales"]);
  assert.deepEqual(claves("GERENTE"), ["ventas_dia", "ventas_reales"]);
  assert.deepEqual(claves("AUDITOR"), ["ventas_reales"]);          // solo lectura
  assert.equal(menuParaPerfil("CAJERO", mods).length, 0);          // el cajero no carga ventas del día
  assert.equal(menuParaPerfil("COCINA", mods).some((g) => g.id === "ventas"), false);
});

test("ventas_resumen: sin el módulo no aparece 'Ventas del día'; con ventas (mostrador) tampoco aparece solo", () => {
  assert.equal(visiblesNuevo("ADMIN", ["admin", "carta", "ventas"]).includes("ventas_dia"), false);
  assert.equal(visiblesNuevo("ADMIN", ["admin", "carta", "ventas_resumen"]).includes("ventas_mostrador"), false);
  assert.equal(visiblesNuevo("ADMIN", ["admin", "carta", "ventas", "ventas_resumen"]).includes("ventas_dia"), true);
});

test("itemVisible: sin roles ni módulos declarados, la pantalla es para todos", () => {
  assert.equal(itemVisible({ clave: "x" }, "CAJERO", []), true);
  assert.equal(itemVisible({ clave: "x", alguno: ["ventas", "ventas_resumen"] }, "ADMIN", ["admin"]), false);
});
