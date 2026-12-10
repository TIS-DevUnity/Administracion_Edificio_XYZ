import axios from "axios";
import { api } from "@/lib/api";
import { mensajeErrorPago } from "@/services/misPagos.service";

// Pago con QR SIMULADO. Backend: POST /financiero/pagos-qr (solo CONSULTA, solo sus departamentos) y
// GET /financiero/pagos-qr/recientes (ADMINISTRADOR y DIRECTORIO). No hay pasarela: el pago queda registrado
// como uno real (recibo, pago, caja y auditoría) con la referencia "QR-SIMULADO-...".

export interface ReciboPagoQr {
  id: string;
  folio: string;
  montoTotal: string;
  metodoPago: string;
  referencia: string | null;
  fechaPago: string;
  tieneComprobante: boolean;
  urlPdf: string;
}

export interface PagoQrResultado {
  recibo: ReciboPagoQr;
  simulado: true;
  /** true si la solicitud ya estaba registrada (reintento con la misma clave): no se cobró de nuevo. */
  duplicado?: boolean;
  mensaje: string;
  estadoPago?: string;
  saldoFavor?: string;
}

export interface PagoQrReciente {
  folio: string | null;
  monto: string | null;
  periodo: string | null;
  inmueble: string | null;
  copropietario: string | null;
  fecha: string;
  reciboId: string;
}

/** "2026-12" → "Diciembre 2026". */
export function etiquetaPeriodoQr(periodo: string | null | undefined): string {
  if (!periodo) return "—";
  const [anio, mes] = periodo.split("-").map(Number);
  if (!anio || !mes) return periodo;
  const texto = new Intl.DateTimeFormat("es-BO", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(anio, mes - 1, 15)));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Errores de caja y bancos que el copropietario no puede resolver: se muestra un mensaje general. */
const CODIGOS_DE_CAJA = ["PERIODO_CERRADO", "CUENTA_INACTIVA", "CUENTA_INCOMPATIBLE", "CUENTA_POR_DEFECTO_FALTANTE", "ASIENTO_CONCILIADO"];

/** Mensaje en español para un error de POST /financiero/pagos-qr. */
export async function mensajeErrorPagoQr(error: unknown): Promise<string> {
  if (axios.isAxiosError(error) && error.response) {
    const { codigo, detalle } = (error.response.data ?? {}) as { codigo?: string; detalle?: { periodoPendiente?: string } };
    switch (codigo) {
      case "EXPENSA_EN_PLAN":
        return "Esta expensa está en un plan de pagos y se cobra por cuotas: no se puede pagar con QR.";
      case "ORDEN_DE_PAGO":
        return detalle?.periodoPendiente
          ? `Primero debe pagar el mes anterior (${etiquetaPeriodoQr(detalle.periodoPendiente)}): los pagos se hacen del mes más antiguo al más nuevo.`
          : "Primero debe pagar el mes anterior: los pagos se hacen del mes más antiguo al más nuevo.";
      case "EXPENSA_SIN_DEUDA":
        return "Esta expensa ya no tiene deuda pendiente. Actualiza la pantalla para ver tu deuda al día.";
      case "SOLO_INFORMACION_PROPIA":
        return "Solo puedes pagar los departamentos que ocupas.";
      case "CLAVE_EN_USO":
        return "No se pudo completar el pago. Cierra esta ventana e inténtalo de nuevo.";
      default:
        if (codigo && CODIGOS_DE_CAJA.includes(codigo)) {
          return "No se pudo registrar el pago por un problema con la caja del edificio. Comunícate con la administración.";
        }
    }
  }
  return mensajeErrorPago(error, "No se pudo registrar el pago. Intenta de nuevo.");
}

export const pagosQrService = {
  /** Paga con QR simulado la expensa pendiente más antigua. La misma clave en un reintento no cobra dos veces. */
  async pagarConQr(inmuebleId: string, expensaId: string, claveSolicitud: string): Promise<PagoQrResultado> {
    const { data } = await api.post<PagoQrResultado>(
      "/financiero/pagos-qr",
      { inmuebleId, expensaId },
      { headers: { "Idempotency-Key": claveSolicitud } }
    );
    return data;
  },

  /** Últimos 20 pagos hechos con QR simulado (administrador y directorio). */
  async listarRecientes(signal?: AbortSignal): Promise<PagoQrReciente[]> {
    const { data } = await api.get<{ pagos: PagoQrReciente[] }>("/financiero/pagos-qr/recientes", { signal });
    return data.pagos;
  },
};
