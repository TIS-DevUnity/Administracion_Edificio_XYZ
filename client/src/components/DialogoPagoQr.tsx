"use client";

import { useState } from "react";
import { CheckCircle2, Download, QrCode } from "lucide-react";

import { AlertaPermiso } from "@/components/AlertaPermiso";
import { descargarBlob } from "@/components/nomina/nomina-utils";
import { QrSimulado } from "@/components/QrSimulado";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { validarAccion, type RolNombre } from "@/lib/permissions";
import { mensajeErrorPago, misPagosService } from "@/services/misPagos.service";
import { etiquetaPeriodoQr, mensajeErrorPagoQr, pagosQrService, type PagoQrResultado } from "@/services/pagosQr.service";
import { formatCurrency } from "@/app/admin/morosidad/utils/morosidad";

const CLASE_TITULO_DIALOGO = "font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground";
const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";

/** Expensa que se va a pagar: los montos son los de GET /financiero/inmuebles/:id/saldo (capital + mora). */
export interface ExpensaAPagarQr {
  id: string;
  periodo: string;
  pendiente: string;
  pendienteExpensa?: string;
  pendienteMora?: string;
}

interface DialogoPagoQrProps {
  rol: RolNombre;
  inmuebleId: string;
  codigoInmueble: string;
  expensa: ExpensaAPagarQr;
  onCerrar: () => void;
  /** Se llama una vez registrado el pago, para que la pantalla recargue la deuda. */
  onPagado: () => void;
}

/**
 * Pago con QR SIMULADO (solo rol CONSULTA). Muestra la expensa y su monto exacto, un QR falso y el botón "Pagar".
 * El componente se monta al abrir: la clave de idempotencia se crea entonces y se reutiliza si el usuario reintenta,
 * así un doble clic o un reintento tras un fallo de red nunca cobra dos veces.
 */
export function DialogoPagoQr({ rol, inmuebleId, codigoInmueble, expensa, onCerrar, onPagado }: DialogoPagoQrProps) {
  const [strClave] = useState(() => misPagosService.nuevaClave());
  const [bolPagando, setBolPagando] = useState(false);
  const [resultado, setResultado] = useState<PagoQrResultado | null>(null);
  const [strError, setStrError] = useState("");
  const [strPermiso, setStrPermiso] = useState("");
  const [bolDescargando, setBolDescargando] = useState(false);

  const mora = Number(expensa.pendienteMora ?? 0);

  async function pagar() {
    if (bolPagando || resultado) return;
    const validacion = validarAccion(rol, "misPagos", "crear");
    if (!validacion.permitido) {
      setStrPermiso(validacion.mensaje);
      return;
    }
    setBolPagando(true);
    setStrError("");
    setStrPermiso("");
    try {
      const pago = await pagosQrService.pagarConQr(inmuebleId, expensa.id, strClave);
      setResultado(pago);
      onPagado();
    } catch (error) {
      setStrError(await mensajeErrorPagoQr(error));
    } finally {
      setBolPagando(false);
    }
  }

  async function descargarRecibo(reciboId: string, folio: string) {
    setBolDescargando(true);
    setStrError("");
    try {
      descargarBlob(await misPagosService.reciboPdf(reciboId), `recibo-${folio}.pdf`);
    } catch (error) {
      setStrError(await mensajeErrorPago(error, "No se pudo descargar el recibo. Intenta de nuevo."));
    } finally {
      setBolDescargando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => { if (!abierto && !bolPagando) onCerrar(); }}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle className={CLASE_TITULO_DIALOGO}>{resultado ? "Pago registrado" : "Pagar con QR"}</DialogTitle>
          <DialogDescription className="text-[13px] leading-[1.45] text-muted-foreground">
            {resultado
              ? `Tu expensa de ${etiquetaPeriodoQr(expensa.periodo)} quedó pagada.`
              : `Expensa de ${etiquetaPeriodoQr(expensa.periodo)} del departamento ${codigoInmueble}. Se paga completa, con su mora si la tiene.`}
          </DialogDescription>
        </DialogHeader>

        <p className="rounded-lg bg-accent-secondary/15 px-3 py-2 text-[13px] font-medium text-accent-secondary">
          Simulación: no se realizará ningún cobro real
        </p>

        {resultado ? (
          <div className="space-y-3">
            <p role="status" className="flex items-start gap-2 rounded-lg border border-success/20 bg-success-subtle px-3 py-2 text-[13px] text-success">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {resultado.duplicado ? "Este pago ya estaba registrado" : "Pago simulado registrado"}. Recibo{" "}
                <span className="font-medium tabular-nums">{resultado.recibo.folio}</span> por{" "}
                <span className="font-medium tabular-nums">{formatCurrency(Number(resultado.recibo.montoTotal))}</span>.
              </span>
            </p>
            <Button variant="outline" size="sm" cargando={bolDescargando} onClick={() => void descargarRecibo(resultado.recibo.id, resultado.recibo.folio)}>
              <Download className="h-4 w-4" /> Descargar recibo (PDF)
            </Button>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1.5 rounded-lg bg-muted/30 p-4 text-[13px]">
              <dt className="text-muted-foreground">Departamento</dt><dd className="font-medium text-foreground">{codigoInmueble}</dd>
              <dt className="text-muted-foreground">Periodo</dt><dd className="text-foreground">{etiquetaPeriodoQr(expensa.periodo)}</dd>
              <dt className="text-muted-foreground">Monto a pagar</dt>
              <dd className="font-medium tabular-nums text-foreground">
                {formatCurrency(Number(expensa.pendiente))}
                {mora > 0 && (
                  <span className={`${CLASE_AYUDA} block`}>
                    {formatCurrency(Number(expensa.pendienteExpensa ?? 0))} + <span className="text-destructive">mora {formatCurrency(mora)}</span>
                  </span>
                )}
              </dd>
            </dl>
            <div className="flex flex-col items-center gap-2">
              <QrSimulado semilla={expensa.id} className="h-44 w-44" />
              <p className={`${CLASE_AYUDA} flex items-center gap-1`}>
                <QrCode className="h-3 w-3" /> QR de demostración: presiona «Pagar» para simular el pago.
              </p>
            </div>
          </>
        )}

        {strPermiso && <AlertaPermiso mensaje={strPermiso} />}
        {strError && <p role="alert" className="rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive">{strError}</p>}

        <DialogFooter>
          {resultado ? (
            <Button onClick={onCerrar}>Cerrar</Button>
          ) : (
            <>
              <Button variant="outline" disabled={bolPagando} onClick={onCerrar}>Cancelar</Button>
              <Button cargando={bolPagando} onClick={() => void pagar()}>Pagar {formatCurrency(Number(expensa.pendiente))}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
