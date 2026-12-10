import { test } from "node:test";
import assert from "node:assert/strict";
import { cmvTeoricoPct, mixDeVentas, brechaComprasVsCmv, ventasPorDiaSemana, ventasPorFranja, totalesPeriodo, DIAS_MIN_BRECHA } from "../js/core/costeo.js";
import { rangoPreset } from "../js/core/utilsFecha.js";

test("cmvTeoricoPct: porcentaje y sin ingreso", () => {
  assert.equal(cmvTeoricoPct(10000, 3000), 30);
  assert.equal(cmvTeoricoPct(0, 100), null);
  assert.equal(cmvTeoricoPct(-5, 100), null);
});

test("mixDeVentas: junta días por receta, participación y orden por ingreso", () => {
  const filas = [
    { receta_id: "a", nombre: "Burger", unidades: 3, ingreso_centavos: 30000, costo_centavos: 9000 },
    { receta_id: "a", nombre: "Burger", unidades: 1, ingreso_centavos: 12000, costo_centavos: 3000 }, // otro día, precio distinto
    { receta_id: "b", nombre: "Gaseosa", unidades: 4, ingreso_centavos: 10000, costo_centavos: 2000 },
  ];
  const m = mixDeVentas(filas);
  assert.equal(m[0].nombre, "Burger");
  assert.equal(m[0].unidades, 4);
  assert.equal(m[0].ingreso, 42000);
  assert.equal(m[0].costo, 12000);
  assert.equal(m[0].margen, 30000);
  assert.ok(Math.abs(m[0].cmvPct - (12000 / 42000) * 100) < 1e-9);
  assert.ok(Math.abs(m[0].pctIngreso - (42000 / 52000) * 100) < 1e-9);
  assert.ok(Math.abs(m[0].pctUnidades - 50) < 1e-9);
  assert.equal(mixDeVentas([]).length, 0);
});

test("brechaComprasVsCmv: monto, % y aviso de período corto", () => {
  const largo = brechaComprasVsCmv(1200000, 1000000, "2026-02-01", "2026-02-28"); // 28 días
  assert.equal(largo.brechaCentavos, 200000);
  assert.equal(largo.brechaPct, 20);
  assert.equal(largo.dias, 28);
  assert.equal(largo.periodoCorto, false);
  const corto = brechaComprasVsCmv(500000, 400000, "2026-03-01", "2026-03-07");
  assert.equal(corto.dias, 7);
  assert.equal(corto.periodoCorto, true);
  assert.equal(DIAS_MIN_BRECHA, 28);
  assert.equal(brechaComprasVsCmv(100, 0, "2026-03-01", "2026-03-31").brechaPct, null);
  assert.equal(brechaComprasVsCmv(900, 1000, "2026-03-01", "2026-03-31").brechaCentavos, -100);
});

test("ventasPorDiaSemana: lunes = 1 … domingo = 7, con promedio por día", () => {
  const filas = [
    { fecha_operativa: "2026-03-09", pedidos: 2, ingreso_centavos: 1000 }, // lunes
    { fecha_operativa: "2026-03-16", pedidos: 4, ingreso_centavos: 3000 }, // lunes
    { fecha_operativa: "2026-03-15", pedidos: 1, ingreso_centavos: 500 },  // domingo
  ];
  const r = ventasPorDiaSemana(filas);
  assert.equal(r.length, 7);
  assert.equal(r[0].nombre, "Lunes");
  assert.deepEqual([r[0].dias, r[0].pedidos, r[0].ingreso, r[0].promedioPorDia], [2, 6, 4000, 2000]);
  assert.equal(r[6].nombre, "Domingo");
  assert.equal(r[6].ingreso, 500);
  assert.equal(r[2].promedioPorDia, 0);
});

test("ventasPorFranja: suma por hora y ordena", () => {
  const r = ventasPorFranja([
    { hora: 22, pedidos: 1, ingreso_centavos: 100 }, { hora: 20, pedidos: 2, ingreso_centavos: 300 }, { hora: 22, pedidos: 3, ingreso_centavos: 50 },
  ]);
  assert.deepEqual(r, [{ hora: 20, pedidos: 2, ingreso: 300 }, { hora: 22, pedidos: 4, ingreso: 150 }]);
});

