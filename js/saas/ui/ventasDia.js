// ============================================================
// saas/ui/ventasDia.js — Ventas del día: carga manual sin mostrador (Fase 6)
// ------------------------------------------------------------
// Para el negocio que cobra con otro sistema (o en papel) y lleva acá la
// administración. Se carga, día por día y por canal:
//   1) cuánto se cobró, por medio de cobro (efectivo, transferencia, …);
//   2) opcional: cuántas unidades se vendieron de cada plato. Los platos que
//      aparecen son los que en Costos y carta → Platos tienen tildado "Se vende".
// Al guardar, la base genera los ingresos del Flujo de caja y congela precio y
// costo de cada plato (para el CMV teórico). Corregir un día = volver a
// guardarlo: la carga anterior queda anulada, no se edita ni se borra.
// Toda la cuenta y la validación están en core/ventasDia.js (testeado).
// ============================================================

import * as repo from "../data/ventasDiaRepo.js";
import { formatearCentavos } from "../../core/dinero.js";
import { hoyISO, addDias, formatearFecha } from "../../core/utilsFecha.js";
import {
  MEDIOS, CANALES_SUGERIDOS, agruparCarta, resumenCarga, leerDiferencia, armarCarga, mismoCanal,
} from "../../core/ventasDia.js";
import { escapar, setMsg, labelInfo, datalist, toast, abrirModal, cerrarModal } from "./helpers.js";

const $ = (c, s) => c.querySelector(s);
const money = (c) => formatearCentavos(c);
const DIAS_RECIENTES = 45;
const NOMBRE_MEDIO = Object.fromEntries(MEDIOS.map((m) => [m.id, m.nombre]));
const pesosTexto = (centavos) => (centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2).replace(".", ","));

let PERFIL = null, CARTA = [], RECIENTES = [], DEL_DIA = [];
let form = null;

const formVacio = (fecha, canal = "Local") => ({ fecha, canal, medios: {}, cantidades: {}, nota: "" });

export async function montar(container, perfil) {
  PERFIL = perfil;
  if (!form) form = formVacio(hoyISO());
  container.innerHTML = "<p class='muted'>Cargando…</p>";
  try {
    CARTA = await repo.carta();
    await recargarCargas();
  } catch (err) {
    container.innerHTML = `<div class="card"><p class="error">No se pudo abrir Ventas del día: ${escapar(err.message || String(err))}</p>
      <p class="muted">¿Corriste supabase/f6_ventas_diarias.sql y está activo el módulo «ventas_resumen» de tu empresa?</p></div>`;
    return;
  }
  aplicarVigente();
  render(container);
}

async function recargarCargas() {
  const hoy = hoyISO();
  [RECIENTES, DEL_DIA] = await Promise.all([
    repo.listar(addDias(hoy, -DIAS_RECIENTES), hoy),
    repo.listar(form.fecha, form.fecha),
  ]);
}

/** La carga vigente de la fecha y el canal del formulario (si ya existe), con todo su detalle. */
const vigente = () => DEL_DIA.find((c) => c.estado === "vigente" && mismoCanal(c.canal, form.canal)) || null;

/** Si ya hay una carga de ese día y canal, el formulario se llena con sus datos: guardar la corrige. */
function aplicarVigente() {
  const v = vigente();
  form.medios = {}; form.cantidades = {}; form.nota = "";
  if (!v) return;
  for (const m of v.ventas_diarias_medios || []) form.medios[m.medio] = pesosTexto(Number(m.monto_centavos));
  for (const i of v.ventas_diarias_items || []) form.cantidades[i.receta_id] = String(i.cantidad);
  form.nota = v.nota || "";
}

function canalesConocidos() {
  const set = new Set(CANALES_SUGERIDOS);
  for (const c of RECIENTES) set.add(c.canal);
  return [...set];
}

