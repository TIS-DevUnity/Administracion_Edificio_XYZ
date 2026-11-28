"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DatosComunicado, ETIQUETAS_CANAL, obtenerErrorComunicado, obtenerVistaPreviaComunicado, enviarComunicado, VistaPreviaComunicado, ResumenEnvio } from "@/lib/comunicados";

interface Props {
  comunicadoId: string; datos: DatosComunicado; onVolver: () => void;
  onEnviado: (resumen: ResumenEnvio) => void;
}
export function VistaPreviaComunicadoDialog({ comunicadoId, datos, onVolver, onEnviado }: Props) {
  const [vista, setVista] = useState<VistaPreviaComunicado | null>(null);
  const [cargando, setCargando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    obtenerVistaPreviaComunicado(comunicadoId).then((r) => { if (vigente) setVista(r); })
      .catch((e: unknown) => { if (vigente) setError(obtenerErrorComunicado(e, "No se pudo preparar la vista previa.")); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [comunicadoId]);
  async function confirmarEnvio() {
    if (enviando || !vista?.puedeEnviar) return;
    setEnviando(true); setError("");
    try { const resultado = await enviarComunicado(comunicadoId); onEnviado(resultado.resumen); }
    catch (e) { setError(obtenerErrorComunicado(e, "No se pudo enviar el comunicado.")); }
    finally { setEnviando(false); }
  }
  // Estilos del sistema (client/CLAUDE.md): etiquetas en font-caption, texto en 13px.
  const claseLabel = "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
  return <div className="min-w-0 space-y-4 text-[13px] text-foreground">
    <div><p className="font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em]">Confirma el comunicado antes de enviarlo</p><p className="font-caption mt-1 text-[12px] leading-[1.3] text-muted-foreground">Esta revisión consulta los destinatarios actuales. El envío solo ocurre al confirmar.</p></div>
    <div className="space-y-3 rounded-lg border border-border bg-muted/30 p-4">
      <div><p className={claseLabel}>Título</p><p className="mt-1 font-medium [overflow-wrap:anywhere]">{datos.titulo.trim()}</p></div>
      <div><p className={claseLabel}>Mensaje</p><p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{datos.cuerpo.trim()}</p></div>
      <div><p className={`${claseLabel} mb-1`}>Canales</p><div className="flex flex-wrap gap-2">{datos.canales.map((c) => <Badge key={c} variant="outline" className="font-caption text-[11px]">{ETIQUETAS_CANAL[c]}</Badge>)}</div></div>
      {cargando ? <p className="text-muted-foreground">Calculando destinatarios…</p> : vista && <div className="flex items-center gap-2 border-t border-border pt-3"><Users className="size-4"/><strong className="tabular-nums">{vista.totalDestinatarios}</strong> destinatarios previstos <span className="text-muted-foreground">({vista.destinatariosModo === "TODOS" ? "todos los residentes vigentes" : "residentes seleccionados"})</span></div>}
      {vista && vista.sinOcupacionVigente > 0 && <p className="font-caption text-[12px] text-accent-secondary">{vista.sinOcupacionVigente} destinatario(s) ya no tienen ocupación vigente y serán omitidos.</p>}
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-destructive">{error}</p>}
    <div className="flex flex-col-reverse justify-end gap-2 sm:flex-row">
      <Button variant="outline" onClick={onVolver} disabled={enviando}><ArrowLeft/> Volver a editar</Button>
      <Button onClick={() => void confirmarEnvio()} disabled={cargando || enviando || !vista?.puedeEnviar}><Send/> {enviando ? "Enviando…" : "Confirmar y enviar"}</Button>
    </div>
  </div>;
}