test("totalesPeriodo: CMV sobre productos netos (sin envío), ticket promedio y % de anulados", () => {
  const t = totalesPeriodo([
    { pedidos: 3, ingreso_centavos: 36800, productos_netos_centavos: 36000, descuento_centavos: 500, envio_centavos: 800, costo_centavos: 12000, anulados: 1, monto_anulado_centavos: 10000 },
    { pedidos: 1, ingreso_centavos: 12000, productos_netos_centavos: 12000, descuento_centavos: 0, envio_centavos: 0, costo_centavos: 3000, anulados: 0, monto_anulado_centavos: 0 },
  ]);
  assert.equal(t.pedidos, 4);
  assert.equal(t.ingreso, 48800);
  assert.equal(t.productosNetos, 48000);
  assert.equal(t.costo, 15000);
  assert.equal(t.margenBruto, 33000);
  assert.ok(Math.abs(t.cmvPct - 31.25) < 1e-9);
  assert.equal(t.ticketPromedio, 12200);
  assert.ok(Math.abs(t.pctAnulados - 20) < 1e-9);
  assert.equal(totalesPeriodo([]).cmvPct, null);
});

test("rangoPreset: 7/30 días, mes actual y mes anterior (incluye bisiesto y cambio de año)", () => {
  assert.deepEqual(rangoPreset("7d", "2026-10-14"), { desde: "2026-10-08", hasta: "2026-10-14" });
  assert.deepEqual(rangoPreset("30d", "2026-10-14"), { desde: "2026-09-15", hasta: "2026-10-14" });
  assert.deepEqual(rangoPreset("mes", "2026-10-14"), { desde: "2026-10-01", hasta: "2026-10-14" });
  assert.deepEqual(rangoPreset("mes_anterior", "2026-10-14"), { desde: "2026-09-01", hasta: "2026-09-30" });
  assert.deepEqual(rangoPreset("mes_anterior", "2026-01-05"), { desde: "2025-12-01", hasta: "2025-12-31" });
  assert.deepEqual(rangoPreset("mes_anterior", "2024-03-10"), { desde: "2024-02-01", hasta: "2024-02-29" });
  assert.equal(rangoPreset("xx", "2026-10-14"), null);
});

// ---------------------------------------------------------------------------
// Ventas del día (carga manual): las vistas unificadas traen filas sin pedidos
// ---------------------------------------------------------------------------
test("totalesPeriodo: las ventas cargadas a mano suman al ingreso pero no distorsionan el ticket promedio", () => {
  const filas = [
    // mostrador: 2 pedidos, $30.000
    { pedidos: 2, ingreso_centavos: 3000000, productos_netos_centavos: 2800000, descuento_centavos: 0, envio_centavos: 200000, costo_centavos: 1000000, anulados: 0, monto_anulado_centavos: 0, manual_centavos: 0 },
    // carga manual: sin pedidos, $50.000 cobrados, platos cargados con base $40.000 y costo $16.000
    { pedidos: 0, ingreso_centavos: 5000000, productos_netos_centavos: 4000000, descuento_centavos: 0, envio_centavos: 0, costo_centavos: 1600000, anulados: 0, monto_anulado_centavos: 0, manual_centavos: 5000000 },
    // carga manual SIN platos: aporta ingreso pero ni base ni costo (no baja el CMV %)
    { pedidos: 0, ingreso_centavos: 1000000, productos_netos_centavos: 0, descuento_centavos: 0, envio_centavos: 0, costo_centavos: 0, anulados: 0, monto_anulado_centavos: 0, manual_centavos: 1000000 },
  ];
  const t = totalesPeriodo(filas);
  assert.equal(t.ingreso, 9000000);
  assert.equal(t.manual, 6000000);
  assert.equal(t.dias, 3);
  assert.equal(t.ticketPromedio, 1500000, "ticket = ingreso del mostrador ÷ pedidos (los $60.000 manuales no cuentan)");
  assert.equal(t.cmvPct, (2600000 / 6800000) * 100, "CMV % = costo ÷ base de lo costeado (la carga sin platos no entra)");
});

test("totalesPeriodo: filas viejas (sin manual_centavos) se comportan igual que siempre", () => {
  const t = totalesPeriodo([{ pedidos: 4, ingreso_centavos: 4000000, productos_netos_centavos: 3800000, costo_centavos: 1500000 }]);
  assert.equal(t.manual, 0);
  assert.equal(t.ticketPromedio, 1000000);
});

test("totalesPeriodo: solo carga manual → hay ingreso y días, pero 0 pedidos y ticket 0", () => {
  const t = totalesPeriodo([{ pedidos: 0, ingreso_centavos: 700000, productos_netos_centavos: 0, costo_centavos: 0, manual_centavos: 700000 }]);
  assert.equal(t.pedidos, 0);
  assert.equal(t.ingreso, 700000);
  assert.equal(t.ticketPromedio, 0);
  assert.equal(t.cmvPct, null);
  assert.equal(t.dias, 1);
});
