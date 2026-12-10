-- ============================================================================
-- Test Fase 6 — Ventas del día (carga manual sin mostrador): módulo, permisos,
-- validaciones, ingresos de caja, corrección por reemplazo, anulación, vistas
-- unificadas y aislamiento entre empresas.
-- ============================================================================
begin;

-- ---- Módulo ----
select t_falla($$update empresas set modulos = '{admin,ventas_resumen}' where id = '11111111-1111-1111-1111-111111111111'$$,
  'ventas_resumen sin carta se rechaza', 'requiere');
select t_falla($$update empresas set modulos = '{carta,ventas_resumen}' where id = '11111111-1111-1111-1111-111111111111'$$,
  'ventas_resumen sin admin se rechaza', 'requiere');

-- Perfil Mantecados-like: administración + carta + Ventas del día, SIN mostrador.
update empresas set modulos = '{admin,costos,carta,ventas_resumen}' where id = '11111111-1111-1111-1111-111111111111';
select t_ok((select modulos from empresas where id = '11111111-1111-1111-1111-111111111111') = '{admin,costos,carta,ventas_resumen}',
  'el módulo se guarda en el orden canónico');

-- ---- Datos: dos platos vendibles (uno es adicional), una preparación y un plato NO vendible ----
insert into insumos (id, empresa_id, nombre, magnitud, unidad_base, costo_neto_por_unidad_base_centavos)
values ('e1000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Carne', 'masa', 'g', 12.5);
insert into recetas (id, empresa_id, nombre, tipo, precio_venta_publico_centavos, vende_en_mostrador, categoria_venta, es_adicional) values
  ('f1000000-0000-0000-0000-0000000000a1', '11111111-1111-1111-1111-111111111111', 'Hamburguesa', 'plato', 10000, true, 'Burgers', false),
  ('f1000000-0000-0000-0000-0000000000a2', '11111111-1111-1111-1111-111111111111', 'Medallón extra', 'plato', 1500, true, 'Extras', true),
  ('f1000000-0000-0000-0000-0000000000a3', '11111111-1111-1111-1111-111111111111', 'Plato fuera de carta', 'plato', 5000, false, null, false);
insert into recetas (id, empresa_id, nombre, tipo, rendimiento_cantidad, rendimiento_unidad) values
  ('f1000000-0000-0000-0000-0000000000a4', '11111111-1111-1111-1111-111111111111', 'Salsa', 'preparacion', 1000, 'ml');
insert into recetas (id, empresa_id, nombre, tipo, precio_venta_publico_centavos, vende_en_mostrador) values
  ('f2000000-0000-0000-0000-0000000000b1', '22222222-2222-2222-2222-222222222222', 'Plato de otra empresa', 'plato', 9000, true);
insert into ingredientes_receta (empresa_id, receta_padre_id, insumo_id, cantidad)
select '11111111-1111-1111-1111-111111111111', r.id, 'e1000000-0000-0000-0000-0000000000a1', c
  from (values ('f1000000-0000-0000-0000-0000000000a1'::uuid, 200), ('f1000000-0000-0000-0000-0000000000a2', 100)) v(rid, c)
  join recetas r on r.id = v.rid;
select round(_costo_receta('f1000000-0000-0000-0000-0000000000a1', '{}'::uuid[], 0))::bigint as c_ham,
       round(_costo_receta('f1000000-0000-0000-0000-0000000000a2', '{}'::uuid[], 0))::bigint as c_ext \gset

set role authenticated;

-- ---- Permisos por rol ----
select t_login('cajA');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'CAJERO no carga ventas del día', 'Sin permiso');
select t_falla($$select * from carta_ventas_dia()$$, 'CAJERO no ve la carta de carga', 'Sin permiso');
select t_login('cocA');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'COCINA no carga ventas del día', 'Sin permiso');
select t_login('audA');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'AUDITOR no carga (solo lectura)', 'Sin permiso');
select t_login('admB');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'una empresa sin el módulo no puede usarlo', 'no está activo');

