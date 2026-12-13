-- Bases y condiciones oficiales (versión 1.0 provista por Carril Motor). Reemplaza el borrador.
-- Las operaciones ya registradas conservan la versión que aceptaron (terminos_id).
update pro_terminos set vigente = false where vigente;
insert into pro_terminos(version, titulo, texto, vigente) values (
  (select coalesce(max(version),0)+1 from pro_terminos),
  'Carril Motor PRO · Bases y condiciones generales v1.0',
  $T$CARRIL MOTOR PRO
Bases y condiciones generales · Versión 1.0

1. Generalidades
Carril Motor PRO es un programa de servicios y beneficios profesionales desarrollado por MM MOTORCAR BERNAL SAS, CUIT 30-71722762-6, con domicilio comercial en Av. Dardo Rocha 598, Bernal Oeste, partido de Quilmes, provincia de Buenos Aires, en adelante Carril Motor.
El programa tiene como objetivo facilitar la actividad de los profesionales de la reparación automotor mediante el acceso a herramientas especializadas, beneficios comerciales y servicios complementarios.

2. Participación en el programa
El acceso a Carril Motor PRO es exclusivo para clientes previamente habilitados por Carril Motor.
La participación podrá contemplar diferentes categorías comerciales: Básico, Plus y PRO, cada una con condiciones y beneficios particulares.
La asignación de categorías será determinada por Carril Motor considerando la relación comercial, los antecedentes y el comportamiento del cliente dentro del programa.
Las cuentas son personales o pertenecientes al taller registrado. Su utilización por terceros deberá contar con autorización.

3. Servicio de alquiler
Carril Motor pone a disposición de sus clientes herramientas especializadas para su alquiler temporal, sujeto a disponibilidad y a las condiciones particulares de cada operación.
Las herramientas continuarán siendo propiedad de Carril Motor hasta que se formalice expresamente su adquisición.
No será obligatorio adquirir repuestos para acceder al servicio de alquiler, aunque podrán existir promociones que vinculen ambas operaciones.

4. Reservas y disponibilidad
Los clientes podrán reservar herramientas mediante la plataforma Carril Motor PRO o directamente en el establecimiento comercial.
Las reservas se confirmarán automáticamente cuando exista disponibilidad y se cumplan las condiciones correspondientes.
El cliente deberá respetar la fecha y horario de retiro acordados. Transcurrido el plazo de tolerancia informado, Carril Motor podrá cancelar la reserva y liberar la herramienta.
La disponibilidad futura podrá estar condicionada al cumplimiento de devoluciones anteriores.
En caso de surgir algún inconveniente con una reserva confirmada, Carril Motor se comunicará con el cliente para ofrecer una alternativa.
La incorporación a una lista de espera no garantiza la disponibilidad ni constituye una reserva confirmada.

5. Duración del alquiler
El alquiler comenzará a computarse desde el momento efectivo de retiro de la herramienta y finalizará con su devolución física.
La tarifa se calculará por períodos de 24 horas. Cada período facturable iniciado se considerará completo, contemplando las tolerancias informadas al cliente.
Los domingos y feriados no serán facturables. Las horas correspondientes a dichos días se excluirán del cómputo económico del alquiler.
La herramienta continuará bajo responsabilidad del cliente durante esos días.
Los días no facturables no modificarán automáticamente la fecha de devolución acordada.

6. Tarifas y condiciones comerciales
Las tarifas serán expresadas en pesos argentinos y podrán variar según la herramienta, la categoría del cliente, las promociones vigentes y las condiciones comerciales particulares.
El cliente podrá consultar las condiciones aplicables antes de confirmar cada reserva o alquiler.
Las actualizaciones de precios no modificarán las tarifas de operaciones previamente confirmadas.
El importe final será determinado en función de la duración efectiva del alquiler y las condiciones aceptadas.

7. Garantías
Carril Motor podrá solicitar una garantía económica para la entrega de determinadas herramientas.
La garantía podrá establecerse mediante un importe fijo, un porcentaje del valor de reposición o una exención total, según las características de la herramienta y las condiciones comerciales del cliente.
Su importe será informado antes de confirmar la operación.
Una vez realizada la devolución y verificado el estado de la herramienta, la garantía será reintegrada, descontando, cuando corresponda, los importes justificados por daños, faltantes u obligaciones pendientes.
La garantía no constituye un pago por la adquisición de la herramienta.

8. Retiro y estado de las herramientas
Al momento del retiro se registrará la herramienta entregada, sus componentes y su estado general.
El cliente podrá verificar su integridad y comunicar cualquier observación antes de retirarla.
Carril Motor entregará las herramientas en condiciones adecuadas para su utilización.
Cualquier desperfecto detectado durante el alquiler deberá ser informado a Carril Motor antes de continuar utilizando la herramienta.

9. Utilización y conservación
El cliente será responsable del cuidado y la correcta utilización de las herramientas durante el período en que permanezcan bajo su posesión.
Deberá:
- Utilizarlas conforme a su finalidad y especificaciones técnicas.
- Verificar su compatibilidad con el trabajo a realizar.
- Conservar la totalidad de sus componentes y accesorios.
- Evitar modificaciones, adaptaciones o reparaciones no autorizadas.
- No prestar, ceder ni subalquilar las herramientas a terceros no autorizados.
- Informar cualquier daño, pérdida o desperfecto.
- Respetar las condiciones de devolución acordadas.
Las herramientas están destinadas al uso profesional y deberán ser utilizadas por personas con conocimientos técnicos adecuados.
Cada profesional será responsable de los procedimientos de reparación que realice, sin perjuicio de las responsabilidades que correspondan a Carril Motor por el estado de las herramientas o la información proporcionada.

10. Extensiones
El cliente podrá solicitar una extensión del alquiler mediante Carril Motor PRO o comunicándose directamente con Carril Motor.
Las extensiones estarán sujetas a disponibilidad, reservas posteriores y condiciones comerciales.
Hasta tanto la extensión sea confirmada, continuará vigente la fecha de devolución originalmente acordada.
Una extensión no se considerará un nuevo alquiler a los efectos de los programas de beneficios.

11. Devoluciones
Las devoluciones deberán realizarse presencialmente en Carril Motor.
Las herramientas deberán entregarse con la totalidad de sus componentes, accesorios y estuches, en condiciones equivalentes a las de su retiro, contemplando el desgaste propio de su utilización normal.
Al momento de la devolución se verificará el estado general y se determinará el importe final del alquiler.
Cuando resulte necesaria una revisión adicional, Carril Motor informará al cliente.
El tiempo destinado a inspeccionar una herramienta ya devuelta no generará cargos adicionales de alquiler.

12. Demoras
Cuando una herramienta no sea devuelta dentro del plazo acordado y no exista una extensión confirmada, continuarán computándose los períodos facturables correspondientes.
Las demoras podrán afectar temporalmente la posibilidad de realizar nuevas reservas y acceder a determinados beneficios.
Cualquier cargo adicional deberá haber sido informado previamente.
La acumulación de períodos de alquiler no implica automáticamente la adquisición de la herramienta.

13. Daños, faltantes y pérdidas
En caso de detectarse daños, faltantes o pérdidas atribuibles al cliente, Carril Motor podrá solicitar el pago de los costos correspondientes a su reparación o reposición.
Se contemplará el estado previo de la herramienta, la naturaleza del daño y el costo de los componentes afectados.
El desgaste normal derivado de una utilización adecuada no generará cargos adicionales.
Cuando exista una garantía constituida, podrá utilizarse total o parcialmente para cubrir dichos importes.
En caso de pérdida, robo o imposibilidad de devolución, el cliente deberá informar inmediatamente lo ocurrido para determinar la resolución correspondiente.

14. Pagos
Los pagos podrán realizarse presencialmente o mediante transferencia bancaria a los medios habilitados por Carril Motor.
El cliente podrá consultar el detalle de sus alquileres, pagos registrados, garantías, bonificaciones y saldos pendientes mediante la plataforma.
Las transferencias se considerarán abonadas una vez verificada su acreditación.

PROGRAMA «ALQUILÁ Y EQUIPATE»

15. Descripción del beneficio
Alquilá y equipate es un programa mediante el cual los clientes podrán adquirir determinadas herramientas a partir de la acumulación de alquileres completados.
Cada herramienta adherida contará con condiciones particulares que podrán consultarse dentro de Carril Motor PRO.
El objetivo del programa es permitir que los profesionales incorporen progresivamente equipamiento propio mediante la utilización recurrente del servicio.

16. Acumulación de alquileres
Los alquileres se acumularán individualmente por cliente y referencia de herramienta.
La cantidad necesaria para alcanzar el beneficio, su vigencia y las condiciones de participación serán informadas en la plataforma.
Para que un alquiler sea computado deberá encontrarse finalizado, abonado y sin incidencias pendientes que impidan su acreditación.
Las extensiones, reservas canceladas y operaciones anuladas no se considerarán nuevos alquileres.
Los alquileres totalmente gratuitos no serán computados, salvo que las condiciones particulares indiquen expresamente lo contrario.
No se admitirán operaciones artificialmente fraccionadas con el único propósito de alcanzar un beneficio.

17. Adquisición de la herramienta
Una vez alcanzada la cantidad de alquileres requerida, el cliente podrá solicitar la adquisición de la herramienta correspondiente.
Según las condiciones de cada programa, podrá recibir:
- Una herramienta nueva.
- Una herramienta utilizada previamente en el servicio de alquiler.
- Una herramienta mediante el pago de una diferencia previamente informada.
La adquisición deberá ser confirmada y registrada por Carril Motor.
El cliente podrá consultar en todo momento su progreso, los alquileres acreditados y los requisitos pendientes.
Los beneficios no serán canjeables por dinero en efectivo ni transferibles a otras cuentas, salvo autorización expresa.

18. Alquiler continuo con opción de compra
Determinadas herramientas podrán contar con una modalidad especial que permita su adquisición al alcanzar una cantidad determinada de períodos facturables o un importe de alquiler previamente establecido.
Esta modalidad deberá encontrarse expresamente habilitada e informada en la ficha de la herramienta.
La transferencia de propiedad requerirá confirmación de ambas partes.

19. Vigencia de los beneficios
Las condiciones de acumulación y adquisición podrán variar según la herramienta.
Carril Motor podrá actualizar los programas para nuevas operaciones, respetando los beneficios ya adquiridos y las acreditaciones realizadas conforme a las condiciones anteriores.

PROMOCIONES POR COMPRA DE REPUESTOS

20. Alquileres gratuitos y bonificados
Carril Motor podrá ofrecer promociones vinculadas a la compra de determinados repuestos.
Estas podrán consistir en alquileres gratuitos, descuentos totales o parciales y períodos facturables bonificados.
Por ejemplo, la compra de un kit de distribución podrá habilitar el alquiler gratuito de la herramienta de puesta a punto correspondiente.
Las condiciones específicas, vigencia y duración de cada promoción serán informadas en la plataforma.

21. Condiciones de utilización
Para acceder a una promoción deberá verificarse el cumplimiento de las condiciones comerciales correspondientes.
Salvo indicación expresa, cada compra habilitará una única utilización del beneficio.
La gratuidad o bonificación del alquiler no implica automáticamente la exención de garantía, la adquisición de la herramienta ni la gratuidad de períodos adicionales.
El cliente deberá respetar las mismas obligaciones de conservación, utilización y devolución que corresponden a un alquiler convencional.
La participación de estas operaciones en Alquilá y equipate dependerá de las condiciones particulares de cada promoción.

DISPOSICIONES GENERALES

22. Modificaciones y restricciones
Carril Motor podrá incorporar nuevos servicios, modificar condiciones comerciales y actualizar los beneficios del programa.
Las modificaciones se aplicarán a operaciones futuras, respetando las condiciones previamente confirmadas.
Los incumplimientos reiterados, demoras, saldos pendientes o usos indebidos podrán dar lugar a una revisión de la categoría comercial o a restricciones temporales de acceso.

23. Protección de datos
La información proporcionada por los clientes será utilizada para administrar sus cuentas, gestionar alquileres, reservas, garantías, beneficios y comunicaciones relacionadas con Carril Motor PRO.
Los clientes podrán solicitar la consulta, actualización, rectificación o supresión de sus datos conforme a la normativa aplicable.
Podrán solicitar dejar de recibir comunicaciones promocionales.

24. Aceptación
La utilización de Carril Motor PRO requiere la aceptación expresa de las presentes bases y condiciones.
Las condiciones particulares de cada alquiler, promoción o beneficio complementarán este documento y deberán encontrarse disponibles para su consulta.
Cualquier situación no contemplada será evaluada por Carril Motor procurando una resolución razonable y de común acuerdo con el cliente, conforme a la legislación aplicable.

25. Contacto
Carril Motor — MM MOTORCAR BERNAL SAS
CUIT: 30-71722762-6
Domicilio: Av. Dardo Rocha 598, Bernal Oeste, Buenos Aires, Argentina.
WhatsApp: 11 2336-4253.
Teléfono: 011 6063-9484.
Correo electrónico: administracion@carrilmotor.com.ar.$T$, true);
