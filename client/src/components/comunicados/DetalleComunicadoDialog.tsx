"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Clock3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Comunicado, ETIQUETAS_CANAL, ETIQUETAS_ESTADO, FilaResultado, ResumenEnvio, fechaComunicado, obtenerResultadoComunicado, obtenerErrorComunicado } from "@/lib/comunicados";

// Estilos del sistema (client/CLAUDE.md): etiquetas y encabezados de tabla en font-caption.
const CLASE_LABEL = "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_HEADER = "font-caption text-[11px] font-medium uppercase tracking-[0.01em] text-muted-foreground";

interface Props { abierto: boolean; cargando: boolean; comunicado: Comunicado | null; error: string; onCerrar: () => void; }
export function DetalleComunicadoDialog({ abierto, cargando, comunicado, error, onCerrar }: Props) {
  const [resumen, setResumen] = useState<ResumenEnvio | null>(null);
  const [filas, setFilas] = useState<FilaResultado[]>([]);
  const [errorResultado, setErrorResultado] = useState("");
  const [resultadoComunicadoId, setResultadoComunicadoId] = useState<string | null>(null);
  const comunicadoId = comunicado?.id;
  const comunicadoEstado = comunicado?.estado;

  useEffect(() => {
    if (!abierto || !comunicadoId || comunicadoEstado === "BORRADOR") return;

    let activo = true;
    obtenerResultadoComunicado(comunicadoId)
      .then((r) => {
        if (!activo) return;
        setResumen(r.resumen);
        setFilas(r.destinatarios);
        setErrorResultado("");
        setResultadoComunicadoId(comunicadoId);
      })
      .catch((e: unknown) => {
        if (!activo) return;
        setErrorResultado(obtenerErrorComunicado(e, "No se pudo consultar el resultado del envío."));
        setResultadoComunicadoId(comunicadoId);
      });

    return () => { activo = false; };
  }, [abierto, comunicadoId, comunicadoEstado]);

  const resultadoActual = resultadoComunicadoId === comunicadoId;
  return <Dialog open={abierto} onOpenChange={(open) => { if (!open) onCerrar(); }}><DialogContent className="max-h-[90vh] min-w-0 overflow-x-hidden overflow-y-auto sm:max-w-2xl">
    <DialogHeader><DialogTitle className="font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">Detalle del comunicado</DialogTitle><DialogDescription className="text-[13px] leading-[1.45] text-muted-foreground">Contenido, estado y resultado de entrega por destinatario y canal.</DialogDescription></DialogHeader>
    {cargando ? <p className="py-8 text-center text-[13px] text-muted-foreground">Cargando comunicado…</p> : error ? <p role="alert" className="rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive">{error}</p> : comunicado && <div className="min-w-0 space-y-4 text-[13px] text-foreground">
      <div><p className={CLASE_LABEL}>Título</p><p className="mt-1 font-medium [overflow-wrap:anywhere]">{comunicado.titulo}</p></div>
      <div><p className={CLASE_LABEL}>Mensaje</p><p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 [overflow-wrap:anywhere]">{comunicado.cuerpo}</p></div>
      <div className="grid gap-3 sm:grid-cols-2"><div><p className={`${CLASE_LABEL} mb-1`}>Estado</p><Badge className="font-caption bg-muted text-[11px] text-muted-foreground">{ETIQUETAS_ESTADO[comunicado.estado]}</Badge></div><div><p className={CLASE_LABEL}>Destinatarios</p><p className="mt-1 tabular-nums">{comunicado.totalDestinatarios ?? "Pendiente de envío"}</p></div><div><p className={CLASE_LABEL}>Creado por</p><p className="mt-1">{comunicado.creadoPor ? `${comunicado.creadoPor.nombre} ${comunicado.creadoPor.apellido}` : "No disponible"}</p></div><div><p className={CLASE_LABEL}>Fecha de creación</p><p className="mt-1 tabular-nums">{fechaComunicado(comunicado.createdAt)}</p></div><div className="sm:col-span-2"><p className={`${CLASE_LABEL} mb-1`}>Canales</p><div className="flex flex-wrap gap-2">{comunicado.canales.map((c) => <Badge key={c} variant="outline" className="font-caption text-[11px]">{ETIQUETAS_CANAL[c]}</Badge>)}</div></div>{comunicado.enviadoEn && <div className="sm:col-span-2"><p className={`${CLASE_LABEL} flex items-center gap-1`}><Clock3 className="size-3"/> Fecha de envío / intento</p><p className="mt-1 tabular-nums">{fechaComunicado(comunicado.enviadoEn)}</p></div>}</div>
      {comunicado.estado === "FALLIDO" && <div className="rounded-lg border border-destructive/20 bg-danger-subtle p-3"><p className="flex items-center gap-2 font-medium text-destructive"><AlertTriangle className="size-4"/> Motivo del fallo</p><p className="mt-1 [overflow-wrap:anywhere]">{comunicado.causaFallo || "El servidor no proporcionó una causa."}</p></div>}
      {comunicado.estado !== "BORRADOR" && <section className="space-y-2"><h3 className="font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground">Resultado del envío</h3>{resultadoActual && resumen ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{t:"Destinatarios",n:resumen.totalDestinatarios},{t:"Enviados",n:resumen.enviados},{t:"Fallidos",n:resumen.fallidos},{t:"Omitidos",n:resumen.omitidos}].map((x) => <div key={x.t} className="rounded-lg border border-border p-3"><p className={CLASE_LABEL}>{x.t}</p><p className="font-title mt-1 text-[20px] font-bold leading-[1.2] tracking-[-0.015em] tabular-nums">{x.n}</p></div>)}</div> : !resultadoActual && <p className="font-caption text-[12px] text-muted-foreground">Cargando resultados…</p>}{resultadoActual && errorResultado && <p role="alert" className="text-[12px] text-destructive">{errorResultado}</p>}
        {resultadoActual && filas.length > 0 && <div className="max-h-64 overflow-auto rounded-lg border border-border"><table className="w-full text-left text-[12px]"><thead className="sticky top-0 bg-muted"><tr><th className={`${CLASE_HEADER} p-2`}>Residente</th><th className={`${CLASE_HEADER} p-2`}>Canal</th><th className={`${CLASE_HEADER} p-2`}>Destino</th><th className={`${CLASE_HEADER} p-2`}>Estado / motivo</th></tr></thead><tbody>{filas.map((f,i) => <tr key={`${f.copropietarioId ?? f.nombre}-${f.canal}-${i}`} className="border-t border-border"><td className="p-2">{f.nombre}</td><td className="p-2">{ETIQUETAS_CANAL[f.canal]}</td><td className="p-2 [overflow-wrap:anywhere]">{f.destinoReal || f.email || f.telefono || "—"}</td><td className="p-2"><Badge className={`font-caption text-[11px] ${f.estado === "ENVIADO" ? "bg-success-subtle text-success" : f.estado === "FALLIDO" ? "bg-danger-subtle text-destructive" : "bg-muted text-muted-foreground"}`}>{f.estado}</Badge>{f.motivo && <p className="font-caption mt-1 max-w-52 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{f.motivo}</p>}</td></tr>)}</tbody></table></div>}
      </section>}
    </div>}
    <DialogFooter><Button variant="outline" onClick={onCerrar}>Cerrar</Button></DialogFooter>
  </DialogContent></Dialog>;
}
