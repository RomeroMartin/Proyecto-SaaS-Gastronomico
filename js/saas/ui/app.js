// ============================================================
// saas/ui/app.js — Shell de la app SaaS (auth + menú lateral)
// ------------------------------------------------------------
// Sidebar con módulos desplegables (estilo Supabase/Firebase).
// Cada pantalla es un módulo con montar(container, perfil).
// Para agregar una pantalla: declarala en core/menu.js (grupo, módulos y roles) y asociá su clave con su montar en PANTALLAS.
// ============================================================

import { login, logout, sesionActual, miPerfil } from "../auth.js";
import { mostrar, setMsg, escapar } from "./helpers.js";
import { setZonaHoraria } from "../../core/utilsFecha.js";
import { ESTRUCTURA_MENU, menuParaPerfil, itemVisible } from "../../core/menu.js";
import * as catalogos from "../data/catalogosRepo.js";
import * as resumenes from "./resumenes.js";
import * as proveedores from "./proveedores.js";
import * as facturas from "./facturas.js";
import * as pagos from "./pagos.js";
import * as agenda from "./agenda.js";
import * as caja from "./caja.js";
import * as insumos from "./insumos.js";
import * as historial from "./historial.js";
import * as recetas from "./recetas.js";
import * as carta from "./carta.js";
import * as rentabilidad from "./rentabilidad.js";
import * as config from "./config.js";
import * as ventasMostrador from "./ventasMostrador.js";
import * as ventasHistorial from "./ventasHistorial.js";
import * as ventasConfig from "./ventasConfig.js";
import * as ventasReales from "./ventasReales.js";
import * as ventasDia from "./ventasDia.js";
import * as repartoTablero from "./repartoTablero.js";
import * as repartoGastos from "./repartoGastos.js";
import * as repartoConfig from "./repartoConfig.js";
import * as rrhhEmpleados from "./rrhhEmpleados.js";
import * as rrhhVencimientos from "./rrhhVencimientos.js";
import * as rrhhConfig from "./rrhhConfig.js";

const $ = (sel) => document.querySelector(sel);

let perfil = null;

