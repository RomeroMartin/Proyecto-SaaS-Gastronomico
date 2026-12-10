-- ============================================================================
-- SaaS Gastronómico — Fase 6: Ventas del día (carga manual, sin mostrador)
-- ----------------------------------------------------------------------------
-- Para un negocio que ya cobra con OTRO sistema (o en papel) y quiere llevar la
-- administración acá: carga, día por día, cuánto se cobró (por medio de cobro) y,
-- si quiere, cuántas unidades vendió de cada plato. No necesita el módulo Ventas
-- (mostrador) ni turnos ni pedidos.
--
-- Qué hace cada carga (RPC guardar_ventas_dia):
--   • guarda el día + canal (Local, PedidosYa…) con sus medios de cobro y sus platos;
--   • genera los ingresos 'Ventas' del Flujo de caja (uno por medio de cobro), así el
--     Tablero de reparto y la proyección funcionan igual que con un cierre de caja;
--   • congela precio y costo de cada plato AL DÍA de la carga (CMV teórico real).
-- Corregir un día = volver a guardarlo: la carga anterior queda ANULADA (no se borra ni
-- se edita) y sus ingresos de caja se dan de baja. Todo queda en `auditoria`.
--
-- Qué cambia:
--   • módulo nuevo `ventas_resumen` (requiere carta y admin; lo activa el dueño del producto);
--   • tablas ventas_diarias / ventas_diarias_medios / ventas_diarias_items (solo lectura
--     por API: se escribe únicamente por RPC);
--   • movimientos_caja: origen 'ventas_dia' + ventas_dia_id (no se editan ni se borran a mano);
--   • vistas v_ventas_por_dia_total / v_ventas_por_plato_total: mostrador + carga manual juntos,
--     para "Ventas reales" y el CMV del tablero de reparto.
--   • No se puede cargar a mano un día que ya tiene pedidos del mostrador (doble conteo).
--
-- Orden: después de f5_importacion.sql. Idempotente.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1) Módulo `ventas_resumen` (misma validación que f1_modulos_empresa.sql)
-- ---------------------------------------------------------------------------
alter table empresas drop constraint if exists empresas_modulos_check;
alter table empresas add constraint empresas_modulos_check
  check (modulos <@ array['admin','costos','carta','rrhh','ventas','ventas_resumen','reparto']::text[]);

create or replace function _trg_validar_modulos()
returns trigger language plpgsql set search_path = public as $$
declare v_validos text[] := array['admin','costos','carta','rrhh','ventas','ventas_resumen','reparto'];
        v_mal text[];
begin
  if new.modulos is null then
    raise exception 'La lista de módulos no puede ser nula.';
  end if;
  select coalesce(array_agg(distinct m), '{}') into v_mal
    from unnest(new.modulos) m where m is null or m <> all (v_validos);
  if array_length(v_mal, 1) > 0 then
    raise exception 'Módulo(s) desconocido(s): %. Válidos: %.', array_to_string(v_mal, ', '), array_to_string(v_validos, ', ');
  end if;
  -- Normaliza: sin repetidos y en el orden canónico.
  new.modulos := array(select m from unnest(v_validos) m where m = any (new.modulos));
  if array_length(new.modulos, 1) is null then
    raise exception 'La empresa debe tener al menos un módulo activo.';
  end if;
  if 'ventas' = any (new.modulos) and not ('carta' = any (new.modulos) and 'admin' = any (new.modulos)) then
    raise exception 'El módulo ventas requiere los módulos carta y admin.';
  end if;
  if 'ventas_resumen' = any (new.modulos) and not ('carta' = any (new.modulos) and 'admin' = any (new.modulos)) then
    raise exception 'El módulo ventas_resumen requiere los módulos carta y admin.';
  end if;
  if 'reparto' = any (new.modulos) and not 'admin' = any (new.modulos) then
    raise exception 'El módulo reparto requiere el módulo admin.';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2) Tablas (solo lectura por API; escribe únicamente la RPC)