-- ---- Carta de carga: solo platos marcados "se vende" ----
select t_login('gerA');
select t_ok((select count(*) from carta_ventas_dia()) = 2, 'la carta de carga trae solo los platos que se venden (no preparaciones ni platos fuera de carta)');
select t_ok((select count(*) from carta_ventas_dia() where es_adicional) = 1, 'los adicionales vienen marcados');

-- ---- Validaciones ----
select t_falla($$select guardar_ventas_dia(current_date + 3, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'fecha futura', 'futura');
select t_falla($$select guardar_ventas_dia(null, 'Local', '[{"medio":"efectivo","monto_centavos":1000}]')$$, 'fecha obligatoria', 'fecha');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[]')$$, 'sin medios de cobro', 'cobró');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"cheque","monto_centavos":1000}]')$$, 'medio inválido', 'inválido');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":0}]')$$, 'monto cero', 'inválido');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":-5}]')$$, 'monto negativo', 'inválido');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100},{"medio":"efectivo","monto_centavos":100}]')$$, 'medio repetido', 'repetido');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"f2000000-0000-0000-0000-0000000000b1","cantidad":1}]')$$, 'plato de otra empresa', 'no existe');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"f1000000-0000-0000-0000-0000000000a4","cantidad":1}]')$$, 'una preparación no es un plato vendible', 'no es un plato');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":0}]')$$, 'cantidad cero', 'Cantidad');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":"x"}]')$$, 'cantidad no numérica', 'Cantidad');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"no-es-uuid","cantidad":1}]')$$, 'receta con id inválido', 'inválido');
select t_falla($$select guardar_ventas_dia(current_date - 5, 'Local', '[{"medio":"efectivo","monto_centavos":100}]', '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":1},{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":2}]')$$, 'plato repetido', 'repetido');
select t_ok((select count(*) from ventas_diarias) = 0, 'ninguna validación fallida dejó datos a medias');

-- ---- Carga completa: 2 medios + platos ----
select (guardar_ventas_dia(current_date - 5, 'Local',
  '[{"medio":"efectivo","monto_centavos":15000},{"medio":"transferencia","monto_centavos":9000}]',
  '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":2},{"receta_id":"f1000000-0000-0000-0000-0000000000a2","cantidad":3}]',
  'sábado de lluvia') ->> 'id') as d1 \gset
select t_ok((select total_centavos from ventas_diarias where id = :'d1') = 24000, 'el total es la suma de los medios');
select t_ok((select productos_lista_centavos from ventas_diarias where id = :'d1') = 2 * 10000 + 3 * 1500, 'valor de lista = unidades × precio de carta');
select t_ok((select costo_total_centavos from ventas_diarias where id = :'d1') = 2 * :c_ham + 3 * :c_ext, 'costo congelado = unidades × costo de receta de ese día');
select t_ok((select unidades from ventas_diarias where id = :'d1') = 5, 'unidades totales');
select t_ok((select count(*) from ventas_diarias_items where ventas_dia_id = :'d1') = 2, 'una línea por plato');
select t_ok((select count(*) from movimientos_caja where ventas_dia_id = :'d1' and origen = 'ventas_dia' and activo and tipo = 'ingreso' and categoria = 'Ventas') = 2,
  'un ingreso de Ventas por medio de cobro en el Flujo de caja');
select t_ok((select sum(monto_centavos) from movimientos_caja where ventas_dia_id = :'d1' and activo) = 24000, 'los ingresos de caja suman lo cobrado');
select t_ok((select monto_centavos from movimientos_caja where ventas_dia_id = :'d1' and medio = 'transferencia') = 9000, 'cada medio con su monto');
select t_ok((select fecha from movimientos_caja where ventas_dia_id = :'d1' limit 1) = current_date - 5, 'el ingreso de caja queda en la fecha cargada');

-- Subir el precio de lista después NO cambia lo ya cargado (precio y costo congelados).
reset role;
update recetas set precio_venta_publico_centavos = 12000 where id = 'f1000000-0000-0000-0000-0000000000a1';
set role authenticated;
select t_login('gerA');
select t_ok((select precio_unit_centavos from ventas_diarias_items where ventas_dia_id = :'d1' and receta_id = 'f1000000-0000-0000-0000-0000000000a1') = 10000,
  'el precio de la carga queda congelado al cargar');

