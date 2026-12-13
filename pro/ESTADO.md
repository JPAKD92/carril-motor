# Carril Motor PRO — estado del proyecto

Documento vivo para retomar el desarrollo sin perder contexto. Última actualización: 2026-12-13 (etapa 3).

## Qué es
Plataforma de alquiler de herramientas de motor para mecánicos. Portal de clientes (PWA, `pro/`, carril-pro.vercel.app) + admin dentro de la suite (`taller/src/pages/pro/`, grupo "Carril PRO"). Misma base Supabase (`wnsbsqmeszmwrugxjpvf`), tablas `pro_*` en `public`.

## Decisiones tomadas
- Solo clientes invitados por el admin (signup cerrado). Los clientes NO tienen fila en `profiles`: `is_staff()` = perfil admin/operator; `is_cliente()` = cuenta PRO activa en taller activo.
- Reserva auto-confirmada si hay capacidad firme; "condicionada" si depende de una devolución prevista.
- Cómputo: períodos de 24 h desde el retiro; se cobra cada período iniciado que ARRANCA en día hábil (no domingo ni feriado). El primero siempre cuenta; los siguientes si arrancan antes de (fin − tolerancia 60 min).
- Precedencia de garantía: herramienta obligatoria > excepción del cliente > herramienta > categoría > general. Tarifa: manual / % del costo / general (12 %, redondeo $500).
- Alquileres: una fila por unidad (agrupadas por `atencion_id`). Reserva toma capacidad del modelo; la unidad se asigna al entregar.
- Un alquiler vencido nunca libera la unidad. Entrega pisando una reserva ajena exige excepción con motivo (auditada).
- Toda escritura operativa va por funciones SECURITY DEFINER (`pro_reservar`, `pro_entregar`, `pro_devolver`, `pro_solicitar_extension`, …) con locks por modelo + exclusion constraint por unidad.

## Estado
| Etapa | Estado |
|---|---|
| 0 Blindaje RLS (`is_staff`) | Hecha (mig. 0001) |
| 1 Base: clientes, categorías, config, catálogo, unidades+QR, fotos | Hecha (0002, 0003) |
| 2 Operaciones: disponibilidad, reservas, entrega/devolución, extensiones | Hecha (0004, 0005). Falta calendario visual y notificaciones |
| 3 Comercial: pagos, garantías, promos ligadas a compras, importador de costos con reversión | Hecha (0006, 0007) |
| 4 Fidelización: Alquilá y equipate, adquisiciones, avisos in-app, recomendaciones de categoría, estadísticas básicas | Hecha (0008) |
| 5 Consolidación: push/WhatsApp automático, estadísticas avanzadas, calendario visual, E2E Android/iPhone | Pendiente (hay avisos in-app y links wa.me manuales) |

## Pendientes conocidos
- Alquilá y equipate: valores de ejemplo, no hay programas cargados. Venta de unidad usada: sale del inventario ('vendida'); no genera factura. Modalidad 'continuo' probada solo por revisión de código, no por pruebas SQL.
- Las pantallas Fidelización (solicitudes, programas, recomendaciones, estadísticas) solo pasaron typecheck.
- Pagos: manuales (efectivo/transferencia) con comprobantes internos; no hay comprobante imprimible ni integración fiscal/Mercado Pago.
- Importador: probado el parseo (ceros, formato argentino, CSV) y la lógica en base; la pantalla no se probó a mano con un Excel real de proveedor.
- Promos: la validación de compra es manual (comprobante); no hay integración con el ERP. Falta tratamiento especial de extensiones/demoras de alquileres bonificados más allá del tope de períodos.
- Venta de herramientas (precio de venta con recargo/margen) no implementada: se hará con Alquilá y equipate.
- Lista de espera: se registra, pero aún no avisa al liberarse una unidad (notificaciones).
- Alerta "reserva comprometida" calculada en la pantalla Operaciones; falta aviso automático al cliente.
- Feriados: solo cargados los de fecha fija. Trasladables y puentes se cargan en Configuración.
- Términos y condiciones: texto BORRADOR, requiere revisión profesional. Garantía general 50 % del costo es un valor de ejemplo.
- Cron: `pro_expirar_reservas` se agenda con pg_cron si está disponible; si no, se ejecuta al cotizar/reservar.
- Capacidad conservadora: cada reserva solapada consume una unidad (puede rechazar casos factibles, nunca sobre-reserva).
- Subdominio propio: pro.carrilmotor.com.ar activo (CNAME en Cloudflare a cname.vercel-dns.com, sin proxy; asociado al proyecto carril-pro).
- Datos DEMO en producción: Taller DEMO / DEMO 2, clientes de prueba (`pro/.test-user.txt`, no versionado), modelo K4M-DEMO.

## Pruebas hechas
Etapa 4 (19 casos, en transacción revertida): alquiler impago no acredita; al cobrarse acredita; anular el cobro anula la acreditación y volver a cobrar la reactiva sin duplicar; alquiler 100 % bonificado no cuenta; con faltante/daño no cuenta hasta resolver la inspección; acreditación manual (admin, con motivo); logro al llegar a la meta con aviso; solicitud consume las acreditaciones, es idempotente, el cliente no puede resolverla; rechazo devuelve progreso y logro; entrega consume el logro; condiciones congeladas en la solicitud; un cliente no ve progreso ni avisos ajenos.
Etapa 3: tarifa y garantía congeladas por la reserva aunque cambie el costo; promo gratis bonifica 100 % al devolver; comprobante reutilizado rechazado; cobro idempotente (doble toque); devolución de garantía > retenida rechazada; aplicar garantía solo admin; cargo sin nota rechazado; anular compra quita la bonificación; importación solo admin, reversión omite costos cambiados después, historial de costos.
Aislamiento de cliente (0 filas en tablas internas, solo vistas), carrera por la última unidad (1 gana, 1 rechazada), reserva idempotente, retiro en domingo / fuera de horario rechazado, doble entrega y solape rechazados, vencido no libera, devolución doble rechazada, extensión aprobada/pendiente según reservas, períodos (sáb→lun = 1, con feriado, tolerancia, solo domingo = 0).

## Despliegue
- Portal: `cd pro && npx vercel deploy --prod --yes` (proyecto `carril-pro`, env VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).
- Suite: `cd taller && npx vercel deploy --prod --yes`.
- Migraciones: `supabase/migrations/*.sql`, aplicadas vía Management API (token sbp_ de la sesión). Edge Function: `supabase/functions/pro-create-client`.
