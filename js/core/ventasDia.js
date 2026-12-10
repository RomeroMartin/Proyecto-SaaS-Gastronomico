// ============================================================
// core/ventasDia.js — Carga manual de ventas del día (Fase 6) — lógica pura
// ------------------------------------------------------------
// Sin DOM ni Supabase. Dinero SIEMPRE en centavos (enteros).
// Arma y valida lo que la pantalla "Ventas del día" le manda a la RPC
// guardar_ventas_dia, y calcula lo que se muestra en vivo mientras se carga:
// total cobrado, valor de lista de los platos cargados y la diferencia entre
// ambos (descuentos y promos si es positiva).
// La base vuelve a validar todo y calcula precio y costo: esto es comodidad.
// ============================================================

import { pesosACentavos } from "./dinero.js";

/** Medios de cobro que acepta la base, en el orden en que se muestran. */
export const MEDIOS = [
  { id: "efectivo", nombre: "Efectivo" },
  { id: "transferencia", nombre: "Transferencia" },
  { id: "tarjeta", nombre: "Tarjeta" },
  { id: "qr", nombre: "QR / billetera" },
  { id: "otro", nombre: "Otro / no separo por medio" },
];

/** Sugerencias de canal (texto libre: cada negocio usa los suyos). */
export const CANALES_SUGERIDOS = ["Local", "PedidosYa", "Delivery propio"];

const MAX_CANTIDAD = 999999;

/**
 * Cantidad de unidades escrita a mano: "" → 0 (no se vendió), "12" → 12.
 * Devuelve NaN si no es un entero válido (decimales, negativos, texto).
 */
export function parseCantidad(v) {
  const s = String(v ?? "").trim();
  if (s === "") return 0;
  if (!/^\d{1,6}$/.test(s)) return NaN;
  const n = Number(s);
  return n <= MAX_CANTIDAD ? n : NaN;
}

/** Platos de la carta agrupados por categoría (los adicionales van aparte, al final). */
export function agruparCarta(carta) {
  const grupos = new Map();
  const adicionales = [];
  for (const p of carta || []) {
    if (p.es_adicional) { adicionales.push(p); continue; }
    const cat = (p.categoria_venta || "").trim() || "Sin categoría";
    if (!grupos.has(cat)) grupos.set(cat, []);
    grupos.get(cat).push(p);
  }
  const lista = [...grupos.entries()].map(([categoria, platos]) => ({ categoria, platos }));
  if (adicionales.length) lista.push({ categoria: "Adicionales", platos: adicionales });
  return lista;
}

/**
 * Lo que se ve en vivo.
 * @param {{medios?:Record<string,string|number>, cantidades?:Record<string,string|number>, carta?:Array}} p
 *   medios: medio → monto en pesos tal como se escribió; cantidades: receta_id → unidades escritas.
 * @returns {{totalCentavos:number, listaCentavos:number, unidades:number, diferenciaCentavos:number, platosCargados:number}}
 *   diferenciaCentavos = lista − cobrado: positiva = se cobró menos que la lista (descuentos, promos, canales con comisión);
 *   negativa = se cobró más (propinas, adicionales sin cargar…).
 */
export function resumenCarga({ medios = {}, cantidades = {}, carta = [] } = {}) {
  let totalCentavos = 0;
  for (const m of MEDIOS) totalCentavos += Math.max(0, pesosACentavos(medios[m.id] ?? ""));
  let listaCentavos = 0, unidades = 0, platosCargados = 0;
  for (const p of carta) {
    const n = parseCantidad(cantidades[p.id]);
    if (!Number.isFinite(n) || n <= 0) continue;
    listaCentavos += n * (Number(p.precio_centavos) || 0);
    unidades += n; platosCargados += 1;
  }
  return { totalCentavos, listaCentavos, unidades, platosCargados, diferenciaCentavos: listaCentavos - totalCentavos };
}

/** Texto y tono para mostrar la diferencia entre lista y cobrado (null si no hay platos cargados). */
export function leerDiferencia({ totalCentavos, listaCentavos, platosCargados }) {
  if (!platosCargados || listaCentavos <= 0 || totalCentavos <= 0) return null;
  const dif = listaCentavos - totalCentavos;
  if (dif === 0) return { tipo: "ok", centavos: 0 };
  return dif > 0 ? { tipo: "menos", centavos: dif } : { tipo: "mas", centavos: -dif };
}

/**
 * Valida el formulario y arma lo que se manda a guardar_ventas_dia.
 * @returns {{ok:boolean, errores:string[], payload:null|{fecha:string, canal:string, medios:Array<{medio:string,monto_centavos:number}>, items:Array<{receta_id:string,cantidad:number}>, nota:string|null}}}
 */
export function armarCarga({ fecha, hoy, canal, medios = {}, cantidades = {}, carta = [], nota = "" } = {}) {
  const errores = [];
  if (!fecha) errores.push("Indicá la fecha.");
  else if (hoy && fecha > hoy) errores.push("La fecha no puede ser futura.");

  const canalTxt = String(canal ?? "").trim() || "Local";
  if (canalTxt.length > 40) errores.push("El nombre del canal es demasiado largo (máx. 40).");

  const mediosPayload = [];
  for (const m of MEDIOS) {
    const crudo = String(medios[m.id] ?? "").trim();
    if (crudo === "") continue;
    const c = pesosACentavos(crudo);
    if (!(c > 0)) { errores.push(`El monto de ${m.nombre.toLowerCase()} no es válido.`); continue; }
    mediosPayload.push({ medio: m.id, monto_centavos: c });
  }
  if (!mediosPayload.length && !errores.length) errores.push("Cargá cuánto se cobró (en al menos un medio de cobro).");

  const items = [];
  for (const p of carta) {
    const crudo = cantidades[p.id];
    const n = parseCantidad(crudo);
    if (Number.isNaN(n)) { errores.push(`La cantidad de «${p.nombre}» tiene que ser un número entero.`); continue; }
    if (n > 0) items.push({ receta_id: p.id, cantidad: n });
  }

  const notaTxt = String(nota ?? "").trim();
  if (notaTxt.length > 500) errores.push("La nota es demasiado larga (máx. 500).");

  if (errores.length) return { ok: false, errores, payload: null };
  return { ok: true, errores: [], payload: { fecha, canal: canalTxt, medios: mediosPayload, items, nota: notaTxt || null } };
}

/** "Local", "local " y "LOCAL" son el mismo canal (la base compara sin distinguir mayúsculas). */
export const mismoCanal = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
