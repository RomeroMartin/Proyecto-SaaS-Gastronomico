# SaaS Gastronómico — Back-office de compras, costos y rentabilidad

Aplicación web **100 % frontend** (HTML + CSS + JavaScript vanilla, módulos ES)
sobre **Supabase** (PostgreSQL + Auth + RLS). Es un **SaaS multi-empresa** de
gestión administrativa para gastronomía: proveedores y cuentas por pagar,
insumos y costos técnicos, recetas y rentabilidad, agenda de pagos y tablero.

> Es una app **informativa de gestión**: no mueve dinero real ni emite
> comprobantes fiscales.

---

> 📖 **Manual de uso** (cómo operar cada pantalla): [`docs/manual.md`](docs/manual.md).
>
> 🗺️ **Hoja de ruta** (base segura, Ventas, Rentabilidad real y Reparto de ingresos):
> [`docs/plan-ventas-reparto.md`](docs/plan-ventas-reparto.md).

## Módulos

- **Inicio · Tablero** — resumen: deuda, vencimientos, flujo de caja, peores food cost, alertas.
- **Compras · Proveedores** — padrón con KPIs, filtros, ficha de cuenta corriente y export a Excel.
- **Compras · Facturas** — carga con desglose neto/IVA/percepciones (cálculo bidireccional).
- **Compras · Pagos** — imputación FIFO/manual y anulación por contraasiento.
- **Caja · Agenda de pagos** — planificación del flujo de caja (efectivo vs. en cuenta).
- **Costos · Insumos** — unidad base normalizada, factor de corrección, historial de precios.
- **Rentabilidad · Recetas y costos** — recetas y sub-recetas, food cost %, margen y precio sugerido.
- **Ventas · Ventas del día** — carga manual de ventas por día y canal (medios de cobro + unidades por plato «Se vende»), para negocios que cobran con otro sistema.
- **Recursos Humanos** — empleados, legajo, historial de sueldos, ausencias/vacaciones y documentación con vencimientos. Ver [`docs/modulo-rrhh.md`](docs/modulo-rrhh.md).

---

## Arquitectura

```
├── index.html               ← app (SPA con menú lateral)
├── js/
│   ├── config/supabase.js    ← cliente Supabase (URL + publishable key)
│   ├── core/                 ← lógica pura y testeable (no conoce la DB ni el DOM)
│   │   ├── dinero.js · unidades.js · fiscal.js · costeo.js · rubros.js
│   ├── saas/
│   │   ├── auth.js           ← login / sesión / perfil
│   │   ├── data/             ← repos Supabase (uno por tabla) + RPC
│   │   └── ui/               ← una pantalla por módulo + shell + helpers
│   └── export/excel.js       ← exportación a .xlsx (SheetJS)
├── supabase/                 ← scripts SQL (esquema, funciones, tablas, bootstrap)
└── test/                     ← tests del núcleo (node --test)
```

**Separación de responsabilidades:** `core/` no conoce Supabase ni el DOM;
`data/` no conoce el DOM; `ui/` no calcula. La integridad de saldos vive en
**funciones RPC** de la base (no se puede escribir un saldo desde el cliente),
y el aislamiento entre empresas lo garantiza **Row Level Security (RLS)**.

---

## Reglas de negocio (núcleo)

1. Toda magnitud física se guarda en **unidad base** (`g`/`ml`/`un`).
2. El dinero se guarda como **entero en centavos** (`BIGINT`).
3. Los movimientos contables **no se editan: se anulan** (contraasiento).
4. Operaciones multi-tabla en **transacción** (RPC en PostgreSQL).
5. **Nada se borra físicamente** (soft delete `activo`).

---

## Puesta en marcha

### 1. Crear el proyecto Supabase (una vez)

Ver el paso a paso en [`docs/plan-migracion-supabase.md`](docs/plan-migracion-supabase.md).
En resumen:

