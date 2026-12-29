-- Plan "Solo módulos": sin chats, IA ni conexiones; el negocio paga únicamente los módulos que tenga activos.
-- Correr antes de publicar el código. Solo agrega un valor posible: no cambia ningún negocio.
alter type public.plan_tipo add value if not exists 'modulos';
