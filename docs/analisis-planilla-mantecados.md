# Análisis de la planilla de Mantecados vs. el SaaS

> Fuente: `Libro 1.xlsx` (37 hojas, sep-2025 → dic-2026). Se leyeron valores **y fórmulas** de todas las hojas.
> Se comparó contra el código del repo (esquema SQL, `js/core/*`, importador, módulos).
> Alcance: qué maneja el negocio en la planilla, si cada cosa tiene lugar en el SaaS, y qué conviene mejorar.

## 1. Qué hay en la planilla

| Hoja(s) | Qué es | Tamaño |
|---|---|---|
| `Costos` | Lista de insumos: cantidad de compra, unidad, precio y **precio unitario** (=precio/cantidad) | 74 filas |
| `Costo salsas` | Preparaciones (sazón p/papas, ketchup spicy, so fresh, manteca de hierbas, salsa cheeseburger, alioli…) con **rendimiento** y costo por gramo | ~10 preparaciones |
| `C vble hamburgesas` | **Receta de cada plato** (carne 220 g, pan, papas 200 g, bolsas, sticker, salsas…), costo, precio y margen. Variantes: simple/doble/triple, ediciones limitadas, promos, **versión PedidosYa** de cada plato | ~30 recetas/variantes |
| `Hoja1` | Costos de burgers, **inversión inicial** (maquinaria, puesta en pie, preparativos de apertura, publicidad) | — |
| `CAJA <mes>` (16 hojas) | Venta total del día + **unidades vendidas por producto** (cheeseburger, spicy, so fresh, maleducada, combos, PedidosYa, bebidas) y margen unitario al pie | ~$132 M acumulados, 15 meses |
| `GASTOS <mes>` (16 hojas) | Gastos agrupados por **proveedor/rubro** (distribuidor, carne, pan, condimentos, extras, limpieza, materia prima, equipamiento, aceite, redes, contabilidad, sueldos/retiros) | ~$4,6 M a $9,8 M por mes |
| `GANANCIAS` | Por mes: unidades × margen por producto; y **cierre semanal** (ventas de la semana vs. ganancia de la semana); reparto de ganancia entre socios | — |
| `SEPTIEMBRE`, `Hoja2` | Compras de materia prima del primer mes y borrador de gastos | — |

Datos de calidad: **no hay errores de fórmula** (`#REF!`, `#DIV/0!`). Sí hay duplicados en `Costos` (sal, cebolla morada, ketchup, alioli mostaza, agua), unidades escritas de varias formas y precios/ganancias unitarios **escritos a mano** al pie de cada hoja de caja (se desactualizan con la inflación).

## 2. Matriz de compatibilidad

Leyenda: ✅ cubierto · 🟡 cubierto con ajustes · ❌ no existe hoy.

