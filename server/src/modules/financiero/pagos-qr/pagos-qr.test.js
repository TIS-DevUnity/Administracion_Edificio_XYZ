// Pruebas del pago con QR simulado con una base en memoria (sin base de datos real). Se ejecutan con:
//   node --test server/src/modules/financiero/pagos-qr/pagos-qr.test.js
// Usan las funciones reales de saldo.util y reglas-pago.util sobre un prisma falso; solo se simula
// registrarPagoInmueble (que tiene sus propias reglas) para comprobar con que datos se le llama.
const test = require('node:test')
const assert = require('node:assert/strict')
const Module = require('module')

let seq = 0
const estado = { expensas: [], recibos: [], llamadas: [], auditorias: [], bloqueos: 0, inmueble: null }

function reiniciar({ expensas = [], inmueble = { id: 'i1', codigo: '4B', clase: 'DEPARTAMENTO', activo: true } } = {}) {
  estado.expensas = expensas.map((e) => ({
    montoMora: 0,
    planPagoId: null,
    estado: 'PENDIENTE',
    pagos: [],
    fechaVencimiento: new Date(`${e.periodo}-10T00:00:00Z`),
    inmuebleId: 'i1',
    ...e
  }))
  estado.recibos = []
  estado.llamadas = []
  estado.auditorias = []
  estado.bloqueos = 0
  estado.inmueble = inmueble
}

const db = {
  $transaction: async (fn) => fn(db),
  $executeRaw: async () => {
    estado.bloqueos += 1
    return 0
  },
  inmueble: { findUnique: async ({ where }) => (estado.inmueble && estado.inmueble.id === where.id ? estado.inmueble : null) },
  usuario: {
    findUnique: async () => ({ nombre: 'Usuario', apellido: 'Login', copropietario: { nombre: 'Ana', apellido: 'Perez' } })
  },
  recibo: { findUnique: async ({ where }) => estado.recibos.find((r) => r.claveSolicitud === where.claveSolicitud) ?? null },
  expensa: {
    findFirst: async ({ where }) => {
      if (where.id) {
        const e = estado.expensas.find((x) => x.id === where.id && x.inmuebleId === where.inmuebleId)
        return e ? { ...e, pagos: [...e.pagos] } : null
      }
      // periodoMasReciente
      const propias = estado.expensas.filter((e) => e.inmuebleId === where.inmuebleId).sort((a, b) => b.periodo.localeCompare(a.periodo))
      return propias[0] ? { periodo: propias[0].periodo } : null
    },
    findMany: async ({ where }) =>
      estado.expensas
        .filter((e) => e.inmuebleId === where.inmuebleId && e.estado !== 'PAGADA' && e.planPagoId === null)
        .map((e) => ({ ...e, pagos: [...e.pagos] }))
        .sort((a, b) => a.fechaVencimiento - b.fechaVencimiento || a.periodo.localeCompare(b.periodo))
  }
}

// registrarPagoInmueble falso: anota la llamada, crea el recibo y deja la expensa pagada (o repite el recibo si la clave ya existe).
const cuentaInmueble = {
  registrarPagoInmueble: async (datos) => {
    estado.llamadas.push(datos)
    const previo = estado.recibos.find((r) => r.claveSolicitud === datos.claveSolicitud)
    if (previo) return { duplicado: true, recibo: { id: previo.id, folio: `REC-${previo.folioNumero}` } }
    const recibo = { id: `r${++seq}`, folioNumero: seq, inmuebleId: datos.inmuebleId, claveSolicitud: datos.claveSolicitud, montoTotal: datos.monto, metodoPago: datos.metodoPago, referencia: datos.referencia, fechaPago: new Date() }
    estado.recibos.push(recibo)
    const objetivo = estado.expensas.filter((e) => e.estado !== 'PAGADA' && e.planPagoId === null).sort((a, b) => a.periodo.localeCompare(b.periodo))[0]
    if (objetivo) objetivo.estado = 'PAGADA'
    return { recibo: { id: recibo.id, folio: `REC-${recibo.folioNumero}` }, montoRecibido: datos.monto, mensaje: 'Pago registrado exitosamente' }
  }
}

const dobles = {
  '../../../config/prisma': db,
  '../../operativo-seguridad/auditoria/auditoria.service': {
    registrarAuditoria: async (a) => {
      estado.auditorias.push(a)
    }
  },
  '../cuenta-inmueble/cuenta-inmueble.service': cuentaInmueble
}
const cargarOriginal = Module._load
Module._load = function (request, parent, isMain) {
  if (parent && parent.filename.replace(/\\/g, '/').endsWith('/pagos-qr/pagos-qr.service.js') && request in dobles) {
    return dobles[request]
  }
  return cargarOriginal.call(this, request, parent, isMain)
}