-- ---------------------------------------------------------------------------
create table if not exists ventas_diarias (
  id                        uuid primary key default uuid_generate_v4(),
  empresa_id                uuid not null references empresas(id) on delete cascade,
  fecha                     date not null,                      -- día de negocio
  canal                     varchar(40) not null default 'Local',
  total_centavos            bigint not null check (total_centavos > 0),       -- lo cobrado (suma de los medios)
  productos_lista_centavos  bigint not null default 0 check (productos_lista_centavos >= 0), -- unidades × precio de carta
  costo_total_centavos      bigint not null default 0 check (costo_total_centavos >= 0),    -- unidades × costo de receta
  unidades                  int not null default 0 check (unidades >= 0),
  nota                      text,
  estado                    varchar(10) not null default 'vigente' check (estado in ('vigente', 'anulado')),
  motivo_anulacion          text,
  anulado_por               uuid,
  anulado_en                timestamptz,
  reemplaza_id              uuid references ventas_diarias(id) on delete restrict,
  creado_en                 timestamptz not null default now(),
  creado_por                uuid
);
-- Una sola carga VIGENTE por día y canal.
create unique index if not exists ux_ventas_diarias_vigente
  on ventas_diarias (empresa_id, fecha, lower(canal)) where estado = 'vigente';
create index if not exists ix_ventas_diarias_fecha on ventas_diarias (empresa_id, fecha);

create table if not exists ventas_diarias_medios (
  id              uuid primary key default uuid_generate_v4(),
  empresa_id      uuid not null references empresas(id) on delete cascade,
  ventas_dia_id   uuid not null references ventas_diarias(id) on delete cascade,
  medio           varchar(20) not null check (medio in ('efectivo','transferencia','tarjeta','qr','otro')),
  monto_centavos  bigint not null check (monto_centavos > 0),
  unique (ventas_dia_id, medio)
);

create table if not exists ventas_diarias_items (
  id                    uuid primary key default uuid_generate_v4(),
  empresa_id            uuid not null references empresas(id) on delete cascade,
  ventas_dia_id         uuid not null references ventas_diarias(id) on delete cascade,
  receta_id             uuid not null references recetas(id) on delete restrict,
  nombre_snapshot       varchar(255) not null,
  cantidad              int not null check (cantidad > 0),
  precio_unit_centavos  bigint not null check (precio_unit_centavos >= 0),
  costo_unit_centavos   bigint not null default 0 check (costo_unit_centavos >= 0),
  unique (ventas_dia_id, receta_id)
);
create index if not exists ix_vd_items_receta on ventas_diarias_items (empresa_id, receta_id);

do $$
declare t text;
begin
  foreach t in array array['ventas_diarias', 'ventas_diarias_medios', 'ventas_diarias_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists leer on %I', t);
    execute format('revoke insert, update, delete on %I from authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format($p$create policy leer on %I for select to authenticated
      using (empresa_id = mi_empresa() and rol_en('ADMIN', 'GERENTE', 'AUDITOR'))$p$, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3) Flujo de caja: origen 'ventas_dia' (como el cierre de turno: no se edita ni se borra a mano)
-- ---------------------------------------------------------------------------
alter table movimientos_caja add column if not exists ventas_dia_id uuid references ventas_diarias(id) on delete restrict;
alter table movimientos_caja drop constraint if exists movimientos_caja_origen_check;
alter table movimientos_caja add constraint movimientos_caja_origen_check
  check (origen in ('manual', 'cierre_turno', 'turno', 'ventas_dia'));
create unique index if not exists ux_movcaja_ventas_dia
  on movimientos_caja (ventas_dia_id, medio) where origen = 'ventas_dia' and activo;
create index if not exists ix_movcaja_ventas_dia on movimientos_caja (ventas_dia_id) where ventas_dia_id is not null;

