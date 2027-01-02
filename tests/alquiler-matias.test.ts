import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bloqueo, cuentas, diasDelMes, estadoDia, fechasDeEvento, situacion, type Pago } from '../lib/alquiler.ts';
import { entra, fotosDe } from '../lib/catalogos.ts';
import { disponibles, extender } from '../lib/inventario.ts';
import { cuerpo, leerRespuesta, totales, type DocMatias } from '../lib/matias.ts';

test('alquiler: fechas ocupadas alrededor del evento, también al cambiar de mes', () => {
  assert.deepEqual(fechasDeEvento('2027-03-01'), { entrega: '2027-02-28', devolucion: '2027-03-02' });
  assert.deepEqual(bloqueo('2027-02-28', '2027-03-02', { dias_antes: 1, dias_lavanderia: 2 }), { desde: '2027-02-27', hasta: '2027-03-04' });
});

test('alquiler: la garantía cubre primero los cargos y se devuelve el resto', () => {
  const a = { valor: 300000, garantia: 200000, multa: 0, dano: 0, estado: 'reservado' };
  const pagos: Pago[] = [{ tipo: 'abono', valor: 300000 }, { tipo: 'garantia', valor: '200000' }];
  assert.equal(cuentas(a, [pagos[0]]).faltaGarantia, 200000);
  const e = cuentas({ ...a, estado: 'entregado' }, pagos);
  assert.deepEqual([e.saldo, e.enPoder, e.porDevolver], [0, 200000, 0]);
  const d = cuentas({ ...a, estado: 'devuelto', multa: 80000 }, pagos);
  assert.deepEqual([d.retenida, d.porDevolver, d.saldo], [80000, 120000, 0]);
  const caro = cuentas({ ...a, estado: 'devuelto', dano: 250000 }, pagos);
  assert.deepEqual([caro.retenida, caro.porDevolver, caro.saldo], [200000, 0, 50000]);
  assert.equal(cuentas({ ...a, estado: 'devuelto', multa: 80000 }, [...pagos, { tipo: 'garantia_devuelta', valor: 120000 }]).porDevolver, 0);
  const c = cuentas({ ...a, estado: 'cancelado' }, pagos);
  assert.deepEqual([c.saldo, c.porDevolver], [0, 200000]);
});

test('alquiler: avisos de atraso', () => {
  const a = { entrega: '2027-01-09', devolucion: '2027-01-11' };
  assert.equal(situacion({ ...a, estado: 'entregado' }, '2027-01-11').texto, 'vuelve hoy');
  assert.deepEqual(situacion({ ...a, estado: 'entregado' }, '2027-01-12'), { texto: '1 día de retraso', alerta: true });
  assert.equal(situacion({ ...a, estado: 'reservado' }, '2027-01-10').alerta, true);
});

test('inventario: lo atrasado y lo que está en lavandería siguen ocupados', () => {
  const ex = [{ producto_id: 'v', sede_id: 's', cantidad: 1, en_mantenimiento: 0 }], r = { producto_id: 'v', sede_id: 's', desde: '2027-01-01', hasta: '2027-01-05', cantidad: 1 };
  assert.equal(disponibles('v', null, ex, extender([{ ...r, estado: 'entregado' }], '2027-01-10'), '2027-01-10'), 0);
  assert.equal(disponibles('v', null, ex, extender([{ ...r, estado: 'reservado' }], '2027-01-10'), '2027-01-10'), 1);
  assert.equal(disponibles('v', null, ex, [{ ...r, estado: 'lavanderia' }], '2027-01-05'), 0);
  assert.equal(disponibles('v', null, ex, [{ ...r, estado: 'devuelto' }], '2027-01-05'), 1);
});