// ---------- render ----------
function render(container) {
  const grupos = agruparCarta(CARTA);
  const v = vigente();

  const medioInputs = MEDIOS.map((m) => `
    <div>${labelInfo(`vd-m-${m.id}`, m.nombre, m.id === "otro"
        ? "Si no separás lo cobrado por medio de cobro, cargá el total acá."
        : "Lo cobrado ese día con este medio. Dejalo vacío si no hubo.")}
      <input id="vd-m-${m.id}" data-medio="${m.id}" inputmode="decimal" placeholder="0,00" value="${escapar(form.medios[m.id] || "")}" /></div>`).join("");

  const platosHTML = !CARTA.length
    ? `<p class="muted" style="margin:6px 0 0;">Todavía no hay platos marcados como <b>«Se vende»</b>. Marcalos en
        <a href="#" id="vd-ir-recetas">Costos y carta → Platos y preparaciones</a> (editá el plato y tildá «Se vende», con su precio de carta) y van a aparecer acá.
        Mientras tanto podés cargar solo el total cobrado.</p>`
    : grupos.map((g) => `
      <div style="margin-top:10px;">
        <div class="muted" style="font-weight:600;margin-bottom:4px;">${escapar(g.categoria)}</div>
        <div class="tabla-scroll"><table><tbody>${g.platos.map((p) => `
          <tr><td>${escapar(p.nombre)}</td>
              <td class="num muted" style="white-space:nowrap;">${money(p.precio_centavos)}</td>
              <td style="width:96px;"><input class="vd-cant" data-id="${p.id}" inputmode="numeric" placeholder="0" aria-label="Unidades de ${escapar(p.nombre)}" value="${escapar(form.cantidades[p.id] || "")}" style="text-align:right;" /></td></tr>`).join("")}
        </tbody></table></div>
      </div>`).join("");

  container.innerHTML = `
    <div class="topbar" style="margin-bottom:14px;"><h2 style="margin:0;">Ventas del día</h2></div>
    <p class="muted" style="margin-top:-6px;">Cargá lo que vendiste cada día. Los ingresos pasan solos al <b>Flujo de caja</b> y, si cargás los platos, se calcula el <b>costo y el CMV teórico</b> en Ventas reales.</p>

    <div class="card">
      <h3 style="margin:0 0 8px;">${v ? "Corregir una carga" : "Nueva carga"}</h3>
      <div class="fila">
        <div>${labelInfo("vd-fecha", "Fecha", "El día en que se vendió (no puede ser futuro).")}
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="vd-prev" type="button" class="secundario">‹</button>
            <input id="vd-fecha" type="date" value="${form.fecha}" max="${hoyISO()}" style="width:auto;" />
            <button id="vd-next" type="button" class="secundario">›</button></div></div>
        <div>${labelInfo("vd-canal", "Canal", "Por dónde se vendió: Local, PedidosYa, delivery propio… Una carga por día y canal.")}
          <input id="vd-canal" list="dl-vd-canal" value="${escapar(form.canal)}" placeholder="Local" maxlength="40" /></div>
      </div>
      ${datalist("dl-vd-canal", canalesConocidos())}

      ${v ? `<div class="card" style="border-color:#fed7aa;background:#fff7ed;margin:10px 0 0;">Ya hay una carga de este día y canal (${money(Number(v.total_centavos))}). Está cargada abajo:
        <b>al guardar, la reemplaza</b> (la anterior queda anulada y registrada).</div>` : ""}

      <h4 style="margin:16px 0 6px;">¿Cuánto se cobró?</h4>
      <div class="fila">${medioInputs}</div>

      <h4 style="margin:16px 0 0;">¿Qué se vendió? <span class="muted" style="font-weight:400;">(opcional)</span></h4>
      <p class="muted" style="margin:2px 0 0;font-size:12.5px;">Escribí cuántas unidades de cada plato. Con esto se calcula el costo de lo vendido y qué platos rinden más.</p>
      ${platosHTML}

      <div id="vd-resumen" class="card" style="background:#fafafa;margin-top:14px;"></div>

      <div style="margin-top:12px;">${labelInfo("vd-nota", "Nota", "Opcional: lluvia, evento, promo…")}
        <input id="vd-nota" maxlength="500" value="${escapar(form.nota)}" placeholder="Opcional" /></div>
      <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
        <button id="vd-guardar" type="button">${v ? "Guardar corrección" : "Guardar ventas del día"}</button>
        ${v ? `<button id="vd-anular-actual" type="button" class="secundario">Anular esta carga…</button>` : ""}
      </div>
      <p id="vd-msg" class="msg" hidden></p>
    </div>

    <div class="card">
      <h3 style="margin:0 0 6px;">Últimas cargas <span class="muted" style="font-weight:400;font-size:13px;">(${DIAS_RECIENTES} días)</span></h3>
      ${tablaRecientes()}
    </div>`;

  pintarResumen(container);
  conectar(container);
}

