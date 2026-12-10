// ============================================================
// core/menu.js — Estructura del menú lateral (lógica pura)
// ------------------------------------------------------------
// Declara QUÉ pantallas existen, en qué grupo se muestran y quién las ve:
//   req    módulos que la empresa debe tener activos (todos)
//   alguno módulos de los que debe tener al menos uno
//   roles  roles que pueden entrar (ausente = todos)
// El menú se organiza por TEMA de trabajo (Compras, Costos y carta, Ventas,
// Finanzas, Equipo, Ajustes), NO por módulo contratado: un grupo aparece si
// al menos una de sus pantallas está habilitada para la empresa y el rol.
// Los módulos (empresas.modulos) y las claves de pantalla no cambian: lo
// único que se reorganizó es dónde se muestran. `ui/app.js` asocia cada
// clave con su pantalla; este archivo no conoce el DOM ni las pantallas.
// ============================================================

import { normalizarModulos } from "./modulos.js";

const TODOS_MENOS_CAJA = ["ADMIN", "GERENTE", "COCINA", "AUDITOR"];

/** @type {Array<{id:string, titulo:string, icono:string, items:Array<{clave:string, titulo:string, req?:string[], alguno?:string[], roles?:string[]}>}>} */
export const ESTRUCTURA_MENU = [
  {
    id: "compras", titulo: "Compras", icono: "admin",
    items: [
      { clave: "admin_resumen", titulo: "Resumen", req: ["admin"], roles: TODOS_MENOS_CAJA },
      { clave: "proveedores", titulo: "Proveedores", req: ["admin"], roles: TODOS_MENOS_CAJA },
      { clave: "facturas", titulo: "Facturas", req: ["admin"], roles: TODOS_MENOS_CAJA },
      { clave: "pagos", titulo: "Pagos", req: ["admin"], roles: TODOS_MENOS_CAJA },
      { clave: "agenda", titulo: "Agenda de pagos", req: ["admin"], roles: TODOS_MENOS_CAJA },
    ],
  },
  {
    id: "costos_carta", titulo: "Costos y carta", icono: "costos",
    items: [
      { clave: "costos_resumen", titulo: "Resumen de costos", req: ["costos"], roles: TODOS_MENOS_CAJA },
      { clave: "insumos", titulo: "Insumos", req: ["costos"], roles: TODOS_MENOS_CAJA },
      { clave: "historial", titulo: "Historial de precios", req: ["costos"], roles: TODOS_MENOS_CAJA },
      { clave: "carta_resumen", titulo: "Resumen de carta", req: ["carta"], roles: TODOS_MENOS_CAJA },
      { clave: "recetas", titulo: "Platos y preparaciones", req: ["carta"], roles: TODOS_MENOS_CAJA },
      { clave: "carta", titulo: "Carta", req: ["carta"], roles: TODOS_MENOS_CAJA },
      { clave: "rentabilidad", titulo: "Rentabilidad de carta", req: ["carta"], roles: TODOS_MENOS_CAJA },
    ],
  },
  {
    id: "ventas", titulo: "Ventas", icono: "ventas",
    items: [
      { clave: "ventas_mostrador", titulo: "Mostrador", req: ["ventas"], roles: ["ADMIN", "GERENTE", "CAJERO"] },
      { clave: "ventas_dia", titulo: "Ventas del día", req: ["ventas_resumen"], roles: ["ADMIN", "GERENTE"] },
      { clave: "ventas_historial", titulo: "Historial de turnos", req: ["ventas"], roles: ["ADMIN", "GERENTE", "AUDITOR"] },
      { clave: "ventas_reales", titulo: "Ventas reales", req: ["carta"], alguno: ["ventas", "ventas_resumen"], roles: ["ADMIN", "GERENTE", "AUDITOR"] },
    ],
  },
  {
    id: "finanzas", titulo: "Finanzas", icono: "reparto",
    items: [
      { clave: "caja", titulo: "Flujo de caja", req: ["admin"], roles: TODOS_MENOS_CAJA },
      { clave: "reparto_tablero", titulo: "Tablero de reparto", req: ["reparto"], roles: ["ADMIN"] },
      { clave: "reparto_gastos", titulo: "Gastos fijos", req: ["reparto"], roles: ["ADMIN"] },
    ],
  },
  {
    id: "equipo", titulo: "Equipo", icono: "rrhh",
    items: [
      { clave: "rrhh_empleados", titulo: "Empleados", req: ["rrhh"], roles: ["ADMIN", "GERENTE"] },
      { clave: "rrhh_vencimientos", titulo: "Vencimientos", req: ["rrhh"], roles: ["ADMIN", "GERENTE"] },
    ],
  },
  {
    id: "ajustes", titulo: "Ajustes", icono: "config",
    items: [
      { clave: "cfg_empresa", titulo: "Empresa", roles: TODOS_MENOS_CAJA },
      { clave: "cfg_usuarios", titulo: "Usuarios y roles", roles: TODOS_MENOS_CAJA },
      { clave: "cfg_catalogos", titulo: "Catálogos", roles: TODOS_MENOS_CAJA },
      { clave: "ventas_config", titulo: "Ventas: cobro y comanda", req: ["ventas"], roles: ["ADMIN"] },
      { clave: "reparto_config", titulo: "Reparto: parámetros", req: ["reparto"], roles: ["ADMIN"] },
      { clave: "rrhh_config", titulo: "RRHH: vacaciones", req: ["rrhh"], roles: ["ADMIN"] },
      { clave: "cfg_auditoria", titulo: "Auditoría", roles: ["ADMIN"] },
    ],
  },
];

/** ¿Esta pantalla está habilitada para la empresa (módulos) y el rol? */
export function itemVisible(item, rol, modulos) {
  const activos = normalizarModulos(modulos);
  if (item.roles && !item.roles.includes(rol)) return false;
  if (item.req && !item.req.every((m) => activos.includes(m))) return false;
  if (item.alguno && !item.alguno.some((m) => activos.includes(m))) return false;
  return true;
}

/**
 * Menú que ve un usuario: los grupos con al menos una pantalla habilitada,
 * cada uno con sus pantallas ya filtradas (en el orden declarado).
 * @param {string} rol
 * @param {string[]|null|undefined} modulos módulos activos de la empresa
 * @param {typeof ESTRUCTURA_MENU} [estructura]
 */
export function menuParaPerfil(rol, modulos, estructura = ESTRUCTURA_MENU) {
  return estructura
    .map((g) => ({ ...g, items: g.items.filter((it) => itemVisible(it, rol, modulos)) }))
    .filter((g) => g.items.length);
}

/** Todas las claves de pantalla declaradas (sin repetidos). */
export function clavesDelMenu(estructura = ESTRUCTURA_MENU) {
  return estructura.flatMap((g) => g.items.map((it) => it.clave));
}