-- ---- Solo total, sin platos ----
select (guardar_ventas_dia(current_date - 4, 'Local', '[{"medio":"otro","monto_centavos":50000}]') ->> 'id') as d2 \gset
select t_ok((select count(*) from ventas_diarias_items where ventas_dia_id = :'d2') = 0 and (select productos_lista_centavos from ventas_diarias where id = :'d2') = 0,
  'se puede cargar solo el total, sin platos');

-- ---- Otro canal el mismo día: permitido; mismo canal: reemplaza ----
select guardar_ventas_dia(current_date - 5, 'PedidosYa', '[{"medio":"otro","monto_centavos":7000}]');
select t_ok((select count(*) from ventas_diarias where fecha = current_date - 5 and estado = 'vigente') = 2, 'dos canales el mismo día conviven');

-- ---- Corrección = reemplazo (la anterior queda anulada, nada se edita ni se borra) ----
select (guardar_ventas_dia(current_date - 5, 'local',
  '[{"medio":"efectivo","monto_centavos":20000}]',
  '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":1}]') ->> 'id') as d1b \gset
select t_ok((select estado from ventas_diarias where id = :'d1') = 'anulado', 'la carga anterior queda anulada (el canal se compara sin distinguir mayúsculas)');
select t_ok((select reemplaza_id from ventas_diarias where id = :'d1b') = :'d1'::uuid, 'la nueva carga recuerda a quién reemplaza');
select t_ok((select count(*) from ventas_diarias where fecha = current_date - 5 and lower(canal) = 'local' and estado = 'vigente') = 1, 'una sola carga vigente por día y canal');
select t_ok((select count(*) from movimientos_caja where ventas_dia_id = :'d1' and activo) = 0, 'los ingresos de la carga anterior se dieron de baja');
select t_ok((select count(*) from movimientos_caja where ventas_dia_id = :'d1') = 2, 'pero siguen existiendo (no se borra nada)');
select t_ok((select count(*) from movimientos_caja where ventas_dia_id = :'d1b' and activo) = 1, 'la carga nueva tiene su ingreso');
select t_ok((select count(*) from ventas_diarias_items where ventas_dia_id = :'d1') = 2, 'los platos de la carga anulada se conservan para auditoría');
select t_login('admA');
select t_ok((select count(*) from auditoria where accion = 'guardar_ventas_dia') = 4, 'cada carga queda auditada (la auditoría la lee el ADMIN)');
select t_login('gerA');

-- ---- Los ingresos generados no se tocan a mano ----
select t_falla($$update movimientos_caja set monto_centavos = 1 where ventas_dia_id = (select id from ventas_diarias where estado = 'vigente' limit 1)$$,
  'no se edita un ingreso generado por Ventas del día', 'Ventas del día');
select t_falla($$delete from movimientos_caja where ventas_dia_id = (select id from ventas_diarias where estado = 'vigente' limit 1)$$,
  'no se borra un ingreso generado por Ventas del día', 'Ventas del día');
select t_falla($$insert into movimientos_caja (empresa_id, fecha, tipo, medio, monto_centavos, origen) values ('11111111-1111-1111-1111-111111111111', current_date, 'ingreso', 'efectivo', 100, 'ventas_dia')$$,
  'un cliente no puede fabricar un movimiento con ese origen', 'permission denied');
select t_falla($$insert into ventas_diarias (empresa_id, fecha, total_centavos) values ('11111111-1111-1111-1111-111111111111', current_date, 100)$$,
  'las tablas no se escriben por la API', 'permission denied');

-- ---- Anulación ----
select t_falla($$select anular_ventas_dia((select id from ventas_diarias where estado = 'vigente' limit 1), 'x')$$, 'la anulación pide motivo', 'motivo');
select t_falla($$select anular_ventas_dia('00000000-0000-0000-0000-000000000000', 'carga equivocada')$$, 'carga inexistente', 'inexistente');
select anular_ventas_dia(:'d2', 'cargué el día equivocado');
select t_ok((select estado from ventas_diarias where id = :'d2') = 'anulado' and (select count(*) from movimientos_caja where ventas_dia_id = :'d2' and activo) = 0,
  'anular da de baja la carga y su ingreso de caja');