1. Crear proyecto en [supabase.com](https://supabase.com) (plan Free).
2. **Authentication → Providers**: habilitar Email.
3. **SQL Editor**: ejecutar en orden los scripts de `supabase/`:
   `schema.sql` → `functions.sql` → `catalogos.sql` → `pagos_programados.sql`.
   Para el módulo de RRHH, ejecutar además `rrhh.sql` (ver [`docs/modulo-rrhh.md`](docs/modulo-rrhh.md)).
4. Crear el primer usuario (Authentication → Users) y correr `bootstrap.sql`
   (con tu email y el nombre de tu empresa) para quedar como ADMIN.
5. Pegar **Project URL** y **publishable key** en `js/config/supabase.js`.

> **Fase 0 (base segura)** — después de todo lo anterior, ejecutar UNA vez
> `supabase/f0_aplicar_todo.sql` (roles y permisos por rol, auditoría, usuarios,
> zona horaria, integridad de pagos, costeo en la base y RPC atómicas). Es
> idempotente. **Orden de salida: primero el SQL, después el merge a `main`**
> (cada merge publica el sitio en GitHub Pages). Los tests corren solos en CI
> (`.github/workflows/tests.yml`) o con `npm test` y `bash supabase/tests/run.sh`.

> **Fase 1 (módulos por empresa)** — después de la Fase 0, ejecutar UNA vez
> `supabase/f1_modulos_empresa.sql`. Las empresas existentes siguen con
> Administrativo, Costos, Rentabilidad de carta y RRHH. Los módulos los activa
> el dueño del producto desde el SQL Editor (el cliente no puede):
> `update empresas set modulos = '{admin,costos,carta,rrhh,ventas}' where nombre = 'Mi cliente';`
> (ventas requiere carta y admin; reparto requiere admin).

> **Fase 2 (Ventas de mostrador) — base de datos** — después de la Fase 1, ejecutar
> UNA vez `supabase/f2_aplicar_todo.sql` (idempotente). No cambia nada de lo que ya
> usás: agrega tablas y funciones nuevas, y hace que "borrar" un movimiento del
> Flujo de caja sea una baja lógica. Las pantallas (Mostrador, Historial, Configuración) están en la entrega 2/2: no requieren más SQL.
> El módulo `ventas` se activa por empresa (ver Fase 1).

> **Fase 3 (Ventas reales)** — después de la Fase 2, ejecutar UNA vez `supabase/f3_ventas_reportes.sql`
> (idempotente; solo agrega vistas y funciones de lectura). Agrega **Rentabilidad de carta → Ventas reales**
> para empresas con el módulo Ventas.

> **Fase 4 (Reparto de ingresos)** — después de la Fase 3, ejecutar UNA vez `supabase/f4_reparto.sql`
> (idempotente). Agrega gastos fijos, parámetros del tablero y el cálculo de sueldos desde RRHH (solo agregados).
> El módulo `reparto` se activa por empresa desde el SQL Editor (solo el dueño del producto) y solo lo ve el ADMIN.

> **Fase 5 (Importación desde Excel)** — después de la Fase 4, ejecutar UNA vez `supabase/f5_importacion.sql`
> (idempotente). Agrega las RPC `importar_proveedores`, `importar_insumos` e `importar_gastos_fijos` (todo o nada, en una
> transacción) que usa el botón **Importar desde Excel** de Proveedores, Insumos y Gastos fijos.

> **Fase 6 (Ventas del día)** — después de la Fase 5, ejecutar UNA vez `supabase/f6_ventas_diarias.sql`
> (idempotente). Agrega el módulo `ventas_resumen` (carga manual de ventas por día y canal, sin mostrador), que genera los
> ingresos de caja y alimenta *Ventas reales*. Se activa por empresa desde el SQL Editor (solo el dueño del producto):
> `update empresas set modulos = '{admin,costos,carta,rrhh,ventas_resumen}' where nombre = 'Mi cliente';`
> **Orden de salida:** primero correr el SQL en Supabase y recién después mergear (cada merge a `main` publica).

> **Menú por temas:** el menú lateral se agrupa por tema (Compras, Costos y carta, Ventas, Finanzas, Equipo, Ajustes) en
> lugar de por módulo. Los módulos siguen decidiendo qué pantallas aparecen; la estructura vive en `js/core/menu.js`.

> **¿Ya tenías el proyecto corriendo antes de esta versión?** Además de lo de
> arriba, corré una vez `supabase/migracion_impuesto_interno.sql` (agrega el
> campo de impuesto interno / otros impuestos no recuperables a Facturas) y
> `supabase/migracion_anular_factura.sql` (permite anular una factura mal
> cargada, en vez de editarla) `supabase/migracion_editar_factura.sql` (editar facturas y validar fechas),
> `supabase/migracion_fecha_alta.sql` (fecha de alta de empleados, RRHH),
> `supabase/migracion_unidad_uso.sql` (unidad de uso de los insumos: costos y
> recetas en oz/cc/ml…) y `supabase/migracion_razon_social.sql` (agrega
> la **razón social** del proveedor; el campo "nombre" pasa a ser el nombre de fantasía).

### 2. Correr los tests del núcleo

```bash
npm test
```

### 3. Probar localmente

Al usar módulos ES nativos, servila por HTTP (no `file://`):

```bash
npx serve .        # o: python3 -m http.server 8080
```

Abrí `http://localhost:8080/` (o `index.html` con Live Server).

### 4. Desplegar

Es un sitio estático: se publica en Cloudflare Pages, Netlify, Vercel o
GitHub Pages. Recordá agregar la URL pública en Supabase →
**Authentication → URL Configuration**.

---

## Roles

`ADMIN`, `GERENTE`, `COCINA`, `AUDITOR` (en la tabla `usuarios`). El gating de
la UI es de conveniencia; la barrera real son las políticas RLS.
