const prisma = require('../../../config/prisma')
const { registrarAuditoria } = require('../../operativo-seguridad/auditoria/auditoria.service')
const {
  errorHttp,
  pendientesDe,
  normalizarClaveSolicitud,
  buscarReciboPorClave,
  respuestaDuplicada
} = require('../expensas/saldo.util')
const reglas = require('../expensas/reglas-pago.util')
const { fechaEnZona } = require('../expensas/mora.util')
const cuentaInmueble = require('../cuenta-inmueble/cuenta-inmueble.service')

/**
 * Pago con QR SIMULADO. No hay pasarela: el copropietario ve un QR falso, presiona "Pagar" y el pago
 * se registra como uno de verdad (recibo, pago, estado de la expensa, caja y auditoria) reutilizando
 * `registrarPagoInmueble`, que no se modifica. Se identifica por metodoPago TRANSFERENCIA y la
 * referencia `QR-SIMULADO-<8 caracteres del id de la expensa>`.
 *
 * Cada pago cancela UNA sola expensa completa: la pendiente mas antigua, con su monto y TODA su mora
 * (lo que da `pendientesDe`). Nunca es parcial ni cubre varios meses.
 */

const ACCION_AUDITORIA = 'PAGO_QR_SIMULADO'
const PREFIJO_REFERENCIA = 'QR-SIMULADO-'
const PREFIJO_CLAVE = 'pago-qr-' // separa estas claves de las de otros flujos (ej. pago-informado-<id>)
const MAX_LARGO_CLAVE_CLIENTE = 90 // la clave final (prefijo incluido) no puede pasar de 100 caracteres
const LIMITE_RECIENTES = 20
const OPCIONES_TX = { timeout: 30000 }

/** Referencia del pago: la marca de simulacion y un trozo del id de la expensa. */
function referenciaQr(expensaId) {
  return `${PREFIJO_REFERENCIA}${expensaId.slice(0, 8)}`
}

function exigirTexto(valor, campo) {
  if (typeof valor !== 'string' || !valor.trim()) throw errorHttp(`${campo} es requerido`, 400)
  return valor.trim()
}

/** Clave de idempotencia obligatoria: sin ella un doble clic podria cobrar dos veces. */
function claveDelCliente(valor) {
  const clave = normalizarClaveSolicitud(valor)
  if (!clave) throw errorHttp('La clave de solicitud (cabecera Idempotency-Key) es requerida', 400)
  if (clave.length > MAX_LARGO_CLAVE_CLIENTE) {
    throw errorHttp(`La clave de solicitud (Idempotency-Key) debe ser un texto de hasta ${MAX_LARGO_CLAVE_CLIENTE} caracteres`, 400)
  }
  return `${PREFIJO_CLAVE}${clave}`
}

/**
 * Paga con QR simulado la expensa `expensaId` del departamento `inmuebleId`.
 * El controlador ya comprobo que el inmueble es del usuario; aqui se revalida el rol y las reglas de pago.
 */
