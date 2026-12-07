const { Router } = require('express')
const { autenticar } = require('../../../middlewares/auth.middleware')
const { autorizar } = require('../../../middlewares/rbac.middleware')
const controller = require('./pagos-qr.controller')

const router = Router()

// Paga el copropietario (rol CONSULTA, solo de sus inmuebles); el administrador y el directorio ven los recientes.
const PAGAR = autorizar('CONSULTA')
const SUPERVISION = autorizar('ADMINISTRADOR', 'DIRECTORIO')

/**
 * @openapi
 * /api/financiero/pagos-qr:
 *   post:
 *     summary: El copropietario (rol CONSULTA) paga con un QR SIMULADO la expensa pendiente mas antigua de su departamento
 *     description: |
 *       No hay pasarela de pago: todo es simulado, pero el pago queda registrado como uno real (recibo, pago,
 *       estado de la expensa, caja y auditoria) con metodoPago TRANSFERENCIA y referencia
 *       `QR-SIMULADO-<8 caracteres del id de la expensa>`. Cada pago cancela UNA sola expensa completa, con su
 *       monto y toda su mora; nunca es parcial ni cubre varios meses. Debe ser la expensa pendiente mas antigua
 *       (si se debe un mes anterior, se paga primero ese). Las expensas en un plan de pagos se rechazan.
 *       La cabecera `Idempotency-Key` es obligatoria: reenviar la misma solicitud no cobra dos veces
 *       (responde 200 con `duplicado: true`).
 *     tags: [Financiero]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: true
 *         schema: { type: string, maxLength: 90 }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [inmuebleId, expensaId]
 *             properties:
 *               inmuebleId: { type: string }
 *               expensaId: { type: string }
 *     responses:
 *       201: { description: "Pago simulado registrado: { recibo, simulado: true, mensaje, estadoPago, aplicaciones, ... }" }
 *       200: { description: "Ese pago ya estaba registrado: { duplicado: true, simulado: true, recibo }" }
 *       400: { description: Faltan datos o la clave de solicitud es invalida }
 *       403: { description: "No es un inmueble del usuario (SOLO_INFORMACION_PROPIA) o no tiene el rol CONSULTA" }
 *       404: { description: Inmueble o expensa no encontrados }
 *       409: { description: "EXPENSA_EN_PLAN, EXPENSA_SIN_DEUDA, ORDEN_DE_PAGO, CLAVE_EN_USO u otra regla de pago" }
 */
router.post('/', autenticar, PAGAR, controller.pagarConQr)

/**
 * @openapi
 * /api/financiero/pagos-qr/recientes:
 *   get:
 *     summary: Ultimos 20 pagos hechos con QR simulado (administrador y directorio)
 *     description: Se leen de la auditoria (accion PAGO_QR_SIMULADO), del mas reciente al mas antiguo.
 *     tags: [Financiero]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: "{ pagos: [{ folio, monto, periodo, inmueble, copropietario, fecha, reciboId }] }" }
 */
router.get('/recientes', autenticar, SUPERVISION, controller.listarRecientes)

module.exports = router
