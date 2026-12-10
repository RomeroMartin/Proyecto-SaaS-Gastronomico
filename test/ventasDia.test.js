import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MEDIOS, parseCantidad, agruparCarta, resumenCarga, leerDiferencia, armarCarga, mismoCanal,
} from "../js/core/ventasDia.js";

const CARTA = [
  { id: "h1", nombre: "Cheeseburger", precio_centavos: 1350000, categoria_venta: "Burgers", es_adicional: false },
  { id: "h2", nombre: "Maleducada", precio_centavos: 1550000, categoria_venta: "Burgers", es_adicional: false },
  { id: "b1", nombre: "Coca", precio_centavos: 300000, categoria_venta: "Bebidas", es_adicional: false },
  { id: "x1", nombre: "Medallón extra", precio_centavos: 250000, categoria_venta: "Extras", es_adicional: true },
  { id: "s1", nombre: "Postre", precio_centavos: 500000, categoria_venta: null, es_adicional: false },
];

test("parseCantidad: vacío es 0; enteros válidos; el resto es NaN", () => {
  assert.equal(parseCantidad(""), 0);
  assert.equal(parseCantidad(undefined), 0);
  assert.equal(parseCantidad(" 12 "), 12);
  assert.equal(parseCantidad(0), 0);
  for (const malo of ["1,5", "-3", "abc", "1.5", "1e3", "9999999"]) assert.ok(Number.isNaN(parseCantidad(malo)), malo);
});

test("MEDIOS coincide con los medios que acepta la base", () => {
  assert.deepEqual(MEDIOS.map((m) => m.id), ["efectivo", "transferencia", "tarjeta", "qr", "otro"]);
});

test("agruparCarta: por categoría, 'Sin categoría' para los que no tienen y adicionales al final", () => {
  const g = agruparCarta(CARTA);
  assert.deepEqual(g.map((x) => x.categoria), ["Burgers", "Bebidas", "Sin categoría", "Adicionales"]);
  assert.deepEqual(g[0].platos.map((p) => p.id), ["h1", "h2"]);
  assert.deepEqual(g[3].platos.map((p) => p.id), ["x1"]);
  assert.deepEqual(agruparCarta([]), []);
});

test("resumenCarga: total por medios, valor de lista y diferencia", () => {
  const r = resumenCarga({
    medios: { efectivo: "20.000", transferencia: "5.500,50" },
    cantidades: { h1: "2", b1: "3", h2: "", x1: "0" },
    carta: CARTA,
  });
  assert.equal(r.totalCentavos, 2000000 + 550050);
  assert.equal(r.listaCentavos, 2 * 1350000 + 3 * 300000);
  assert.equal(r.unidades, 5);
  assert.equal(r.platosCargados, 2);
  assert.equal(r.diferenciaCentavos, r.listaCentavos - r.totalCentavos);
});

test("resumenCarga: entradas inválidas o vacías no rompen (suman 0)", () => {
  const r = resumenCarga({ medios: { efectivo: "abc" }, cantidades: { h1: "x" }, carta: CARTA });
  assert.deepEqual([r.totalCentavos, r.listaCentavos, r.unidades], [0, 0, 0]);
  assert.deepEqual(resumenCarga(), { totalCentavos: 0, listaCentavos: 0, unidades: 0, platosCargados: 0, diferenciaCentavos: 0 });
});

test("leerDiferencia: menos (descuentos/promos), más y ok; sin platos no hay lectura", () => {
  assert.equal(leerDiferencia({ totalCentavos: 100, listaCentavos: 0, platosCargados: 0 }), null);
  assert.deepEqual(leerDiferencia({ totalCentavos: 900, listaCentavos: 1000, platosCargados: 1 }), { tipo: "menos", centavos: 100 });
  assert.deepEqual(leerDiferencia({ totalCentavos: 1100, listaCentavos: 1000, platosCargados: 1 }), { tipo: "mas", centavos: 100 });
  assert.deepEqual(leerDiferencia({ totalCentavos: 1000, listaCentavos: 1000, platosCargados: 1 }), { tipo: "ok", centavos: 0 });
});

test("armarCarga: arma el payload de la RPC (solo medios con monto y platos con cantidad)", () => {
  const r = armarCarga({
    fecha: "2026-12-08", hoy: "2026-12-10", canal: "  PedidosYa ",
    medios: { efectivo: "", transferencia: "37.500", qr: "1.200,50" },
    cantidades: { h1: "4", h2: "0", b1: "2" }, carta: CARTA, nota: " lluvia ",
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.payload, {
    fecha: "2026-12-08", canal: "PedidosYa",
    medios: [{ medio: "transferencia", monto_centavos: 3750000 }, { medio: "qr", monto_centavos: 120050 }],
    items: [{ receta_id: "h1", cantidad: 4 }, { receta_id: "b1", cantidad: 2 }],
    nota: "lluvia",
  });
});

test("armarCarga: sin canal es 'Local'; los platos son opcionales", () => {
  const r = armarCarga({ fecha: "2026-12-08", hoy: "2026-12-10", medios: { otro: "5000" }, carta: CARTA });
  assert.equal(r.ok, true);
  assert.equal(r.payload.canal, "Local");
  assert.deepEqual(r.payload.items, []);
  assert.equal(r.payload.nota, null);
});

test("armarCarga: errores claros", () => {
  const base = { fecha: "2026-12-08", hoy: "2026-12-10", medios: { efectivo: "100" }, carta: CARTA };
  assert.match(armarCarga({ ...base, fecha: "" }).errores[0], /fecha/i);
  assert.match(armarCarga({ ...base, fecha: "2026-12-11" }).errores[0], /futura/);
  assert.match(armarCarga({ ...base, medios: {} }).errores[0], /cobró|cobro/i);
  assert.match(armarCarga({ ...base, medios: { efectivo: "abc" } }).errores[0], /efectivo/);
  assert.match(armarCarga({ ...base, cantidades: { h1: "1,5" } }).errores[0], /Cheeseburger/);
  assert.match(armarCarga({ ...base, canal: "x".repeat(41) }).errores[0], /canal/);
  assert.match(armarCarga({ ...base, nota: "x".repeat(501) }).errores[0], /nota/i);
  assert.equal(armarCarga({ ...base, fecha: "" }).payload, null);
});

test("armarCarga: junta todos los errores a la vez", () => {
  const r = armarCarga({ fecha: "", medios: { efectivo: "abc" }, cantidades: { h1: "-1", b1: "z" }, carta: CARTA });
  assert.equal(r.ok, false);
  assert.equal(r.errores.length, 4);
});

test("mismoCanal ignora mayúsculas y espacios (igual que la base)", () => {
  assert.equal(mismoCanal("Local", " local "), true);
  assert.equal(mismoCanal("PedidosYa", "pedidosya"), true);
  assert.equal(mismoCanal("Local", "PedidosYa"), false);
});
