"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cajaBancosService } from "@/services/caja-bancos.service";
import type { Comprobacion, ExtractoEntrada, MovimientoCaja, TipoMovimientoCaja } from "@/types/caja-bancos";
import { dinero, fechaLegible, mensajeError, montoValido } from "@/components/caja-bancos/format";

interface Props { movimiento: MovimientoCaja | null; onClose: () => void; administrador: boolean; }
// Estilos del sistema (client/CLAUDE.md): mismo campo, etiqueta y textos que el resto de las pantallas.
const estilosInput = "h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus:border-primary focus:ring-4 focus:ring-primary/15";
const CLASE_LABEL = "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_TITULO = "font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground";

export default function DetalleConciliacion({ movimiento, onClose, administrador }: Props) {
  const qc = useQueryClient();
  const [extracto, setExtracto] = useState<ExtractoEntrada>({ fecha: "", monto: "", tipo: "INGRESO", referencia: "", observacion: "" });
  const [resultado, setResultado] = useState<Comprobacion | null>(null);
  const [error, setError] = useState("");
  const id = movimiento?.id ?? "";
  const detalle = useQuery({ queryKey: ["hu7", "detalle", id], queryFn: () => cajaBancosService.detalleMovimiento(id), enabled: Boolean(id) });

  useEffect(() => {
    if (!movimiento) return;
    // Reiniciar únicamente cuando se abre otro asiento (evita resultados viejos).
    const nuevo: ExtractoEntrada = { fecha: movimiento.fecha, monto: movimiento.monto, tipo: movimiento.tipo, referencia: movimiento.referencia ?? "", observacion: movimiento.observacion ?? "" };
    queueMicrotask(() => { setExtracto(nuevo); setResultado(null); setError(""); });
  }, [movimiento?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const comprobar = useMutation({ mutationFn: () => cajaBancosService.comprobar(id, extracto), onSuccess: setResultado, onError: e => { setResultado(null); setError(mensajeError(e)); } });
  const conciliar = useMutation({
    mutationFn: () => cajaBancosService.conciliar(id, extracto),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["hu7"] }); setError(""); onClose(); },
    onError: e => setError(mensajeError(e)),
  });
  const observacion = useMutation({
    mutationFn: () => cajaBancosService.observacion(id, extracto.observacion ?? ""),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ["hu7"] }); setError("Observación guardada."); },
    onError: e => setError(mensajeError(e)),
  });
  const ocupado = comprobar.isPending || conciliar.isPending || observacion.isPending;
  const bloqueado = Boolean(movimiento?.bloqueado || movimiento?.estado === "CONCILIADO");
  const entradaValida = /^\d{4}-\d{2}-\d{2}$/.test(extracto.fecha) && montoValido(extracto.monto, false);
  const cambiar = (campo: keyof ExtractoEntrada, valor: string) => { setExtracto(p => ({ ...p, [campo]: valor })); setResultado(null); setError(""); };

  return <Dialog open={Boolean(movimiento)} onOpenChange={open => { if (!open && !ocupado) onClose(); }}>
    <DialogContent showCloseButton={!ocupado} className="max-h-[90vh] max-w-[calc(100%-1rem)] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle className="font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">Detalle y conciliación del movimiento</DialogTitle></DialogHeader>
      {detalle.isLoading ? <p className="text-[13px] text-muted-foreground">Cargando detalle...</p> : detalle.isError ? <p role="alert" className="rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive">{mensajeError(detalle.error)}</p> : detalle.data && <>
        <div className="grid gap-2 rounded-lg border border-border p-3 text-[13px] text-foreground sm:grid-cols-2">
          <p><span className="text-muted-foreground">Concepto:</span> {detalle.data.movimiento.concepto}</p>
          <p><span className="text-muted-foreground">Cuenta:</span> {detalle.data.movimiento.cuenta.nombre}</p>
          <p><span className="text-muted-foreground">Fecha:</span> {fechaLegible(detalle.data.movimiento.fecha)}</p>
          <p><span className="text-muted-foreground">Importe:</span> {dinero(detalle.data.movimiento.monto)}</p>
          <p><span className="text-muted-foreground">Tipo:</span> {detalle.data.movimiento.tipo}</p>
          <p><span className="text-muted-foreground">Referencia:</span> {detalle.data.movimiento.referencia ?? "Sin referencia"}</p>
          <p><span className="text-muted-foreground">Origen:</span> {detalle.data.origen.tipo}</p>
          <p><span className="text-muted-foreground">Estado:</span> {detalle.data.movimiento.estadoEtiqueta ?? detalle.data.movimiento.estado}</p>
          <p><span className="text-muted-foreground">Registrado por:</span> {detalle.data.registradoPor ? `${detalle.data.registradoPor.nombre ?? ""} ${detalle.data.registradoPor.apellido ?? ""}` : "Sin asignar"}</p>
          <p><span className="text-muted-foreground">Conciliado por:</span> {detalle.data.conciliadoPor ? `${detalle.data.conciliadoPor.nombre ?? ""} ${detalle.data.conciliadoPor.apellido ?? ""}` : "No conciliado"}</p>
        </div>
        {detalle.data.extracto.fecha && <div className="font-caption rounded-lg border border-border bg-muted/30 p-3 text-[12px] text-muted-foreground">Última comparación: {fechaLegible(detalle.data.extracto.fecha)} · {dinero(detalle.data.extracto.monto)} · Diferencia {dinero(detalle.data.extracto.diferencia)}</div>}
        {administrador && !bloqueado && <>
          <div className="border-t border-border pt-3"><h3 className={CLASE_TITULO}>Comparar con extracto / arqueo real</h3><p className={`${CLASE_AYUDA} mt-1`}>Comprueba antes de conciliar. Si algún dato no coincide, se dejará pendiente de revisión.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1"><span className={CLASE_LABEL}>Fecha del extracto</span><input aria-label="Fecha del extracto" className={estilosInput} type="date" value={extracto.fecha} onChange={e => cambiar("fecha", e.target.value)}/></label>
            <label className="flex flex-col gap-1"><span className={CLASE_LABEL}>Monto (Bs)</span><input aria-label="Monto del extracto" className={`${estilosInput} text-right tabular-nums`} inputMode="decimal" value={extracto.monto} onChange={e => cambiar("monto", e.target.value)}/></label>
            <label className="flex flex-col gap-1"><span className={CLASE_LABEL}>Tipo</span><select className={estilosInput} value={extracto.tipo} onChange={e => cambiar("tipo", e.target.value as TipoMovimientoCaja)}><option value="INGRESO">Ingreso</option><option value="EGRESO">Egreso</option></select></label>
            <label className="flex flex-col gap-1"><span className={CLASE_LABEL}>Referencia</span><input className={estilosInput} maxLength={200} value={extracto.referencia ?? ""} onChange={e => cambiar("referencia", e.target.value)}/></label>
          </div>
          <label className="flex flex-col gap-1"><span className={CLASE_LABEL}>Observación {resultado && !resultado.coincide ? "(obligatoria para diferencias)" : "(opcional)"}</span><textarea className={`${estilosInput} h-auto min-h-20 py-2`} maxLength={500} value={extracto.observacion ?? ""} onChange={e => cambiar("observacion", e.target.value)}/></label>
          {resultado && <div className={`rounded-lg border p-3 text-[13px] ${resultado.coincide ? "border-success/20 bg-success-subtle text-success" : "border-accent-secondary/30 bg-accent-secondary/10 text-accent-secondary"}`}>
            <p className="font-medium">{resultado.coincide ? "Coincide con el extracto" : "Se encontraron diferencias"}</p>
            {resultado.diferencias.map((d, i) => <p key={i} className="font-caption mt-1 text-[12px]">{d.campo}: sistema {String(d.nuestro ?? "(vacío)")} / extracto {String(d.banco ?? "(vacío)")}</p>)}
          </div>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={ocupado || !entradaValida} onClick={() => { setError(""); comprobar.mutate(); }}>{comprobar.isPending ? "Comparando..." : "Comprobar"}</Button>
            <Button variant="outline" disabled={ocupado || !(extracto.observacion ?? "").trim()} onClick={() => observacion.mutate()}>Guardar observación</Button>
            <Button disabled={ocupado || !resultado || !resultado.puedeConciliar || (!resultado.coincide && !(extracto.observacion ?? "").trim())} onClick={() => {
              if (window.confirm(resultado?.coincide ? "¿Confirmar conciliación de este movimiento?" : "¿Registrar el movimiento CON DIFERENCIA, pendiente de revisión?")) conciliar.mutate();
            }}>{conciliar.isPending ? "Guardando..." : resultado?.coincide ? "Confirmar conciliación" : "Registrar diferencia"}</Button>
          </div>
        </>}
        {bloqueado && <p className="font-caption rounded-lg border border-border bg-muted/30 p-2 text-[12px] text-muted-foreground">El movimiento está conciliado o pertenece a un período cerrado. Solo lectura.</p>}
        <div className="border-t border-border pt-3"><h3 className={CLASE_TITULO}>Historial de operaciones</h3>{detalle.data.historial.length === 0 ? <p className={`${CLASE_AYUDA} mt-1`}>Sin eventos previos.</p> : <div className="mt-2 max-h-36 space-y-1 overflow-y-auto">{detalle.data.historial.map(ev => <p className="font-caption text-[12px] text-muted-foreground" key={ev.id}>{fechaLegible(ev.fecha)} · {ev.operacion} · {ev.resultado} · {ev.usuario ? `${ev.usuario.nombre ?? ""} ${ev.usuario.apellido ?? ""}` : "Sin usuario"}</p>)}</div>}</div>
      </>}
      {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive">{error}</p>}
    </DialogContent>
  </Dialog>;
}