-- Los mensajes de los triggers de f2_caja_ventas.sql hablan del cierre de caja; para estos
-- movimientos la acción correcta es corregir la carga desde Ventas del día.
create or replace function _trg_movcaja_manual()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Las RPC de turnos y de ventas del día habilitan el cambio con app.permite_mov.
  if old.origen <> 'manual' and coalesce(current_setting('app.permite_mov', true), '') <> '1' then
    if old.origen = 'ventas_dia' then
      raise exception 'Este movimiento lo generó una carga de Ventas del día y no se edita: corregí o anulá esa carga.';
    end if;
    raise exception 'Este movimiento lo generó el cierre de caja y no se edita: reabrí el turno para corregirlo.';
  end if;
  return new;
end;
$$;

create or replace function _trg_movcaja_baja()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.origen = 'ventas_dia' then
    raise exception 'Este movimiento lo generó una carga de Ventas del día y no se borra: corregí o anulá esa carga.';
  end if;
  if old.origen <> 'manual' then
    raise exception 'Este movimiento lo generó el cierre de caja y no se borra: reabrí el turno para corregirlo.';
  end if;
  update movimientos_caja set activo = false where id = old.id;
  perform auditar('baja_movimiento_caja', 'movimientos_caja', old.id,
    jsonb_build_object('tipo', old.tipo, 'medio', old.medio, 'monto_centavos', old.monto_centavos, 'fecha', old.fecha),
    jsonb_build_object('activo', false));
  return null;   -- no se borra la fila
end;
$$;
revoke all on function _trg_movcaja_baja() from public, authenticated;

-- ---------------------------------------------------------------------------
-- 4) RPC
-- ---------------------------------------------------------------------------
create or replace function _ventas_resumen_empresa(p_roles text[] default array['ADMIN','GERENTE'])
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_empresa uuid := mi_empresa();
begin
  if v_empresa is null then raise exception 'Usuario sin empresa.'; end if;
  if not rol_en(variadic p_roles) then
    raise exception 'Sin permiso: tu rol no puede realizar esta operación.';
  end if;
  if not modulo_activo('ventas_resumen') then
    raise exception 'El módulo Ventas del día no está activo en tu plan.';
  end if;
  return v_empresa;
end;
$$;
revoke all on function _ventas_resumen_empresa(text[]) from public, authenticated;

