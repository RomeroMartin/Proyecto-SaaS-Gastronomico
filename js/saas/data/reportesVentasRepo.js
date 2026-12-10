// ============================================================
// saas/data/reportesVentasRepo.js — Rentabilidad real (Fase 3)
// ------------------------------------------------------------
// Lee las vistas v_ventas_* y la función compras_periodo (RLS: solo
// ADMIN, GERENTE y AUDITOR ven datos). Todo agrupa por día operativo.
// Las ventas cargadas a mano (Ventas del día, Fase 6) se suman a las del mostrador.
// ============================================================

import { supabase } from "../../config/supabase.js";

async function leer(nombre, desde, hasta) {
  const { data, error } = await supabase.from(nombre).select("*")
    .gte("fecha_operativa", desde).lte("fecha_operativa", hasta)
    .order("fecha_operativa", { ascending: true });
  if (error) throw error;
  return data || [];
}

// ¿Falta la vista (todavía no se corrió supabase/f6_ventas_diarias.sql)? Se cae a la del mostrador.
const faltaVista = (e) => e && (e.code === "42P01" || e.code === "PGRST205" || /does not exist|schema cache/i.test(e.message || ""));

// Mostrador + ventas cargadas a mano (Ventas del día). Si la base no tiene la Fase 6, solo el mostrador.
async function vistaTotal(total, solo, desde, hasta) {
  try { return await leer(total, desde, hasta); }
  catch (e) { if (faltaVista(e)) return leer(solo, desde, hasta); throw e; }
}

export const porPlato = (desde, hasta) => vistaTotal("v_ventas_por_plato_total", "v_ventas_por_plato", desde, hasta);
export const porDia = (desde, hasta) => vistaTotal("v_ventas_por_dia_total", "v_ventas_por_dia", desde, hasta);
export const porHora = (desde, hasta) => leer("v_ventas_por_hora", desde, hasta);   // franjas horarias: solo el mostrador las tiene

/** Compras del período (neto + IVA, sin rubros excluidos). @returns {{compras_centavos, excluidas_centavos, facturas}} */
export async function compras(desde, hasta) {
  const { data, error } = await supabase.rpc("compras_periodo", { p_desde: desde, p_hasta: hasta });
  if (error) throw error;
  return data;
}

/** Rubros de proveedor que no cuentan como mercadería (solo ADMIN; auditado). */
export async function setRubrosExcluidos(lista) {
  const { error } = await supabase.rpc("set_config_reportes", { p_clave: "rubros_excluidos_cmv", p_valor: lista });
  if (error) throw error;
}