async function pagarConQr({ inmuebleId, expensaId, claveSolicitud, usuarioId, rol, ip }) {
  if (rol !== 'CONSULTA') {
    throw errorHttp('Solo el copropietario puede pagar con QR', 403, { codigo: 'SOLO_COPROPIETARIO' })
  }
  const idInmueble = exigirTexto(inmuebleId, 'inmuebleId')
  const idExpensa = exigirTexto(expensaId, 'expensaId')
  const clave = claveDelCliente(claveSolicitud)

  // Reenvio de un pago ya registrado (doble clic, reintento): se devuelve el recibo sin cobrar de nuevo.
  // Va antes de validar porque, tras el primer cobro, la expensa ya no tiene deuda.
  const previo = await buscarReciboPorClave(prisma, clave)
  if (previo) return respuestaPrevia(previo, idInmueble)

  const inmueble = await prisma.inmueble.findUnique({
    where: { id: idInmueble },
    select: { id: true, codigo: true, clase: true, activo: true }
  })
  if (!inmueble) throw errorHttp('Inmueble no encontrado', 404)
  if (inmueble.clase !== 'DEPARTAMENTO') {
    throw errorHttp('Las expensas se pagan en el departamento: elija el departamento', 409, { codigo: 'SOLO_DEPARTAMENTO' })
  }

  // Dos pagos QR del mismo departamento (dos dispositivos, doble clic con claves distintas) se ejecutan
  // uno tras otro: el segundo ya ve la expensa pagada y responde EXPENSA_SIN_DEUDA en vez de pagar de mas.
  const { resultado, expensa, monto } = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pago-qr:${idInmueble}`}))`

    const buscada = await tx.expensa.findFirst({ where: { id: idExpensa, inmuebleId: idInmueble }, include: { pagos: true } })
    if (!buscada) throw errorHttp('Expensa no encontrada en este departamento', 404)
    if (buscada.planPagoId) {
      throw errorHttp(
        `La expensa ${buscada.periodo} esta en un plan de pagos: se cobra por cuotas y no se puede pagar con QR`,
        409,
        { codigo: 'EXPENSA_EN_PLAN', detalle: { periodo: buscada.periodo, planPagoId: buscada.planPagoId } }
      )
    }

    const deudas = await reglas.cargarDeudas(tx, idInmueble)
    const deuda = deudas.find((d) => d.expensa.id === idExpensa)
    if (!deuda) {
      throw errorHttp(`La expensa ${buscada.periodo} no tiene deuda pendiente`, 409, {
        codigo: 'EXPENSA_SIN_DEUDA',
        detalle: { periodo: buscada.periodo }
      })
    }

    // Lo que falta de la expensa: monto base mas toda su mora. Debe ser la mas antigua (ORDEN_DE_PAGO).
    const total = pendientesDe(deuda.expensa).total
    reglas.validarPagoSobreExpensa({ deudas, expensaId: idExpensa, monto: total })

    const pagado = await cuentaInmueble.registrarPagoInmueble({
      inmuebleId: idInmueble,
      monto: total.toFixed(2),
      metodoPago: 'TRANSFERENCIA',
      referencia: referenciaQr(idExpensa),
      fechaPago: fechaEnZona(),
      claveSolicitud: clave,
      usuarioId,
      ip
    })
    return { resultado: pagado, expensa: deuda.expensa, monto: total }
  }, OPCIONES_TX)

  // Dos solicitudes con la misma clave llegaron a la vez: ya se cobro una sola vez.
  if (resultado.duplicado) return { ...resultado, simulado: true }

  await registrarAuditoria({
    usuarioId,
    rol,
    accion: ACCION_AUDITORIA,
    entidad: 'Recibo',
    entidadId: resultado.recibo.id,
    detalle: {
      folio: resultado.recibo.folio,
      monto: monto.toFixed(2),
      expensaId: expensa.id,
      periodo: expensa.periodo,
      inmuebleId: inmueble.id,
      inmueble: inmueble.codigo,
      copropietario: await nombreDelCopropietario(usuarioId),
      simulado: true
    },
    ip
  })

  return { ...resultado, simulado: true, mensaje: 'Pago simulado registrado' }
}

/** Respuesta de un reenvio. Una clave que ya uso otro departamento no se reutiliza ni revela su recibo. */
function respuestaPrevia(recibo, inmuebleId) {
  if (recibo.inmuebleId !== inmuebleId) {
    throw errorHttp('Esa clave de solicitud ya se uso en otro pago', 409, { codigo: 'CLAVE_EN_USO' })
  }
  return { ...respuestaDuplicada(recibo), simulado: true }
}

/** Nombre del copropietario vinculado al usuario (si no tiene, el del propio usuario). */
async function nombreDelCopropietario(usuarioId) {
  const usuario = await prisma.usuario.findUnique({
    where: { id: usuarioId },
    select: { nombre: true, apellido: true, copropietario: { select: { nombre: true, apellido: true } } }
  })
  const persona = usuario?.copropietario ?? usuario
  return persona ? `${persona.nombre} ${persona.apellido}`.trim() : null
}

/** Ultimos pagos QR simulados (para el administrador), a partir de la auditoria. */
async function listarRecientes() {
  const eventos = await prisma.historialAuditoria.findMany({
    where: { accion: ACCION_AUDITORIA },
    orderBy: { createdAt: 'desc' },
    take: LIMITE_RECIENTES
  })
  return {
    pagos: eventos.map((evento) => {
      const detalle = evento.detalle ?? {}
      return {
        folio: detalle.folio ?? null,
        monto: detalle.monto ?? null,
        periodo: detalle.periodo ?? null,
        inmueble: detalle.inmueble ?? null,
        copropietario: detalle.copropietario ?? null,
        fecha: evento.createdAt,
        reciboId: evento.entidadId
      }
    })
  }
}

module.exports = { pagarConQr, listarRecientes, referenciaQr, ACCION_AUDITORIA, PREFIJO_REFERENCIA }