const { pagarConQr, listarRecientes } = require('./pagos-qr.service')

const exp = (id, periodo, montoTotal, extra = {}) => ({ id, periodo, montoTotal: String(montoTotal), ...extra })
const base = { inmuebleId: 'i1', usuarioId: 'u1', rol: 'CONSULTA', ip: '127.0.0.1' }
const pagar = (expensaId, claveSolicitud = 'clave-1', extra = {}) => pagarConQr({ ...base, expensaId, claveSolicitud, ...extra })

test('pago normal: cobra el monto exacto de la expensa mas antigua y lo marca como QR simulado', async () => {
  reiniciar({ expensas: [exp('e12345678abc', '2026-12', 300)] })
  const r = await pagar('e12345678abc')

  assert.equal(r.simulado, true)
  assert.equal(r.mensaje, 'Pago simulado registrado')
  assert.equal(r.recibo.id, estado.recibos[0].id)
  assert.equal(estado.llamadas.length, 1)
  assert.equal(estado.llamadas[0].monto, '300.00')
  assert.equal(estado.llamadas[0].metodoPago, 'TRANSFERENCIA')
  assert.equal(estado.llamadas[0].fechaPago.length, 10) // YYYY-MM-DD
  assert.equal(estado.expensas[0].estado, 'PAGADA')
  assert.equal(estado.bloqueos, 1)

  const [auditoria] = estado.auditorias
  assert.equal(auditoria.accion, 'PAGO_QR_SIMULADO')
  assert.equal(auditoria.entidad, 'Recibo')
  assert.equal(auditoria.entidadId, r.recibo.id)
  assert.equal(auditoria.rol, 'CONSULTA')
  assert.deepEqual(auditoria.detalle, {
    folio: r.recibo.folio,
    monto: '300.00',
    expensaId: 'e12345678abc',
    periodo: '2026-12',
    inmuebleId: 'i1',
    inmueble: '4B',
    copropietario: 'Ana Perez',
    simulado: true
  })
})

test('una expensa con mora se cancela completa de una sola vez: monto = base + mora', async () => {
  reiniciar({ expensas: [exp('e-mora-001', '2026-12', 300, { montoMora: '45.50', estado: 'VENCIDA' })] })
  await pagar('e-mora-001')

  assert.equal(estado.llamadas.length, 1)
  assert.equal(estado.llamadas[0].monto, '345.50')
  assert.equal(estado.auditorias[0].detalle.monto, '345.50')
})

test('con pagos parciales previos cobra solo lo que falta (capital + mora)', async () => {
  reiniciar({
    expensas: [exp('e-parc-001', '2026-12', 300, { montoMora: '20', estado: 'VENCIDA', pagos: [{ monto: '100', montoExpensa: '100', montoMora: '0' }] })]
  })
  await pagar('e-parc-001')
  assert.equal(estado.llamadas[0].monto, '220.00')
})

test('la referencia lleva el prefijo QR-SIMULADO y 8 caracteres del id de la expensa', async () => {
  reiniciar({ expensas: [exp('abcdef12-3456', '2026-12', 100)] })
  await pagar('abcdef12-3456')
  assert.equal(estado.llamadas[0].referencia, 'QR-SIMULADO-abcdef12')
})

test('la misma clave dos veces no cobra dos veces y devuelve el recibo existente', async () => {
  reiniciar({ expensas: [exp('e-dup-0001', '2026-12', 300)] })
  const primero = await pagar('e-dup-0001', 'misma-clave')
  const segundo = await pagar('e-dup-0001', 'misma-clave')

  assert.equal(primero.duplicado, undefined)
  assert.equal(segundo.duplicado, true)
  assert.equal(segundo.simulado, true)
  assert.equal(segundo.recibo.id, primero.recibo.id)
  assert.equal(estado.llamadas.length, 1)
  assert.equal(estado.recibos.length, 1)
  assert.equal(estado.auditorias.length, 1) // el reenvio no vuelve a auditar
})

test('una clave que ya uso otro departamento no se reutiliza (CLAVE_EN_USO)', async () => {
  reiniciar({ expensas: [exp('e-ajena-01', '2026-12', 300)] })
  estado.recibos.push({ id: 'rx', folioNumero: 99, inmuebleId: 'otro', claveSolicitud: 'pago-qr-robada', montoTotal: '10', metodoPago: 'TRANSFERENCIA' })
  await assert.rejects(pagar('e-ajena-01', 'robada'), (err) => err.status === 409 && err.codigo === 'CLAVE_EN_USO')
  assert.equal(estado.llamadas.length, 0)
})

test('una expensa en plan de pagos se rechaza con EXPENSA_EN_PLAN', async () => {
  reiniciar({ expensas: [exp('e-plan-001', '2026-12', 300, { planPagoId: 'plan1' })] })
  await assert.rejects(pagar('e-plan-001'), (err) => err.status === 409 && err.codigo === 'EXPENSA_EN_PLAN')
  assert.equal(estado.llamadas.length, 0)
})

