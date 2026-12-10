"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CajaBancosProvider } from "@/components/caja-bancos/CajaBancosProvider";
import { cajaBancosService } from "@/services/caja-bancos.service";
import { dinero, fechaLegible, mensajeError, mesActual } from "@/components/caja-bancos/format";
import { useSesionActual } from "@/lib/session";
import { normalizarRol } from "@/lib/permissions";
import { Button } from "@/components/ui/button";

// Estilos del sistema (client/CLAUDE.md): mismas clases que el resto de las pantallas.
const input = "h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus:border-primary focus:ring-4 focus:ring-primary/15";
const CLASE_LABEL = "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_TITULO = "font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground";
const CLASE_ERROR = "rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive";
const CLASE_SECCION = "rounded-lg border border-border bg-card p-5 shadow-sm";
const CLASE_DETALLE = "font-caption text-[12px] text-muted-foreground";
function HistorialCierres() {
  const { usuario } = useSesionActual();
  const administrador = usuario ? normalizarRol(usuario.rol) === "ADMINISTRADOR" : false;
  const qc = useQueryClient();
  const [periodo, setPeriodo] = useState(mesActual);
  const [pagina, setPagina] = useState(1);
  const [paginaEventos, setPaginaEventos] = useState(1);
  const [seleccion, setSeleccion] = useState("");
  const [observacion, setObservacion] = useState("");
  const [confirmar, setConfirmar] = useState<string[]>([]);
  const [mensaje, setMensaje] = useState("");
  const preview = useQuery({ queryKey: ["hu7", "previa", periodo], queryFn: () => cajaBancosService.vistaPreviaCierre(periodo) });
  const cierres = useQuery({ queryKey: ["hu7", "cierres", pagina], queryFn: () => cajaBancosService.cierres(pagina, 10) });
  const eventos = useQuery({ queryKey: ["hu7", "eventos", periodo, paginaEventos], queryFn: () => cajaBancosService.eventos({ periodo, pagina: paginaEventos, porPagina: 10 }) });
  const detalle = useQuery({ queryKey: ["hu7", "cierre", seleccion], queryFn: () => cajaBancosService.detalleCierre(seleccion), enabled: Boolean(seleccion) });
  const cerrar = useMutation({
    mutationFn: () => cajaBancosService.cerrar(periodo, confirmar, observacion),
    onSuccess: async r => { setMensaje(r.mensaje); setConfirmar([]); setObservacion(""); await qc.invalidateQueries({ queryKey: ["hu7"] }); },
    onError: e => setMensaje(mensajeError(e)),
  });
  const p = preview.data;
  const cuentasConDiferencia = p?.cuentas.filter(c => c.requiereConfirmacion) ?? [];
  const listo = Boolean(administrador && p?.puedeCerrar && cuentasConDiferencia.every(c => confirmar.includes(c.cuenta.id)));
  // El H1 de la pantalla lo pone el layout ("Finanzas"); aquí va el subtítulo de la vista.
  return <div className="space-y-5 px-4 py-6 text-[13px] text-foreground sm:px-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-title text-[20px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">Cierre mensual e historial</h2>
        <p className="mt-1 text-[13px] leading-[1.45] text-muted-foreground">Revisión previa, cierres inalterables, responsables y resultados históricos.</p>
      </div>
      <div className="flex gap-2"><Button asChild variant="outline"><Link href="/admin/finanzas/conciliacion">Conciliación</Link></Button><Button asChild variant="outline"><Link href="/admin/finanzas/flujo-caja">Gráficos</Link></Button></div>
    </header>

    <section className={CLASE_SECCION}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1"><label className={CLASE_LABEL} htmlFor="periodo-revision">Período de revisión</label><input id="periodo-revision" className={`${input} sm:w-48`} type="month" value={periodo} onChange={e => { setPeriodo(e.target.value); setConfirmar([]); setMensaje(""); setPaginaEventos(1); }}/></div>
        <Button size="sm" variant="outline" className="h-9" onClick={() => preview.refetch()} disabled={preview.isFetching}>Actualizar validación</Button>
      </div>
      {preview.isLoading && <p className="mt-3 text-muted-foreground">Validando período...</p>}
      {preview.isError && <p role="alert" className={`${CLASE_ERROR} mt-3`}>{mensajeError(preview.error)}</p>}
      {p && <div className="mt-4 space-y-3">
        <div className="flex flex-wrap gap-3"><span className="rounded-lg bg-muted px-3 py-2">Pendientes: <span className="font-medium tabular-nums">{p.sinResolver.pendientes}</span></span><span className="rounded-lg bg-muted px-3 py-2">Con diferencia: <span className="font-medium tabular-nums">{p.sinResolver.conDiferencia}</span></span><span className="rounded-lg bg-muted px-3 py-2">{p.mesTerminado ? "Mes terminado" : "Mes sin terminar"}</span></div>
        {p.bloqueos.length > 0 && <div role="alert" className="rounded-lg border border-accent-secondary/30 bg-accent-secondary/10 p-3 text-accent-secondary"><p className="font-medium">No se puede cerrar el período</p>{p.bloqueos.map((b,i) => <p className="font-caption mt-1 text-[12px]" key={`${b.codigo}-${i}`}>{b.mensaje} ({b.codigo})</p>)}</div>}
        {p.sinResolver.movimientos.length > 0 && <div><h3 className={CLASE_TITULO}>Movimientos por resolver</h3><div className="mt-2 max-h-48 overflow-auto rounded-lg border border-border p-2">{p.sinResolver.movimientos.map(m => <p className="mb-1 text-[12px] tabular-nums" key={m.id}>{fechaLegible(m.fecha)} · {m.concepto} · {m.estado} · {dinero(m.monto)}</p>)}{p.sinResolver.hayMas && <p className={CLASE_DETALLE}>Hay más movimientos; consulta el listado completo.</p>}</div></div>}
        {administrador && p.puedeCerrar && <div className="space-y-3 rounded-lg border border-border p-3"><p className={CLASE_TITULO}>Confirmar cierre mensual</p><p className={CLASE_AYUDA}>Los períodos cerrados son de solo lectura y no se pueden reabrir mediante este módulo.</p>
          {cuentasConDiferencia.length > 0 && <div className="space-y-2"><p className={CLASE_LABEL}>Confirmar expresamente las diferencias revisadas:</p>{cuentasConDiferencia.map(c => <label key={c.cuenta.id} className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={confirmar.includes(c.cuenta.id)} onChange={e => setConfirmar(v => e.target.checked ? [...v,c.cuenta.id] : v.filter(x => x !== c.cuenta.id))}/><span>{c.cuenta.nombre}: diferencia <span className="tabular-nums">{dinero(c.diferencia)}</span>. {c.observacion ?? ""}</span></label>)}</div>}
          <div className="flex flex-col gap-1"><label className={CLASE_LABEL} htmlFor="observacion-cierre">Observación de cierre (opcional)</label><textarea id="observacion-cierre" className={`${input} h-auto min-h-20 py-2`} maxLength={500} value={observacion} onChange={e => setObservacion(e.target.value)}/></div>
          <Button disabled={!listo || cerrar.isPending} onClick={() => { if (window.confirm(`¿Cerrar definitivamente el período ${periodo}? Esta acción no se puede deshacer.`)) cerrar.mutate(); }}>{cerrar.isPending ? "Cerrando..." : "Cerrar conciliación"}</Button>
        </div>}
        {administrador && !p.puedeCerrar && <p className={CLASE_AYUDA}>Resuelve los bloqueos del backend antes de confirmar el cierre.</p>}
      </div>}
      {mensaje && <p role="status" className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2">{mensaje}</p>}
    </section>

    <section className={CLASE_SECCION}>
      <h3 className={CLASE_TITULO}>Períodos cerrados</h3>
      {cierres.isLoading ? <p className="mt-3 text-muted-foreground">Cargando...</p> : cierres.isError ? <p role="alert" className={`${CLASE_ERROR} mt-3`}>{mensajeError(cierres.error)}</p> : !cierres.data?.cierres.length ? <p className="mt-3 text-muted-foreground">Aún no existen cierres mensuales.</p> : <div className="mt-3 space-y-2">{cierres.data.cierres.map(c => <button type="button" key={c.id} onClick={() => setSeleccion(c.periodo)} className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-left transition-colors hover:bg-muted/50 ${seleccion === c.periodo ? "border-primary bg-primary/10" : "border-border"}`}><span><span className="font-medium">{c.periodo}</span> · {fechaLegible(c.cerradoEn)} · {c.cerradoPor ? `${c.cerradoPor.nombre ?? ""} ${c.cerradoPor.apellido ?? ""}` : "Sin responsable"}</span><span className="font-medium tabular-nums">{dinero(c.totales.saldoRegistrado)}</span></button>)}</div>}
      {cierres.data && cierres.data.paginacion.totalPaginas > 1 && <div className="mt-3 flex items-center gap-2"><Button size="sm" variant="outline" disabled={pagina===1} onClick={() => setPagina(p=>p-1)}>Anterior</Button><span className={CLASE_DETALLE}>{pagina} / {cierres.data.paginacion.totalPaginas}</span><Button size="sm" variant="outline" disabled={pagina>=cierres.data.paginacion.totalPaginas} onClick={() => setPagina(p=>p+1)}>Siguiente</Button></div>}
      {seleccion && <div className="mt-4 rounded-lg border border-border p-3"><h4 className={CLASE_TITULO}>Resultado histórico: {seleccion}</h4>{detalle.isLoading ? <p className="mt-2 text-muted-foreground">Cargando cierre...</p> : detalle.isError ? <p role="alert" className={`${CLASE_ERROR} mt-2`}>{mensajeError(detalle.error)}</p> : detalle.data && <><p className="mt-2 tabular-nums">Saldo registrado: {dinero(detalle.data.totales.saldoRegistrado)} · Conciliado: {dinero(detalle.data.totales.saldoConciliado)} · Real: {dinero(detalle.data.totales.saldoReal)}</p><p className="mt-2 tabular-nums">Ingresos: <span className="text-success">{dinero(detalle.data.resumen.totalIngresos)}</span> · Egresos: <span className="text-destructive">{dinero(detalle.data.resumen.totalEgresos)}</span></p>{detalle.data.cuentas.map(c => <p className="mt-2 text-[12px] tabular-nums text-muted-foreground" key={c.cuenta.id}>{c.cuenta.nombre}: registrado {dinero(c.saldoRegistrado)} / real {dinero(c.saldoReal)} / diferencia {dinero(c.diferencia)} {c.diferenciaConfirmada ? "(confirmada)" : ""}</p>)}</>}</div>}
    </section>

    <section className={CLASE_SECCION}>
      <h3 className={CLASE_TITULO}>Historial de conciliaciones — {periodo}</h3>
      {eventos.isLoading ? <p className="mt-3 text-muted-foreground">Cargando...</p> : eventos.isError ? <p role="alert" className={`${CLASE_ERROR} mt-3`}>{mensajeError(eventos.error)}</p> : !eventos.data?.eventos.length ? <p className="mt-3 text-muted-foreground">No hay eventos registrados en este período.</p> : <div className="mt-3 space-y-2">{eventos.data.eventos.map(e => <div key={e.id} className="flex flex-wrap justify-between gap-2 border-b border-border pb-2 text-[12px]"><span className="tabular-nums">{fechaLegible(e.fecha)} · <span className="font-medium">{e.operacion}</span> · {e.resultado} · {e.cuenta.nombre}</span><span className="text-muted-foreground">{e.usuario ? `${e.usuario.nombre ?? ""} ${e.usuario.apellido ?? ""}` : "Sin usuario"} {e.movimiento ? `· ${e.movimiento.concepto}` : ""}</span></div>)}</div>}
      {eventos.data && eventos.data.paginacion.totalPaginas > 1 && <div className="mt-3 flex items-center gap-2"><Button variant="outline" size="sm" disabled={paginaEventos===1} onClick={()=>setPaginaEventos(p=>p-1)}>Anterior</Button><span className={CLASE_DETALLE}>{paginaEventos} / {eventos.data.paginacion.totalPaginas}</span><Button variant="outline" size="sm" disabled={paginaEventos>=eventos.data.paginacion.totalPaginas} onClick={()=>setPaginaEventos(p=>p+1)}>Siguiente</Button></div>}
    </section>
  </div>;
}
export default function HistorialPage() {
  const { usuario } = useSesionActual();
  if (usuario && normalizarRol(usuario.rol) === "CONSULTA") {
    return <p className="px-4 py-6 text-[13px] text-destructive sm:px-6">No tienes permisos para consultar conciliaciones de caja y bancos.</p>;
  }
  return <CajaBancosProvider><HistorialCierres/></CajaBancosProvider>;
}