-- Platos que se pueden cargar: los marcados "Se vende" en la receta (sin costos ni márgenes).
create or replace function carta_ventas_dia()
returns table (id uuid, nombre varchar, precio_centavos bigint, categoria_venta varchar, orden_venta int, es_adicional boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_empresa uuid;
begin
  v_empresa := _ventas_resumen_empresa();
  return query
    select r.id, r.nombre, r.precio_venta_publico_centavos, r.categoria_venta, r.orden_venta, r.es_adicional
      from recetas r
     where r.empresa_id = v_empresa and r.vende_en_mostrador and r.activo and r.tipo = 'plato'
     order by r.es_adicional, coalesce(r.categoria_venta, ''), r.orden_venta, r.nombre;
end;
$$;
grant execute on function carta_ventas_dia() to authenticated;

-- ---------------------------------------------------------------------------
-- guardar_ventas_dia(fecha, canal, medios, items, nota)
--   p_medios: [{"medio":"efectivo","monto_centavos":120000}, …]   (al menos uno; suman el total cobrado)
--   p_items : [{"receta_id":"…","cantidad":12}, …]                (opcional)
-- Si ya había una carga vigente de ese día y canal, la anula y la reemplaza.
-- ---------------------------------------------------------------------------
create or replace function guardar_ventas_dia(
  p_fecha date, p_canal text, p_medios jsonb, p_items jsonb default '[]'::jsonb, p_nota text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_empresa uuid; v_hoy date; v_canal text; v_total bigint := 0; v_lista bigint := 0; v_costo bigint := 0; v_uni int := 0;
  v_prev ventas_diarias; v_id uuid; v_m jsonb; v_i jsonb; v_medio text; v_monto bigint; v_rec recetas; v_cant int; v_cu bigint;
  v_vistos text[] := '{}'; v_recs uuid[] := '{}'; v_reemplaza boolean := false;
begin
  v_empresa := _ventas_resumen_empresa();
  v_hoy := hoy_empresa();
  if p_fecha is null then raise exception 'Indicá la fecha.'; end if;
  if p_fecha > v_hoy then raise exception 'La fecha no puede ser futura.'; end if;
  if p_fecha < v_hoy - 3660 then raise exception 'La fecha es demasiado antigua.'; end if;
  v_canal := btrim(coalesce(p_canal, ''));
  if v_canal = '' then v_canal := 'Local'; end if;
  if length(v_canal) > 40 then raise exception 'El nombre del canal es demasiado largo (máx. 40).'; end if;
  if length(coalesce(p_nota, '')) > 500 then raise exception 'La nota es demasiado larga (máx. 500).'; end if;
  if p_medios is null or jsonb_typeof(p_medios) <> 'array' or jsonb_array_length(p_medios) = 0 then
    raise exception 'Indicá cuánto se cobró (al menos un medio de cobro).';
  end if;
  if p_items is null then p_items := '[]'::jsonb; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'La lista de platos es inválida.'; end if;
  if jsonb_array_length(p_items) > 300 or jsonb_array_length(p_medios) > 10 then raise exception 'Demasiadas líneas.'; end if;

  -- Un día con pedidos del mostrador ya está contado: cargarlo a mano lo duplicaría.
  if exists (select 1 from pedidos p join turnos_caja t on t.id = p.turno_id
              where t.empresa_id = v_empresa and t.fecha_operativa = p_fecha and p.estado <> 'anulado') then
    raise exception 'Ese día ya tiene ventas del mostrador: no se cargan a mano para no contarlas dos veces.';
  end if;

  -- Serializa cargas simultáneas del mismo día y canal.
  perform pg_advisory_xact_lock(hashtextextended(v_empresa::text || p_fecha::text || lower(v_canal), 0));

  -- Validación completa ANTES de escribir.
  for v_m in select * from jsonb_array_elements(p_medios) loop
    v_medio := lower(btrim(coalesce(v_m ->> 'medio', '')));
    if v_medio not in ('efectivo', 'transferencia', 'tarjeta', 'qr', 'otro') then
      raise exception 'Medio de cobro inválido: %.', coalesce(nullif(v_medio, ''), '(vacío)');
    end if;
    if v_medio = any (v_vistos) then raise exception 'El medio de cobro "%" está repetido.', v_medio; end if;
    if (v_m ->> 'monto_centavos') is null or (v_m ->> 'monto_centavos') !~ '^[0-9]{1,13}$' or (v_m ->> 'monto_centavos')::bigint <= 0 then
      raise exception 'El monto de % es inválido.', v_medio;
    end if;
    v_vistos := v_vistos || v_medio;
    v_total := v_total + (v_m ->> 'monto_centavos')::bigint;
  end loop;
  if v_total <= 0 then raise exception 'El total cobrado tiene que ser mayor a cero.'; end if;

  for v_i in select * from jsonb_array_elements(p_items) loop
    if (v_i ->> 'receta_id') is null or (v_i ->> 'receta_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Hay un plato inválido en la carga.';
    end if;
    if (v_i ->> 'cantidad') is null or (v_i ->> 'cantidad') !~ '^[0-9]{1,6}$' or (v_i ->> 'cantidad')::int < 1 then
      raise exception 'Cantidad inválida.';
    end if;
    if (v_i ->> 'receta_id')::uuid = any (v_recs) then raise exception 'Un plato está repetido en la carga.'; end if;
    select * into v_rec from recetas where id = (v_i ->> 'receta_id')::uuid and empresa_id = v_empresa and tipo = 'plato';
    if not found then raise exception 'Hay un plato que no existe o no es un plato.'; end if;
    v_recs := v_recs || v_rec.id;
  end loop;

  -- Si había una carga vigente de ese día y canal, se anula (y sus ingresos de caja se dan de baja).
  select * into v_prev from ventas_diarias
   where empresa_id = v_empresa and fecha = p_fecha and lower(canal) = lower(v_canal) and estado = 'vigente' for update;
  if found then
    v_reemplaza := true;
    perform set_config('app.permite_mov', '1', true);
    update movimientos_caja set activo = false where ventas_dia_id = v_prev.id and activo;
    perform set_config('app.permite_mov', '', true);
    update ventas_diarias set estado = 'anulado', motivo_anulacion = 'Reemplazada por una corrección',
           anulado_por = auth.uid(), anulado_en = now() where id = v_prev.id;
  end if;

  insert into ventas_diarias (empresa_id, fecha, canal, total_centavos, nota, reemplaza_id, creado_por)
  values (v_empresa, p_fecha, v_canal, v_total, nullif(btrim(coalesce(p_nota, '')), ''),
          case when v_reemplaza then v_prev.id end, auth.uid())
  returning id into v_id;

  for v_m in select * from jsonb_array_elements(p_medios) loop
    insert into ventas_diarias_medios (empresa_id, ventas_dia_id, medio, monto_centavos)
    values (v_empresa, v_id, lower(btrim(v_m ->> 'medio')), (v_m ->> 'monto_centavos')::bigint);
  end loop;

  for v_i in select * from jsonb_array_elements(p_items) loop
    select * into v_rec from recetas where id = (v_i ->> 'receta_id')::uuid and empresa_id = v_empresa;
    v_cant := (v_i ->> 'cantidad')::int;
    v_cu := round(_costo_receta(v_rec.id, '{}'::uuid[], 0));      -- costo de la receta AL DÍA de la carga
    insert into ventas_diarias_items (empresa_id, ventas_dia_id, receta_id, nombre_snapshot, cantidad, precio_unit_centavos, costo_unit_centavos)
    values (v_empresa, v_id, v_rec.id, v_rec.nombre, v_cant, v_rec.precio_venta_publico_centavos, v_cu);
    v_lista := v_lista + v_rec.precio_venta_publico_centavos * v_cant;
    v_costo := v_costo + v_cu * v_cant;
    v_uni := v_uni + v_cant;
  end loop;
  update ventas_diarias set productos_lista_centavos = v_lista, costo_total_centavos = v_costo, unidades = v_uni where id = v_id;

  -- Un ingreso 'Ventas' por medio de cobro en el Flujo de caja.
  insert into movimientos_caja (empresa_id, fecha, tipo, categoria, medio, monto_centavos, nota, creado_por, origen, ventas_dia_id)
  select v_empresa, p_fecha, 'ingreso', 'Ventas', m.medio, m.monto_centavos,
         'Ventas del día — ' || v_canal, auth.uid(), 'ventas_dia', v_id
    from ventas_diarias_medios m where m.ventas_dia_id = v_id;

  perform auditar('guardar_ventas_dia', 'ventas_diarias', v_id,
    case when v_reemplaza then jsonb_build_object('reemplaza', v_prev.id, 'total_centavos', v_prev.total_centavos) end,
    jsonb_build_object('fecha', p_fecha, 'canal', v_canal, 'total_centavos', v_total, 'unidades', v_uni));

  return jsonb_build_object('id', v_id, 'fecha', p_fecha, 'canal', v_canal, 'total_centavos', v_total,
    'productos_lista_centavos', v_lista, 'costo_total_centavos', v_costo, 'unidades', v_uni, 'reemplazo', v_reemplaza);
end;
$$;
grant execute on function guardar_ventas_dia(date, text, jsonb, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- anular_ventas_dia(id, motivo) — da de baja una carga y sus ingresos de caja.
-- ---------------------------------------------------------------------------
create or replace function anular_ventas_dia(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_empresa uuid; v ventas_diarias;
begin
  v_empresa := _ventas_resumen_empresa();
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Indicá el motivo de la anulación.'; end if;
  select * into v from ventas_diarias where id = p_id and empresa_id = v_empresa for update;
  if not found then raise exception 'Carga inexistente.'; end if;
  if v.estado = 'anulado' then raise exception 'La carga ya está anulada.'; end if;
  perform set_config('app.permite_mov', '1', true);
  update movimientos_caja set activo = false where ventas_dia_id = p_id and activo;
  perform set_config('app.permite_mov', '', true);
  update ventas_diarias set estado = 'anulado', motivo_anulacion = btrim(p_motivo), anulado_por = auth.uid(), anulado_en = now()
   where id = p_id;
  perform auditar('anular_ventas_dia', 'ventas_diarias', p_id,
    jsonb_build_object('fecha', v.fecha, 'canal', v.canal, 'total_centavos', v.total_centavos),
    jsonb_build_object('estado', 'anulado', 'motivo', btrim(p_motivo)));
end;
$$;
grant execute on function anular_ventas_dia(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Vistas unificadas: mostrador + carga manual (para Ventas reales y el CMV del tablero)
--    Un día cargado a mano suma sus platos con el costo congelado al cargarlo.
--    Base del CMV % de una carga: lo cobrado, topeado por el valor de lista de los platos
--    cargados (si solo se cargaron algunos platos, no se infla la base con lo que no se costeó).
--    Sin platos cargados no aporta costo ni base: no baja el CMV % artificialmente.
-- ---------------------------------------------------------------------------
create or replace view v_ventas_por_dia_total with (security_invoker = true) as
select empresa_id, fecha_operativa,
       sum(pedidos)::int                      as pedidos,
       sum(ingreso_centavos)::bigint          as ingreso_centavos,
       sum(productos_netos_centavos)::bigint  as productos_netos_centavos,
       sum(descuento_centavos)::bigint        as descuento_centavos,
       sum(envio_centavos)::bigint            as envio_centavos,
       sum(costo_centavos)::bigint            as costo_centavos,
       sum(anulados)::int                     as anulados,
       sum(monto_anulado_centavos)::bigint    as monto_anulado_centavos,
       sum(manual_centavos)::bigint           as manual_centavos
  from (
    select empresa_id, fecha_operativa, pedidos, ingreso_centavos, productos_netos_centavos, descuento_centavos,
           envio_centavos, costo_centavos, anulados, monto_anulado_centavos, 0::bigint as manual_centavos
      from v_ventas_por_dia
    union all
    select empresa_id, fecha, 0, total_centavos,
           case when productos_lista_centavos > 0 then least(total_centavos, productos_lista_centavos) else 0 end,
           case when productos_lista_centavos > total_centavos then productos_lista_centavos - total_centavos else 0 end,
           0,
           case when productos_lista_centavos > 0 then costo_total_centavos else 0 end,
           0, 0, total_centavos
      from ventas_diarias where estado = 'vigente'
  ) x
 group by empresa_id, fecha_operativa;

create or replace view v_ventas_por_plato_total with (security_invoker = true) as
select empresa_id, fecha_operativa, receta_id,
       max(nombre)                    as nombre,
       sum(unidades)::bigint          as unidades,
       sum(ingreso_centavos)::bigint  as ingreso_centavos,
       sum(costo_centavos)::bigint    as costo_centavos
  from (
    select empresa_id, fecha_operativa, receta_id, nombre, unidades, ingreso_centavos, costo_centavos
      from v_ventas_por_plato
    union all
    select d.empresa_id, d.fecha, i.receta_id, i.nombre_snapshot, i.cantidad::bigint,
           (i.cantidad * i.precio_unit_centavos)::bigint, (i.cantidad * i.costo_unit_centavos)::bigint
      from ventas_diarias_items i join ventas_diarias d on d.id = i.ventas_dia_id
     where d.estado = 'vigente'
  ) x
 group by empresa_id, fecha_operativa, receta_id;

grant select on v_ventas_por_dia_total, v_ventas_por_plato_total to authenticated;