function tablaRecientes() {
  if (!RECIENTES.length) return "<p class='muted'>Todavía no hay cargas.</p>";
  const filas = RECIENTES.map((c) => {
    const anulada = c.estado === "anulado";
    const medios = (c.ventas_diarias_medios || []).map((m) => `${escapar(NOMBRE_MEDIO[m.medio] || m.medio)} ${money(Number(m.monto_centavos))}`).join(" · ");
    return `<tr style="${anulada ? "opacity:.55;" : ""}">
      <td style="white-space:nowrap;">${escapar(formatearFecha(c.fecha))}</td>
      <td>${escapar(c.canal)}${anulada ? ` <span class="rrhh-pill">Anulada</span>` : ""}
        <div class="muted" style="font-size:11px;">${medios}${c.nota ? ` · ${escapar(c.nota)}` : ""}${anulada && c.motivo_anulacion ? ` · ${escapar(c.motivo_anulacion)}` : ""}</div></td>
      <td class="num">${c.unidades ? c.unidades : "—"}</td>
      <td class="num">${money(Number(c.total_centavos))}</td>
      <td style="text-align:right;white-space:nowrap;">${anulada ? "" :
        `<button class="secundario vd-corregir" data-fecha="${c.fecha}" data-canal="${escapar(c.canal)}" style="padding:2px 10px;">Corregir</button>
         <button class="btn-baja vd-anular" data-id="${c.id}" title="Anular" aria-label="Anular">✕</button>`}</td></tr>`;
  }).join("");
  return `<div class="tabla-scroll"><table>
    <thead><tr><th>Día</th><th>Canal y cobro</th><th class="num">Unidades</th><th class="num">Total</th><th></th></tr></thead>
    <tbody>${filas}</tbody></table></div>`;
}

/** Totales en vivo (no vuelve a dibujar el formulario: no se pierde el foco al escribir). */
function pintarResumen(container) {
  const r = resumenCarga({ medios: form.medios, cantidades: form.cantidades, carta: CARTA });
  const dif = leerDiferencia(r);
  let lectura = "";
  if (dif && dif.tipo === "menos") lectura = `<div class="muted" style="font-size:12.5px;">Cobraste <b>${money(dif.centavos)} menos</b> que el precio de lista de lo que cargaste: descuentos, promos o precios distintos en este canal.</div>`;
  else if (dif && dif.tipo === "mas") lectura = `<div class="muted" style="font-size:12.5px;">Cobraste <b>${money(dif.centavos)} más</b> que el precio de lista: propinas, adicionales o platos que faltan cargar. El costo se calcula solo sobre los platos cargados.</div>`;
  else if (dif && dif.tipo === "ok") lectura = `<div class="muted" style="font-size:12.5px;">Lo cobrado coincide con el precio de lista de los platos cargados.</div>`;
  $(container, "#vd-resumen").innerHTML = `
    <div style="display:flex;gap:24px;flex-wrap:wrap;align-items:baseline;">
      <div><div class="muted" style="font-size:12px;">Total cobrado</div><div style="font-size:22px;font-weight:700;">${money(r.totalCentavos)}</div></div>
      <div><div class="muted" style="font-size:12px;">Platos cargados</div><div style="font-size:16px;font-weight:600;">${r.unidades} u. · ${money(r.listaCentavos)} de lista</div></div>
    </div>${lectura}`;
}