test('si debe un mes anterior, pagar el actual da ORDEN_DE_PAGO y no cobra', async () => {
  reiniciar({
    expensas: [exp('e-vieja-01', '2026-11', 300, { estado: 'VENCIDA' }), exp('e-nueva-01', '2026-12', 300)]
  })
  await assert.rejects(pagar('e-nueva-01'), (err) => err.status === 409 && err.codigo === 'ORDEN_DE_PAGO' && err.detalle.periodoPendiente === '2026-11')
  assert.equal(estado.llamadas.length, 0)

  // La mas antigua si se puede pagar, y cobra solo ese mes.
  await pagar('e-vieja-01', 'clave-2')
  assert.equal(estado.llamadas.length, 1)
  assert.equal(estado.llamadas[0].monto, '300.00')
})

test('una expensa ya pagada da EXPENSA_SIN_DEUDA', async () => {
  reiniciar({ expensas: [exp('e-pagada-1', '2026-12', 300, { estado: 'PAGADA', pagos: [{ monto: '300', montoExpensa: '300', montoMora: '0' }] })] })
  await assert.rejects(pagar('e-pagada-1'), (err) => err.status === 409 && err.codigo === 'EXPENSA_SIN_DEUDA')
  assert.equal(estado.llamadas.length, 0)
})

test('dos pagos seguidos con claves distintas: el segundo ve la expensa pagada y no cobra de mas', async () => {
  reiniciar({ expensas: [exp('e-doble-01', '2026-12', 300)] })
  await pagar('e-doble-01', 'clave-a')
  await assert.rejects(pagar('e-doble-01', 'clave-b'), (err) => err.codigo === 'EXPENSA_SIN_DEUDA')
  assert.equal(estado.llamadas.length, 1)
})

test('una expensa de otro departamento no existe para este inmueble (404)', async () => {
  reiniciar({ expensas: [exp('e-otro-001', '2026-12', 300, { inmuebleId: 'otro' })] })
  await assert.rejects(pagar('e-otro-001'), (err) => err.status === 404)
})

test('solo el rol CONSULTA puede pagar (ADMINISTRADOR y DIRECTORIO reciben 403)', async () => {
  reiniciar({ expensas: [exp('e-rol-0001', '2026-12', 300)] })
  for (const rol of ['ADMINISTRADOR', 'DIRECTORIO']) {
    await assert.rejects(pagar('e-rol-0001', 'clave-x', { rol }), (err) => err.status === 403)
  }
  assert.equal(estado.llamadas.length, 0)
})

test('exige inmuebleId, expensaId y la clave de idempotencia (400)', async () => {
  reiniciar({ expensas: [exp('e-val-0001', '2026-12', 300)] })
  await assert.rejects(pagar('e-val-0001', null), (err) => err.status === 400 && /Idempotency-Key/.test(err.message))
  await assert.rejects(pagar('e-val-0001', 'x'.repeat(91)), (err) => err.status === 400)
  await assert.rejects(pagar(undefined), (err) => err.status === 400)
  await assert.rejects(pagarConQr({ ...base, inmuebleId: '', expensaId: 'e-val-0001', claveSolicitud: 'c' }), (err) => err.status === 400)
  assert.equal(estado.llamadas.length, 0)
})

test('baulera o parqueo no pagan expensa (409)', async () => {
  reiniciar({ expensas: [exp('e-baul-001', '2026-12', 300)], inmueble: { id: 'i1', codigo: 'B-1', clase: 'BAULERA', activo: true } })
  await assert.rejects(pagar('e-baul-001'), (err) => err.status === 409 && err.codigo === 'SOLO_DEPARTAMENTO')
})

test('recientes: devuelve los pagos QR a partir del detalle de la auditoria', async () => {
  const creado = new Date('2026-12-06T15:00:00Z')
  let consulta
  db.historialAuditoria = {
    findMany: async (args) => {
      consulta = args
      return [
        {
          entidadId: 'r1',
          createdAt: creado,
          detalle: { folio: 'REC-000007', monto: '345.50', periodo: '2026-12', inmueble: '4B', copropietario: 'Ana Perez' }
        }
      ]
    }
  }
  const { pagos } = await listarRecientes()

  assert.deepEqual(consulta, { where: { accion: 'PAGO_QR_SIMULADO' }, orderBy: { createdAt: 'desc' }, take: 20 })
  assert.deepEqual(pagos, [
    { folio: 'REC-000007', monto: '345.50', periodo: '2026-12', inmueble: '4B', copropietario: 'Ana Perez', fecha: creado, reciboId: 'r1' }
  ])
})