// Íconos de línea (SVG, stroke = currentColor). Delicados, un solo tono.
const svg = (paths) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" ` +
  `stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
const ICONOS = {
  admin: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>'),
  costos: svg('<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>'),
  carta: svg('<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>'),
  rrhh: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  config: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
  ventas: svg('<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>'),
  reparto: svg('<line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
  chevron: svg('<polyline points="9 18 15 12 9 6"/>'),
};

// Qué pantalla monta cada clave del menú. La estructura (grupos, orden, módulos y roles que la
// habilitan) vive en core/menu.js, que es lógica pura y está testeada; acá solo se conecta con la UI.
const PANTALLAS = {
  admin_resumen: resumenes.admin, proveedores: proveedores.montar, facturas: facturas.montar,
  pagos: pagos.montar, agenda: agenda.montar, caja: caja.montar,
  costos_resumen: resumenes.costos, insumos: insumos.montar, historial: historial.montar,
  carta_resumen: resumenes.carta, recetas: recetas.montar, carta: carta.montar, rentabilidad: rentabilidad.montar,
  ventas_mostrador: ventasMostrador.montar, ventas_dia: ventasDia.montar, ventas_historial: ventasHistorial.montar,
  ventas_reales: ventasReales.montar, ventas_config: ventasConfig.montar,
  reparto_tablero: repartoTablero.montar, reparto_gastos: repartoGastos.montar, reparto_config: repartoConfig.montar,
  rrhh_empleados: rrhhEmpleados.montar, rrhh_vencimientos: rrhhVencimientos.montar, rrhh_config: rrhhConfig.montar,
  cfg_empresa: config.empresa, cfg_usuarios: config.usuarios, cfg_catalogos: config.catalogosCfg, cfg_auditoria: config.auditoria,
};

// Menú completo (todas las pantallas), con su ícono y su pantalla. El filtro por módulos y rol se hace en menuVisible().
const MENU = ESTRUCTURA_MENU.map((g) => ({
  ...g, icono: ICONOS[g.icono],
  items: g.items.map((it) => ({ ...it, montar: PANTALLAS[it.clave] })),
}));

// Grupos visibles para la empresa y el rol actual, con sus ítems ya filtrados.
function menuVisible() {
  const iconos = Object.fromEntries(MENU.map((g) => [g.id, g.icono]));
  const montar = Object.fromEntries(MENU.flatMap((g) => g.items.map((it) => [it.clave, it.montar])));
  return menuParaPerfil(perfil && perfil.rol, perfil && perfil.empresa && perfil.empresa.modulos)
    .map((g) => ({ ...g, icono: iconos[g.id], items: g.items.map((it) => ({ ...it, montar: montar[it.clave] })) }));
}

const ITEMS = Object.fromEntries(MENU.flatMap((g) => g.items.map((it) => [it.clave, it])));
// Primera pantalla disponible para este usuario (módulos activos + rol). "config" siempre existe.
function claveInicial() {
  const g = menuVisible()[0];
  return g ? g.items[0].clave : "cfg_empresa";
}
const LS_ULTIMA = "saas_ultima_pantalla";

// ---------- login ----------
async function manejarLogin(e) {
  e.preventDefault();
  const msg = $("#login-msg");
  setMsg(msg, "Ingresando…");
  try {
    await login($("#login-email").value, $("#login-pass").value);
    setMsg(msg, "");
    await entrarApp();
  } catch (err) {
    setMsg(msg, "No se pudo iniciar sesión: " + (err.message || err), "error");
  }
}

async function manejarLogout() {
  await logout();
  perfil = null;
  document.body.classList.remove("modo-caja");
  mostrar($("#app"), false);
  mostrar($("#login"), true);
}

// ---------- app ----------
async function entrarApp() {
  perfil = await miPerfil();
  if (!perfil) {
    setMsg($("#login-msg"),
      "Tu usuario no tiene empresa asignada. Pedile al administrador que te vincule (si sos el primer usuario, corré supabase/bootstrap.sql).", "error");
    return;
  }
  if (perfil.activo === false) {
    // Usuario desactivado: la base ya no le muestra datos; además se cierra la sesión.
    await logout();
    perfil = null;
    mostrar($("#app"), false);
    mostrar($("#login"), true);
    setMsg($("#login-msg"), "Tu usuario está desactivado. Contactá al administrador.", "error");
    return;
  }
  // La fecha de negocio ("hoy") se calcula en la zona horaria de la empresa.
  setZonaHoraria(perfil.empresa && perfil.empresa.zona_horaria);
  mostrar($("#login"), false);
  mostrar($("#app"), true);

  $("#marca-empresa").textContent = perfil.empresa ? perfil.empresa.nombre : "(sin empresa)";
  $("#marca-empresa-top").textContent = perfil.empresa ? perfil.empresa.nombre : "";
  $("#user-nombre").textContent = perfil.nombre;
  $("#user-rol").textContent = perfil.rol;
  $("#avatar").textContent = (perfil.nombre || "?").trim().charAt(0).toUpperCase() || "·";

  await catalogos.cargar(); // opciones de los combos (best-effort)
  construirMenu();

  let inicial = claveInicial();
  try { const g = localStorage.getItem(LS_ULTIMA); if (g && ITEMS[g] && puedeVerClave(g)) inicial = g; } catch (_e) {}
  await irA(inicial);
}

function grupoDe(clave) {
  return MENU.find((g) => g.items.some((it) => it.clave === clave));
}

// ¿El usuario actual puede navegar a esta clave? (módulos de la empresa + rol)
function puedeVerClave(clave) {
  const it = ITEMS[clave];
  return !!(it && perfil && itemVisible(it, perfil.rol, perfil.empresa && perfil.empresa.modulos));
}

function construirMenu() {
  const nav = $("#menu");
  nav.innerHTML = "";
  for (const grupo of menuVisible()) {
    const sec = document.createElement("div");
    sec.className = "menu-grupo";
    sec.dataset.grupo = grupo.id;

    const header = document.createElement("button");
    header.className = "menu-grupo-head";
    header.innerHTML =
      `<span class="menu-ico">${grupo.icono}</span>
       <span class="menu-titulo">${grupo.titulo}</span>
       <span class="menu-chevron">${ICONOS.chevron}</span>`;
    // Clic en el módulo: si está abierto lo cierra; si está cerrado lo abre
    // y muestra su Resumen (primer submódulo).
    header.addEventListener("click", () => {
      if (sec.classList.contains("abierto")) sec.classList.remove("abierto");
      else irA(grupo.items[0].clave);
    });
    sec.appendChild(header);

    const ul = document.createElement("div");
    ul.className = "menu-items";
    for (const it of grupo.items) {
      const b = document.createElement("button");
      b.className = "menu-item";
      b.dataset.clave = it.clave;
      b.textContent = it.titulo;
      b.addEventListener("click", () => irA(it.clave));
      ul.appendChild(b);
    }
    sec.appendChild(ul);
    nav.appendChild(sec);
  }
}

async function irA(clave) {
  const item = ITEMS[clave];
  if (!item) return;
  // El rol no llega a esta pantalla: caé en la inicial (la RLS igual protege).
  if (!puedeVerClave(clave)) {
    const ini = claveInicial();
    if (ini !== clave) await irA(ini);
    return;
  }
  try { localStorage.setItem(LS_ULTIMA, clave); } catch (_e) {}

  // Abrir el grupo del item activo y marcar el item.
  const grupo = grupoDe(clave);
  document.querySelectorAll(".menu-grupo").forEach((s) =>
    s.classList.toggle("abierto", grupo && s.dataset.grupo === grupo.id));
  document.querySelectorAll(".menu-item").forEach((b) =>
    b.classList.toggle("activo", b.dataset.clave === clave));

  cerrarSidebarMobile();

  const cont = $("#screen");
  cont.innerHTML = "<p class='muted'>Cargando…</p>";
  document.body.classList.remove("modo-caja"); // el Mostrador lo vuelve a activar (pantalla completa, táctil)
  try {
    await item.montar(cont, perfil);
  } catch (err) {
    cont.innerHTML = `<p class="error">Error: ${escapar(err.message || String(err))}</p>`;
  }
}

// ---------- sidebar mobile ----------
function abrirSidebarMobile() { $("#app").classList.add("sidebar-abierta"); }
function cerrarSidebarMobile() { $("#app").classList.remove("sidebar-abierta"); }

// ---------- arranque ----------
async function init() {
  $("#form-login").addEventListener("submit", manejarLogin);
  document.querySelectorAll(".btn-logout").forEach((b) => b.addEventListener("click", manejarLogout));
  $("#btn-menu").addEventListener("click", abrirSidebarMobile);
  $("#overlay").addEventListener("click", cerrarSidebarMobile);

  // Tooltips de ayuda "i": click/tap abre y cierra (hover ya funciona por CSS).
  document.addEventListener("click", (e) => {
    const hint = e.target.closest(".hint");
    document.querySelectorAll(".hint.abierto").forEach((h) => { if (h !== hint) h.classList.remove("abierto"); });
    if (hint) { e.preventDefault(); hint.classList.toggle("abierto"); }
  });

  const sesion = await sesionActual();
  if (sesion) await entrarApp();
  else mostrar($("#login"), true);
}

init();
