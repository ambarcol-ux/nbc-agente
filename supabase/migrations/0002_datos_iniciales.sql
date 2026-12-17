-- Datos iniciales: agencia NBC, instrucciones base de ejemplo y plantillas por sector.
-- NBC reemplaza las instrucciones y los guiones con su metodología desde el panel de administración.
insert into public.agencias (id, nombre, color_primario, color_secundario)
values ('00000000-0000-0000-0000-0000000000a1', 'Neuro Business Center', '#c2a476', '#e3cfa9')
on conflict (id) do nothing;

insert into public.instrucciones_base (agencia_id, version, contenido, activa) values
('00000000-0000-0000-0000-0000000000a1', 1, $$(Versión inicial de ejemplo: Neuro Business Center la reemplaza con su metodología.)
1. Saluda con calidez y usa el nombre del cliente cuando lo sepas.
2. Antes de dar precios, entiende qué necesita y para qué: una pregunta corta.
3. Presenta el beneficio que le importa a esa persona y luego el precio.
4. Usa prueba social con datos reales del negocio (lo más pedido, lo que más gusta), nunca inventada.
5. Ante una objeción, primero valida la emoción ("te entiendo") y luego responde con un dato concreto.
6. Ofrece dos opciones en lugar de un sí o no.
7. Cierra cada mensaje con una pregunta que acerque la compra.
8. Crea urgencia solo si es real (cupos, promociones con fecha).$$, true)
on conflict do nothing;

insert into public.plantillas_sector (agencia_id, sector, nombre, guion, objeciones) values
('00000000-0000-0000-0000-0000000000a1', 'restaurante', 'Restaurante y comidas', 'Pregunta para cuántas personas es y si es domicilio o para recoger. Recomienda el combo más pedido. Confirma dirección y medio de pago y da el tiempo de entrega.', '[{"objecion":"Está caro","respuesta":"Muestra para cuántas personas alcanza y lo que incluye."},{"objecion":"Se demora mucho","respuesta":"Da el tiempo real y ofrece recoger en el local si tiene prisa."}]'),
('00000000-0000-0000-0000-0000000000a1', 'salud_estetica', 'Salud y estética', 'Pregunta qué quiere mejorar y si ya se ha hecho el tratamiento. Explica el resultado esperado sin prometer garantías médicas. Propón agendar una valoración con dos horarios.', '[{"objecion":"Lo voy a pensar","respuesta":"Ofrece una valoración sin compromiso y aparta el cupo."},{"objecion":"¿Duele?","respuesta":"Explica con honestidad cómo es el procedimiento y los cuidados."}]'),
('00000000-0000-0000-0000-0000000000a1', 'servicios', 'Servicios profesionales', 'Entiende el problema y la fecha límite. Ofrece un diagnóstico corto. Explica el proceso en 3 pasos y cierra con una cita.', '[{"objecion":"Lo hago yo mismo","respuesta":"Muestra el riesgo y el tiempo que se ahorra."}]'),
('00000000-0000-0000-0000-0000000000a1', 'tienda', 'Tienda y productos', 'Pregunta talla, color o uso. Confirma disponibilidad solo con la información del catálogo. Ofrece complementos y explica cambios y envíos.', '[{"objecion":"¿Y si no me queda?","respuesta":"Explica la política de cambios."},{"objecion":"En otro lado está más barato","respuesta":"Resalta calidad, garantía y envío."}]')
on conflict do nothing;

-- Para volver a alguien administrador de NBC (reemplazar el correo):
-- insert into public.miembros (user_id, agencia_id, rol) select id, '00000000-0000-0000-0000-0000000000a1', 'admin_agencia' from auth.users where email = 'correo@ejemplo.com';