select t_falla($$select anular_ventas_dia((select id from ventas_diarias where estado = 'anulado' limit 1), 'otra vez')$$, 'no se anula dos veces', 'anulada');
select t_login('audA');
select t_falla($$select anular_ventas_dia((select id from ventas_diarias where estado = 'vigente' limit 1), 'no debería poder')$$, 'AUDITOR no anula', 'Sin permiso');

-- ---- Lectura por rol y aislamiento entre empresas ----
select t_login('audA');
select t_ok((select count(*) from ventas_diarias) = 4, 'AUDITOR lee las cargas (solo lectura)');
select t_login('cocA');
select t_ok((select count(*) from ventas_diarias) = 0, 'COCINA no ve las cargas');
select t_login('cajA');
select t_ok((select count(*) from ventas_diarias) = 0, 'CAJERO no ve las cargas');
select t_login('admB');
select t_ok((select count(*) from ventas_diarias) = 0, 'otra empresa no ve mis cargas');
select t_ok((select count(*) from v_ventas_por_dia_total) = 0, 'ni en las vistas unificadas');

-- ---- Vistas unificadas ----
select t_login('gerA');
select t_ok((select ingreso_centavos from v_ventas_por_dia_total where fecha_operativa = current_date - 5) = 20000 + 7000, 'el día suma los dos canales vigentes (la anulada no cuenta)');
select t_ok((select manual_centavos from v_ventas_por_dia_total where fecha_operativa = current_date - 5) = 27000, 'se informa cuánto de ese día es carga manual');
select t_ok((select pedidos from v_ventas_por_dia_total where fecha_operativa = current_date - 5) = 0, 'sin pedidos de mostrador');
-- Carga 'Local' vigente: 1 hamburguesa (lista 12000 hoy, pero congelada a 10000 al cargar la anterior; esta se cargó DESPUÉS del aumento).
select t_ok((select productos_netos_centavos from v_ventas_por_dia_total where fecha_operativa = current_date - 5) = 12000,
  'base del CMV: lo cobrado topeado por la lista de los platos cargados (el canal sin platos no aporta base)');
select t_ok((select costo_centavos from v_ventas_por_dia_total where fecha_operativa = current_date - 5) = :c_ham,
  'costo del día = costo de los platos cargados; el canal sin platos no baja el CMV artificialmente');
select t_ok((select unidades from v_ventas_por_plato_total where fecha_operativa = current_date - 5 and receta_id = 'f1000000-0000-0000-0000-0000000000a1') = 1,
  'mix por plato: solo la carga vigente');
select t_ok((select count(*) from v_ventas_por_dia_total where fecha_operativa = current_date - 4) = 0, 'una carga anulada no aparece en los reportes');

-- ---- El mostrador y la carga manual no se pisan ----
reset role;
update empresas set modulos = '{admin,costos,carta,ventas,ventas_resumen}' where id = '11111111-1111-1111-1111-111111111111';
set role authenticated;
select t_login('cajA');
select abrir_turno(0) as t1 \gset
reset role;
update turnos_caja set fecha_operativa = current_date - 2 where id = :'t1';
set role authenticated;
select t_login('cajA');
select crear_pedido(:'t1', '{}', '[{"receta_id":"f1000000-0000-0000-0000-0000000000a1","cantidad":1}]',
  '[{"medio":"efectivo","monto_centavos":12000}]', null);
select t_login('gerA');
select t_falla($$select guardar_ventas_dia(current_date - 2, 'Local', '[{"medio":"efectivo","monto_centavos":5000}]')$$,
  'un día con pedidos del mostrador no se carga a mano (doble conteo)', 'mostrador');
select guardar_ventas_dia(current_date - 1, 'Local', '[{"medio":"efectivo","monto_centavos":5000}]');
select t_ok((select count(*) from v_ventas_por_dia_total where fecha_operativa in (current_date - 2, current_date - 1)) = 2,
  'mostrador y carga manual conviven en días distintos');
select t_ok((select pedidos from v_ventas_por_dia_total where fecha_operativa = current_date - 2) = 1, 'el día del mostrador sigue contando sus pedidos');

reset role;
rollback;
