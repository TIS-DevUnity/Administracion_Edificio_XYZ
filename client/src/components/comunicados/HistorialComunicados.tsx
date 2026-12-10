"use client";

import { useMemo, useState } from "react";
import { Eye, Pencil, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Comunicado, EstadoComunicado, ETIQUETAS_CANAL, ETIQUETAS_ESTADO, fechaComunicado,
} from "@/lib/comunicados";

interface Props {
  comunicados: Comunicado[];
  puedeGestionar: boolean;
  onVer: (id: string) => void;
  onEditar: (comunicado: Comunicado) => void;
  onEliminar: (comunicado: Comunicado) => void;
}

type FiltroEstado = "TODOS" | EstadoComunicado;

const CLASE_HEADER = "font-caption text-[11px] font-medium uppercase tracking-[0.01em] text-muted-foreground";

function BadgeEstado({ estado }: { estado: EstadoComunicado }) {
  // Colores del sistema (globals.css): éxito, error y neutro.
  const estilo = estado === "ENVIADO" ? "bg-success-subtle text-success"
    : estado === "FALLIDO" ? "bg-danger-subtle text-destructive"
      : "bg-muted text-muted-foreground";
  return <Badge className={`font-caption text-[11px] ${estilo}`}>{ETIQUETAS_ESTADO[estado]}</Badge>;
}

export function HistorialComunicados({ comunicados, puedeGestionar, onVer, onEditar, onEliminar }: Props) {
  const [busqueda, setBusqueda] = useState("");
  const [estado, setEstado] = useState<FiltroEstado>("TODOS");

  const visibles = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase("es");
    return comunicados.filter((comunicado) => {
      if (estado !== "TODOS" && comunicado.estado !== estado) return false;
      return !termino || comunicado.titulo.toLocaleLowerCase("es").includes(termino)
        || comunicado.cuerpo.toLocaleLowerCase("es").includes(termino);
    });
  }, [busqueda, estado, comunicados]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Buscar comunicados" className="pl-9" placeholder="Buscar por título o mensaje..." value={busqueda} onChange={(event) => setBusqueda(event.target.value)} />
        </div>
        <select
          aria-label="Filtrar comunicados por estado"
          className="h-9 w-full rounded-lg border border-input bg-background px-3 text-[13px] text-foreground outline-none focus-visible:border-primary sm:w-48"
          value={estado}
          onChange={(event) => setEstado(event.target.value as FiltroEstado)}
        >
          <option value="TODOS">Todos los estados</option>
          {puedeGestionar && <option value="BORRADOR">Borradores</option>}
          <option value="ENVIADO">Enviados</option>
          <option value="FALLIDO">Fallidos</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className={CLASE_HEADER}>Título</TableHead>
              <TableHead className={CLASE_HEADER}>Fecha</TableHead>
              <TableHead className={CLASE_HEADER}>Redactado por</TableHead>
              <TableHead className={CLASE_HEADER}>Canales</TableHead>
              <TableHead className={CLASE_HEADER}>Destinatarios</TableHead>
              <TableHead className={CLASE_HEADER}>Estado</TableHead>
              <TableHead className={`${CLASE_HEADER} text-right`}>Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibles.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="py-12 text-center text-[13px] text-muted-foreground">
                {comunicados.length === 0 ? "Todavía no hay comunicados registrados." : "No hay comunicados que coincidan con los filtros."}
              </TableCell></TableRow>
            ) : visibles.map((comunicado) => (
              <TableRow key={comunicado.id}>
                <TableCell className="max-w-60 min-w-0 whitespace-normal">
                  <p className="line-clamp-2 max-w-60 text-[13px] font-medium text-foreground [overflow-wrap:anywhere]" title={comunicado.titulo}>{comunicado.titulo}</p>
                  <p className="font-caption line-clamp-2 max-w-60 whitespace-pre-wrap text-[12px] text-muted-foreground [overflow-wrap:anywhere]">{comunicado.cuerpo}</p>
                </TableCell>
                <TableCell className="whitespace-nowrap text-[13px] tabular-nums">{fechaComunicado(comunicado.enviadoEn ?? comunicado.createdAt)}</TableCell>
                <TableCell className="max-w-48 text-[13px] [overflow-wrap:anywhere]">{comunicado.creadoPor ? `${comunicado.creadoPor.nombre} ${comunicado.creadoPor.apellido}` : "No disponible"}</TableCell>
                <TableCell className="max-w-40 text-[13px] [overflow-wrap:anywhere]">{comunicado.canales.map((canal) => ETIQUETAS_CANAL[canal]).join(" / ")}</TableCell>
                <TableCell className="text-center text-[13px] tabular-nums">{comunicado.totalDestinatarios ?? "—"}</TableCell>
                <TableCell><BadgeEstado estado={comunicado.estado} /></TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" title="Ver detalle" aria-label={`Ver ${comunicado.titulo}`} onClick={() => onVer(comunicado.id)}><Eye /></Button>
                    {puedeGestionar && comunicado.estado === "BORRADOR" && (
                      <>
                        <Button size="icon-sm" variant="ghost" title="Editar borrador" aria-label={`Editar ${comunicado.titulo}`} onClick={() => onEditar(comunicado)}><Pencil /></Button>
                        <Button size="icon-sm" variant="ghost" title="Eliminar borrador" aria-label={`Eliminar ${comunicado.titulo}`} onClick={() => onEliminar(comunicado)}><Trash2 className="text-destructive" /></Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground">Mostrando {visibles.length} de {comunicados.length} comunicados. {puedeGestionar ? "Solo el Administrador puede gestionar borradores." : "Solo se muestran comunicados emitidos; los borradores son privados."}</p>
    </div>
  );
}