| # | Lo que hace la planilla | En el SaaS | Estado |
|---|---|---|---|
| 1 | Lista de insumos con precio por presentación y costo unitario | Módulo **Insumos** (unidad base, presentación, factor de corrección, historial de precios) + importador Excel | 🟡 ver §3.1 |
| 2 | Preparaciones/salsas con rendimiento | **Recetas tipo `preparacion`** con rendimiento y sub-recetas | ✅ |
| 3 | Receta de cada plato, costo y margen | **Recetas tipo `plato`**: food cost %, margen, precio sugerido | ✅ (carga manual, ver #4) |
| 4 | Cargar ~40 recetas de una vez | Importador Excel solo cubre **proveedores, insumos y gastos fijos** | ❌ |
| 5 | Costo con IVA incluido (monotributista: el IVA es costo) | El costeo **siempre suma el IVA** (`costeo.js`); el toggle `costea_con_iva` no hace nada pero el cálculo ya es el que necesita | ✅ (limpiar el toggle) |
| 6 | Variantes simple/doble/triple, medallón extra, combos con papas y bebida | Adicionales (`es_adicional`) y `pedido_items.item_padre_id` | ✅ |
| 7 | Venta diaria: total del día + unidades por producto | **Ventas (mostrador)**: pedido a pedido, turno/cierre de caja, `hora_corte_dia` (cierra de madrugada), reportes por plato/día/hora | ✅ y más (ticket promedio, horas pico, efectivo esperado) |
| 8 | Medio de pago | efectivo / transferencia / tarjeta / QR / otro | ✅ (la planilla ni lo registra) |
| 9 | **PedidosYa**: precio distinto, comisión (~23 % + IVA 21 % sobre la comisión), descuentos que paga el local | No hay **canal de venta**, ni comisión, ni precio por canal. Hoy habría que duplicar cada receta "…PEYA" como hace la planilla | ❌ **mayor brecha** |
| 10 | Historial de 15 meses de ventas | No hay importador de ventas/caja históricas | ❌ |
| 11 | Compras a proveedores fijos (carne, pan, distribuidor) con pagos parciales ("Pagamos 186200") | Facturas + Pagos con imputación FIFO/manual + cuenta corriente + Agenda | ✅ — pero ver #12 |
| 12 | Compras **sin factura** (remito, ticket, "10 kg 1/10 → $100.000", verdulería) | `facturas.tipo_comprobante` solo admite A/B/C | 🟡 se puede cargar como egreso de caja, pero no actualiza precio de insumos ni cuenta corriente |
| 13 | Gastos fijos (alquiler, luz/gas, contabilidad, redes, aceite…) y "gasto fijo mensual" | **Gastos fijos** + Tablero de reparto (punto de equilibrio, sobres) | ✅ |
| 14 | Sueldos/pagos por quincena a empleados | **RRHH**: empleados, sueldos mensual/por hora, vacaciones, documentos | ✅ |
| 15 | Retiros y reparto de ganancia entre socios, "caja chica" | Reparto de ingresos es de *gastos*; no hay socios ni retiros | ❌ |
| 16 | **Inversión inicial** (maquinaria $2,4 M, obra $1,2 M, apertura $1,8 M) y equipamiento mensual mezclado con gastos | No hay inversiones/CAPEX ni recupero de inversión; "Equipamiento" contaminaría la ganancia operativa | ❌ |
| 17 | Ganancia por mes = unidades × margen **escrito a mano** | **Ventas reales**: CMV teórico real por plato con costo del momento | ✅ mejor |
| 18 | Cierre semanal "Lunes 12: ventas / ganancia" | Hay reportes por día y por hora; no un resumen semanal operativo (ventas − compras − gastos) | 🟡 a verificar/armar |
| 19 | Promos (San Valentín, 2 Maleducadas, sampler, ediciones limitadas) | Recetas activas/inactivas + descuento por pedido | 🟡 falta "promo/combo" con vigencia |
| 20 | Eventos del negocio con sueldo extra diario (columnas por empleado dentro de la caja) | RRHH, pero no pago por turno trabajado | 🟡 consultar con ellos qué es |

### 2.1 Respuesta corta para la reunión

> **Sí: todo lo que hoy llevan en la planilla tiene lugar en el SaaS, y varias cosas quedan mejor** (costos que se
> actualizan solos, caja con cierre de turno, rentabilidad real por plato, deudas a proveedores).
> **Hay cuatro cosas que hoy no resuelve y que conviene tener antes de cerrar:** PedidosYa (comisión y precio por canal),
> importación inicial (recetas e historial), inversiones, y compras sin factura. Todas son acotadas.

## 3. Detalle de lo "con ajustes"

### 3.1 Importar `Costos` al módulo Insumos
Se corrió una simulación de la hoja `Costos` contra las reglas del importador (`js/core/importacion.js`):

- **56 de 74 filas** entran sin tocar nada de datos.
- **18 filas** no entran tal cual:
  - unidad `uni` (pan, cheddar, bolsas, papel térmico, sticker, ajo) → el importador acepta `un`, `u`, `unidad`, **no `uni`**;
  - unidades `atados`, `cabezas` (hierbas, ajo asado) → no existen;
  - filas sin unidad (pickles, zanahoria, polvo picante, cebolla e3) o sin precio/cantidad (ketchup, agua, sésamo);
- Los **encabezados** (`ing`, `cat`, `un med`, `prcio`) no se reconocen: el importador pide `Nombre`, `Cantidad`, `Unidad`, `Precio`.
- 5 nombres duplicados: el importador los detecta por nombre.

Mejora (genérica, no a medida de un cliente): sumar `uni`, `atado(s)`, `cabeza(s)`, `paquete` como alias de `un`, y alias de encabezado `ingrediente`, `cant`, `un med`, `precio unitario`; y que la **vista previa** del importador permita corregir la fila en pantalla antes de confirmar.

### 3.2 Compras sin factura
Una parte grande de `GASTOS` son compras informales (carne por kilo, pan por unidad, verdulería, "rama"). Hoy se pueden anotar como egreso en el Flujo de caja, pero así **no actualizan el costo del insumo ni la cuenta corriente** del proveedor.

## 4. Mejoras propuestas (priorizadas)

Orden por impacto en la venta a Mantecados y esfuerzo.

| Prioridad | Mejora | Por qué | Esfuerzo |
|---|---|---|---|
| **P1** | **Canales de venta + comisión** (`mostrador`, `pedidosya`, `web`…): precio por canal, % de comisión (+IVA sobre comisión) y descuentos a cargo del local; el pedido guarda el canal. Reportes: rentabilidad por canal | En nov-26 la línea más vendida es "SF simple PEYA" (135 u.) y la planilla ya mantiene una receta duplicada por plato solo para calcular esto. Mide cuánto deja realmente cada venta por app | Medio |
| **P1** | **Importar recetas desde Excel** (plato, ingredientes, cantidades, unidad, precio de venta) | Sin esto cargar ~40 recetas a mano es el mayor freno al alta; es lo primero que hace un cliente nuevo | Medio |
| **P1** | **Alias y vista previa editable en el importador** (§3.1) | Que la planilla del cliente entre "tal cual" es la mejor demo | Bajo |
| **P2** | **Importar histórico de caja diaria** (fecha + total + opcional unidades por producto) como ingresos de Flujo de caja / ventas históricas | Que el tablero muestre 15 meses de historia desde el día 1 | Medio |
| **P2** | **Compra rápida / comprobante tipo "remito/ticket/sin factura"** que actualice precio de insumo e impute a proveedor | Refleja cómo compra una hamburguesería real | Medio |
| **P2** | **Inversiones (CAPEX) y recupero**: separar equipamiento/obra de gastos operativos; mostrar meses para recuperar | Hoy la planilla mezcla "Equipamiento" en el gasto mensual y distorsiona la ganancia | Medio |
| **P3** | **Socios y retiros**: distribución de la ganancia, caja chica | Hoy lo resuelven en la hoja `GANANCIAS` | Medio |
| **P3** | **Resumen semanal** (ventas − costo de mercadería − gastos del período) | Es su ritual de los lunes | Bajo |
| **P3** | **Promos/combos con vigencia** | San Valentín, 2×Maleducada, ediciones limitadas | Medio |
| **P4** | Limpiar toggle `costea_con_iva` (no hace nada, confunde) y usar `merma` en recetas (`porcentaje_merma` existe y no se usa) | Deuda técnica ya anotada en `docs/plan-ventas-reparto.md` (H11, H12) | Bajo |

## 5. Siguientes pasos sugeridos

1. Armar un **dry-run de importación** con la hoja `Costos` ya normalizada (script en `scratchpad`, sin tocar producción) y mostrarlo en la demo.
2. Implementar P1 en este orden: alias del importador → importar recetas → canales de venta.
3. Preguntas a Mantecados antes de la demo: ¿qué son los montos por persona dentro de la caja diaria (extras por turno)? ¿cómo registran hoy el pago de PedidosYa (neto de comisión o bruto)? ¿quieren separar la inversión del gasto mensual?
