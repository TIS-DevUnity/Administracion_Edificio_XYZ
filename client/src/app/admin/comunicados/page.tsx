"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, FilePenLine, Megaphone, Plus, RefreshCcw, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { FormularioComunicadoDialog } from "@/components/comunicados/FormularioComunicadoDialog";
import { HistorialComunicados } from "@/components/comunicados/HistorialComunicados";
import { DetalleComunicadoDialog } from "@/components/comunicados/DetalleComunicadoDialog";
import {
  Comunicado, DatosComunicado, ResumenEnvio, crearBorradorComunicado, editarBorradorComunicado,
  eliminarBorradorComunicado, listarComunicados, obtenerComunicado, obtenerErrorComunicado,
} from "@/lib/comunicados";
import { normalizarRol, puedeEjecutar } from "@/lib/permissions";
import { useSesionActual } from "@/lib/session";

export default function ComunicadosPage() {
  const { usuario } = useSesionActual();
  const rol = normalizarRol(usuario?.rol ?? "CONSULTA");
  const puedeVer = puedeEjecutar(rol, "comunicados", "ver");
  const puedeGestionar = puedeEjecutar(rol, "comunicados", "crear");
  const [comunicados, setComunicados] = useState<Comunicado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState("");
  const [notificacion, setNotificacion] = useState("");
  const [formularioAbierto, setFormularioAbierto] = useState(false);
  const [borradorEditar, setBorradorEditar] = useState<Comunicado | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<Comunicado | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [errorDetalle, setErrorDetalle] = useState("");
  const [borradorEliminar, setBorradorEliminar] = useState<Comunicado | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga("");
    try {
      setComunicados(await listarComunicados());
    } catch (error) {
      setErrorCarga(obtenerErrorComunicado(error, "No fue posible consultar los comunicados."));
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    let activo = true;
    // La carga inicial es asíncrona; evita modificar estado de manera síncrona desde un effect.
    listarComunicados()
      .then((registros) => { if (activo) setComunicados(registros); })
      .catch((error: unknown) => {
        if (activo) setErrorCarga(obtenerErrorComunicado(error, "No fue posible consultar los comunicados."));
      })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, []);

  function abrirNuevo() {
    if (!puedeGestionar) return;
    setBorradorEditar(null);
    setFormularioAbierto(true);
  }

  function abrirEdicion(comunicado: Comunicado) {
    if (!puedeGestionar || comunicado.estado !== "BORRADOR") return;
    setBorradorEditar(comunicado);
    setFormularioAbierto(true);
  }

  async function guardar(datos: DatosComunicado): Promise<Comunicado> {
    if (!puedeGestionar) throw new Error("Permiso insuficiente para modificar comunicados.");
    const guardado = borradorEditar
      ? await editarBorradorComunicado(borradorEditar.id, datos)
      : await crearBorradorComunicado(datos);
    setNotificacion("Borrador guardado correctamente.");
    await cargar();
    return guardado;
  }

  async function comunicadoEnviado(resumen: ResumenEnvio) {
    setFormularioAbierto(false);
    setBorradorEditar(null);
    setNotificacion(`Envío finalizado: ${resumen.enviados} enviados, ${resumen.fallidos} fallidos y ${resumen.omitidos} omitidos. Estado: ${resumen.estado}.`);
    await cargar();
  }

  async function abrirDetalle(id: string) {
    setDetalleId(id);
    setDetalle(null);
    setErrorDetalle("");
    setCargandoDetalle(true);
    try {
      const respuesta = await obtenerComunicado(id);
      setDetalle(respuesta);
    } catch (error) {
      setErrorDetalle(obtenerErrorComunicado(error, "No se pudo consultar el detalle del comunicado."));
    } finally {
      setCargandoDetalle(false);
    }
  }

  function pedirEliminacion(comunicado: Comunicado) {
    if (!puedeGestionar || comunicado.estado !== "BORRADOR") return;
    setErrorEliminar("");
    setBorradorEliminar(comunicado);
  }

  async function confirmarEliminacion() {
    if (!borradorEliminar || !puedeGestionar || eliminando) return;
    setEliminando(true);
    setErrorEliminar("");
    try {
      await eliminarBorradorComunicado(borradorEliminar.id);
      setBorradorEliminar(null);
      setNotificacion("Borrador eliminado correctamente.");
      await cargar();
    } catch (error) {
      setErrorEliminar(obtenerErrorComunicado(error, "No fue posible eliminar el borrador."));
    } finally {
      setEliminando(false);
    }
  }

  // BUG-007: segunda barrera visual, además de las restricciones del backend.
  // Consulta/Directorio pueden consultar ENVIADO y FALLIDO según HU10, nunca BORRADOR.
  const comunicadosVisibles = puedeGestionar
    ? comunicados
    : comunicados.filter((comunicado) => comunicado.estado !== "BORRADOR");
  const borradores = comunicadosVisibles.filter((comunicado) => comunicado.estado === "BORRADOR").length;
  const enviados = comunicadosVisibles.filter((comunicado) => comunicado.estado === "ENVIADO").length;
  const fallidos = comunicadosVisibles.filter((comunicado) => comunicado.estado === "FALLIDO").length;

  if (!puedeVer) return <div className="px-4 py-6 sm:px-6"><div role="alert" className="rounded-lg border border-border p-4 text-[13px] text-muted-foreground">No tienes permisos para consultar el historial de comunicados.</div></div>;

  return (
    // El título "Comunicados" ya lo pone el layout (único H1 de la pantalla).
    <div className="space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <p className="max-w-2xl text-[13px] leading-[1.45] text-muted-foreground">Redacta avisos y consulta el historial de comunicaciones del edificio.</p>
        {puedeGestionar && <Button className="w-full md:w-auto" onClick={abrirNuevo}><Plus /> Nuevo comunicado</Button>}
      </div>

      <div className={`grid gap-3 sm:grid-cols-2 ${puedeGestionar ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
        {[
          { titulo: puedeGestionar ? "Total" : "Total emitidos", numero: comunicadosVisibles.length, icono: Megaphone },
          ...(puedeGestionar ? [{ titulo: "Borradores", numero: borradores, icono: FilePenLine }] : []),
          { titulo: "Enviados", numero: enviados, icono: Send },
          { titulo: "Fallidos", numero: fallidos, icono: AlertTriangle },
        ].map(({ titulo, numero, icono: Icono }) => (
          <Card key={titulo} className="shadow-sm">
            <CardContent className="flex items-center justify-between p-5">
              <div>
                <p className="font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground">{titulo}</p>
                <p className="font-title mt-2 text-[24px] font-bold leading-[1.2] tracking-[-0.015em] tabular-nums text-foreground">{numero}</p>
              </div>
              <Icono className="size-5 text-muted-foreground" />
            </CardContent>
          </Card>
        ))}
      </div>

      {notificacion && <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-success/20 bg-success-subtle px-3 py-2 text-[13px] text-success"><span>{notificacion}</span><button type="button" aria-label="Cerrar aviso" onClick={() => setNotificacion("")} className="shrink-0 font-medium">Cerrar</button></div>}
      {!puedeGestionar && <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[13px] text-muted-foreground">Tu perfil tiene acceso de solo lectura al historial de comunicados emitidos.</p>}
      {puedeGestionar && <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-[13px] text-muted-foreground">Puedes redactar comunicados, seleccionar destinatarios, revisar la vista previa y confirmar el envío por los canales elegidos.</p>}

      <Card className="shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border pb-4">
          <CardTitle className="font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground">Historial de comunicados</CardTitle>
          <Button type="button" variant="outline" size="sm" onClick={() => void cargar()} disabled={cargando}><RefreshCcw className={cargando ? "animate-spin" : ""} /> Actualizar</Button>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          {errorCarga && <div role="alert" className="flex flex-col gap-2 rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive"><span>{errorCarga}</span><Button variant="outline" size="sm" className="self-start" onClick={() => void cargar()}>Reintentar</Button></div>}
          {cargando ? <div className="py-16 text-center text-[13px] text-muted-foreground">Cargando historial de comunicados...</div> : !errorCarga && (
            <HistorialComunicados comunicados={comunicadosVisibles} puedeGestionar={puedeGestionar} onVer={(id) => void abrirDetalle(id)} onEditar={abrirEdicion} onEliminar={pedirEliminacion} />
          )}
        </CardContent>
      </Card>

      {formularioAbierto && <FormularioComunicadoDialog key={borradorEditar?.id ?? "nuevo"} abierto={formularioAbierto} comunicado={borradorEditar} onCerrar={() => { setFormularioAbierto(false); setBorradorEditar(null); }} onGuardar={guardar} onEnviado={(resumen) => void comunicadoEnviado(resumen)} />}
      <DetalleComunicadoDialog abierto={detalleId !== null} cargando={cargandoDetalle} comunicado={detalle} error={errorDetalle} onCerrar={() => setDetalleId(null)} />
      <Dialog open={borradorEliminar !== null} onOpenChange={(abierto) => { if (!abierto && !eliminando) setBorradorEliminar(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">Eliminar borrador</DialogTitle>
            <DialogDescription className="min-w-0 text-[13px] leading-[1.45] text-muted-foreground [overflow-wrap:anywhere]">¿Deseas eliminar el comunicado «{borradorEliminar?.titulo}»? Esta acción no se puede deshacer.</DialogDescription>
          </DialogHeader>
          {errorEliminar && <p role="alert" className="text-[13px] text-destructive">{errorEliminar}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={eliminando} onClick={() => setBorradorEliminar(null)}>Cancelar</Button>
            <Button variant="destructive" cargando={eliminando} onClick={() => void confirmarEliminacion()}><Trash2 /> Eliminar borrador</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