test('calendario: qué muestra cada día y que coincide con lo que se bloquea', () => {
  const r = { desde: '2027-01-09', hasta: '2027-01-14', alquiler: { entrega: '2027-01-10', devolucion: '2027-01-12', devuelto_el: null } }, hoy = '2027-01-16';
  const ver = (estado: string, dias: number[], x = {}) => dias.map((d) => estadoDia({ ...r, estado, ...x }, `2027-01-${String(d).padStart(2, '0')}`, hoy));
  assert.deepEqual(ver('reservado', [8, 9, 10, 12, 13, 14, 15]), [null, 'preparacion', 'reservado', 'reservado', 'preparacion', 'preparacion', null]);
  assert.deepEqual(ver('entregado', [12, 13, 16, 17]), ['entregado', 'atrasado', 'atrasado', null]);
  assert.deepEqual(ver('devuelto', [11, 12, 13], { alquiler: { ...r.alquiler, devuelto_el: '2027-01-11' } }), ['entregado', null, null]);
  assert.deepEqual(ver('cancelado', [10]), [null]);
  assert.deepEqual(ver('reservado', [9, 14, 15], { alquiler: null }), ['reservado', 'reservado', null]);
  const ex = [{ producto_id: 'v', sede_id: 's', cantidad: 1, en_mantenimiento: 0 }];
  for (const estado of ['reservado', 'entregado', 'lavanderia', 'devuelto']) for (const d of diasDelMes('2027-01').filter((x) => x >= hoy)) {
    const libre = disponibles('v', null, ex, extender([{ producto_id: 'v', sede_id: 's', cantidad: 1, desde: r.desde, hasta: r.hasta, estado }], hoy), d) > 0;
    assert.equal(!estadoDia({ ...r, estado }, d, hoy), libre, `${estado} ${d}`);
  }
  assert.equal(diasDelMes('2028-02').length, 29);
});

test('catálogos: qué artículo entra y sus fotos', () => {
  const p = { categoria: 'Gala', coleccion: null, modo: 'alquiler' };
  assert.ok(entra(p, { categorias: [], colecciones: [], modo: null }));
  assert.ok(entra(p, { categorias: ['Gala'], colecciones: [], modo: 'alquiler' }));
  assert.ok(!entra(p, { categorias: ['Gala'], colecciones: ['Noche'], modo: null }));
  assert.ok(!entra(p, { categorias: [], colecciones: [], modo: 'venta' }));
  assert.deepEqual(fotosDe({ foto_url: 'a', fotos: ['a', 'b'] }), ['a', 'b']);
});

const doc: DocMatias = { tipo: 'factura', resolucion: 'R1', prefijo: 'FE', consecutivo: 7, tercero_tipo: 'cedula', tercero_documento: '1.121-000', tercero_nombre: 'Ana', tercero_correo: 'ana@example.com',
  items: [{ codigo: 'V1', descripcion: 'Alquiler', cantidad: 3, precio: 33333.33, iva: true }, { codigo: '', descripcion: 'Arreglo', cantidad: 1, precio: 20000, iva: false }] };

test('MATIAS: totales y cuerpo de factura y nota crédito', () => {
  const t = totales(doc.items);
  assert.deepEqual([t.subtotal, t.gravado, t.iva, t.total], [119999.99, 99999.99, 19000, 138999.99]);
  const f = cuerpo(doc);
  assert.equal(f.ruta, '/invoice');
  assert.equal(f.body.customer.dni, '1121000');
  assert.equal(f.body.legal_monetary_totals.payable_amount, 138999.99);
  assert.ok(!('tax_totals' in f.body.lines[1]));
  assert.throws(() => cuerpo({ ...doc, tipo: 'nota_credito' }));
  const n = cuerpo({ ...doc, tipo: 'nota_credito', factura: { numero: 'FE7', fecha: '2027-01-01', cufe: 'x' } });
  assert.equal(n.ruta, '/notes/credit');
  assert.deepEqual(n.body.billing_reference, { number: 'FE7', date: '2027-01-01', uuid: 'x' });
});

test('MATIAS: ante la duda queda por confirmar, nunca aceptada', () => {
  const ok = leerRespuesta(200, { XmlDocumentKey: 'c', response: { IsValid: 'true', StatusCode: '00' }, pdf: { url: 'javascript:1' } });
  assert.deepEqual([ok.estado, ok.cufe, ok.pdf], ['aceptado', 'c', null]);
  assert.equal(leerRespuesta(200, { response: { IsValid: 'false', StatusCode: '99', ErrorMessage: { string: 'Regla X' } } }).error, 'Regla X');
  assert.equal(leerRespuesta(200, { response: { IsValid: 'false', StatusCode: '98' } }).estado, 'por_confirmar');
  assert.equal(leerRespuesta(504, {}).estado, 'por_confirmar');
  assert.equal(leerRespuesta(200, {}).estado, 'por_confirmar');
  assert.equal(leerRespuesta(422, { errors: { dni: ['Falta'] } }).estado, 'error');
});