function conectar(container) {
  const leerForm = () => {
    form.canal = $(container, "#vd-canal").value;
    form.nota = $(container, "#vd-nota").value;
    container.querySelectorAll("[data-medio]").forEach((i) => { form.medios[i.dataset.medio] = i.value; });
    container.querySelectorAll(".vd-cant").forEach((i) => { form.cantidades[i.dataset.id] = i.value; });
  };
  container.querySelectorAll("[data-medio], .vd-cant").forEach((i) => i.addEventListener("input", () => { leerForm(); pintarResumen(container); }));
  $(container, "#vd-nota").addEventListener("input", () => { form.nota = $(container, "#vd-nota").value; });

  // Cambiar de día o de canal: si ya hay una carga, se abre para corregirla; si no, el formulario queda limpio.
  const irA = async (fecha, canal) => {
    if (!fecha) return;
    form.fecha = fecha; form.canal = canal ?? $(container, "#vd-canal").value;
    try { DEL_DIA = await repo.listar(form.fecha, form.fecha); } catch (err) { toast(err.message || String(err), "error"); return; }
    aplicarVigente(); render(container);
  };
  $(container, "#vd-fecha").addEventListener("change", (e) => irA(e.target.value));
  $(container, "#vd-prev").addEventListener("click", () => irA(addDias(form.fecha, -1)));
  $(container, "#vd-next").addEventListener("click", () => { const sig = addDias(form.fecha, 1); if (sig <= hoyISO()) irA(sig); });
  $(container, "#vd-canal").addEventListener("change", (e) => irA(form.fecha, e.target.value));

  const ir = $(container, "#vd-ir-recetas");
  if (ir) ir.addEventListener("click", (e) => { e.preventDefault(); const b = document.querySelector('[data-clave="recetas"]'); if (b) b.click(); });

  container.querySelectorAll(".vd-corregir").forEach((b) => b.addEventListener("click", async () => {
    await irA(b.dataset.fecha, b.dataset.canal);
    container.scrollTo ? container.scrollTo({ top: 0, behavior: "smooth" }) : window.scrollTo(0, 0);
  }));
  container.querySelectorAll(".vd-anular").forEach((b) => b.addEventListener("click", () => anular(container, b.dataset.id)));
  const an = $(container, "#vd-anular-actual");
  if (an) an.addEventListener("click", () => anular(container, vigente().id));

  $(container, "#vd-guardar").addEventListener("click", () => guardar(container));
}

async function guardar(container) {
  const msg = $(container, "#vd-msg");
  const hoy = hoyISO();
  const r = armarCarga({ fecha: form.fecha, hoy, canal: form.canal, medios: form.medios, cantidades: form.cantidades, carta: CARTA, nota: form.nota });
  if (!r.ok) { setMsg(msg, r.errores.join(" "), "error"); return; }
  const boton = $(container, "#vd-guardar");
  boton.disabled = true;
  setMsg(msg, "Guardando…");
  try {
    const res = await repo.guardar(r.payload);
    toast(`Ventas del ${formatearFecha(res.fecha)} guardadas ✔ ${money(Number(res.total_centavos))}${res.reemplazo ? " (reemplazó la carga anterior)" : ""}`);
    form.canal = res.canal;
    await recargarCargas();
    aplicarVigente();
    render(container);
  } catch (err) {
    boton.disabled = false;
    setMsg(msg, err.message || String(err), "error");
  }
}

function anular(container, id) {
  const c = [...RECIENTES, ...DEL_DIA].find((x) => x.id === id);
  const body = abrirModal("Anular carga");
  body.innerHTML = `<p style="margin:0 0 8px;">${c ? `Se anula la carga del <b>${escapar(formatearFecha(c.fecha))}</b> (${escapar(c.canal)}, ${money(Number(c.total_centavos))}) y se dan de baja sus ingresos del Flujo de caja. ` : ""}No se borra: queda registrada como anulada.</p>
    <input id="an-motivo" placeholder="Motivo (obligatorio)" style="min-height:48px;" />
    <p id="an-msg" class="msg" hidden></p>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;"><button class="secundario" id="an-no" type="button">Volver</button><button id="an-si" type="button" style="background:var(--error);">Anular carga</button></div>`;
  $(body, "#an-no").addEventListener("click", cerrarModal);
  $(body, "#an-si").addEventListener("click", async () => {
    const m = $(body, "#an-msg");
    setMsg(m, "Anulando…");
    try {
      await repo.anular(id, $(body, "#an-motivo").value);
      cerrarModal();
      toast("Carga anulada");
      await recargarCargas();
      aplicarVigente();
      render(container);
    } catch (err) { setMsg(m, err.message || String(err), "error"); }
  });
}
