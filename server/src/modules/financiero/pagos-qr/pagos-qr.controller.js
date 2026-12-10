const service = require('./pagos-qr.service')
const { inmueblesPropios } = require('../../../middlewares/acceso-propio')

async function pagarConQr(req, res, next) {
  try {
    const { inmuebleId, expensaId } = req.body ?? {}
    // Se avisa de todo lo que falta de una vez, no campo por campo.
    const faltantes = [!inmuebleId ? 'inmuebleId' : null, !expensaId ? 'expensaId' : null].filter(Boolean)
    if (faltantes.length) {
      return res.status(400).json({ error: `Faltan campos obligatorios: ${faltantes.join(', ')}`, campos: faltantes })
    }
    // Solo puede pagar un departamento que ocupa hoy.
    const propios = await inmueblesPropios(req)
    if (!propios.includes(inmuebleId)) {
      return res.status(403).json({ error: 'Solo puede consultar su propia informacion', codigo: 'SOLO_INFORMACION_PROPIA' })
    }
    const resultado = await service.pagarConQr({
      inmuebleId,
      expensaId,
      claveSolicitud: req.get('Idempotency-Key'),
      usuarioId: req.usuario.id,
      rol: req.usuario.rol,
      ip: req.ip
    })
    res.status(resultado.duplicado ? 200 : 201).json(resultado)
  } catch (err) {
    next(err)
  }
}

async function listarRecientes(req, res, next) {
  try {
    res.json(await service.listarRecientes())
  } catch (err) {
    next(err)
  }
}

module.exports = { pagarConQr, listarRecientes }
