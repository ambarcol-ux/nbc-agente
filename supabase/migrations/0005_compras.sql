-- Se quita el módulo "Producción a la medida" y las compras guardan su tipo para calcular la ganancia.

delete from public.negocio_modulos where modulo = 'produccion';
delete from public.solicitudes_modulo where modulo = 'produccion';
drop table if exists public.ordenes_trabajo;
alter table public.negocios drop column if exists etapas_produccion;

-- mercancia: lo que se compra para vender o producir (es el costo de lo vendido)
-- gasto: lo que se compra para operar (aseo, papelería, mantenimiento…)
alter table public.compras add column if not exists categoria text not null default 'mercancia' check (categoria in ('mercancia', 'gasto'));
create index if not exists compras_negocio_fecha on public.compras (negocio_id, fecha);
