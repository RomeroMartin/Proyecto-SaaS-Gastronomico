// ============================================================
// saas/data/ventasDiaRepo.js — Ventas del día: carga manual (Fase 6)
// ------------------------------------------------------------
// Todo se escribe por RPC (la base valida rol, módulo, precios y costos
// y genera los ingresos del Flujo de caja). Lectura: ADMIN, GERENTE, AUDITOR.
// ============================================================

import { supabase } from "../../config/supabase.js";

async function rpc(nombre, args = {}) {
  const { data, error } = await supabase.rpc(nombre, args);
  if (error) throw error;
  return data;
}

/** Platos que se pueden cargar: los marcados "Se vende" en la receta (sin costos). */
export const carta = () => rpc("carta_ventas_dia");

/**
 * Guarda (o corrige) un día y canal. Si ya había una carga vigente, queda anulada y esta la reemplaza.
 * @param {{fecha:string, canal:string, medios:Array<{medio:string,monto_centavos:number}>, items:Array<{receta_id:string,cantidad:number}>, nota:string|null}} p
 * @returns {Promise<{id, fecha, canal, total_centavos, productos_lista_centavos, costo_total_centavos, unidades, reemplazo}>}
 */
export const guardar = (p) => rpc("guardar_ventas_dia", {
  p_fecha: p.fecha, p_canal: p.canal, p_medios: p.medios, p_items: p.items || [], p_nota: p.nota || null,
});

export const anular = (id, motivo) => rpc("anular_ventas_dia", { p_id: id, p_motivo: motivo });

/**
 * Cargas del rango (vigentes y anuladas) con sus medios de cobro y platos, de la más reciente a la más antigua.
 * @param {string} desde ISO
 * @param {string} hasta ISO
 */
export async function listar(desde, hasta) {
  const { data, error } = await supabase.from("ventas_diarias")
    .select("*, ventas_diarias_medios(medio, monto_centavos), ventas_diarias_items(receta_id, nombre_snapshot, cantidad, precio_unit_centavos, costo_unit_centavos)")
    .gte("fecha", desde).lte("fecha", hasta)
    .order("fecha", { ascending: false }).order("creado_en", { ascending: false });
  if (error) throw error;
  return data || [];
}
