"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { mensajeErrorPago } from "@/services/misPagos.service";
import { etiquetaPeriodoQr, pagosQrService, type PagoQrReciente } from "@/services/pagosQr.service";
import { formatCurrency } from "@/app/admin/morosidad/utils/morosidad";

const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_HEADER = "font-caption text-[11px] font-medium uppercase tracking-[0.01em] text-muted-foreground";
const INTERVALO_MS = 5_000;

const formatearFechaHora = (iso: string) =>
  new Intl.DateTimeFormat("es-BO", { dateStyle: "short", timeStyle: "short", timeZone: "America/La_Paz" }).format(new Date(iso));

/**
 * Pagos que los copropietarios hicieron con el QR simulado (ADMINISTRADOR y DIRECTORIO). Se actualiza solo cada
 * 5 segundos mientras la pestaña está visible; al llegar un pago nuevo avisa con `onNuevoPago` para que la pantalla
 * refresque las deudas sin recargar la página.
 */
export function PagosQrRecientes({ onNuevoPago }: { onNuevoPago?: () => void }) {
  const [pagos, setPagos] = useState<PagoQrReciente[]>([]);
  const [cargando, setCargando] = useState(true);
  const [strError, setStrError] = useState("");
  const [intRecarga, setIntRecarga] = useState(0);

  // Recibos ya vistos (null hasta la primera carga: los pagos que ya estaban no cuentan como nuevos).
  const refVistos = useRef<Set<string> | null>(null);
  const refAvisar = useRef(onNuevoPago);
  useEffect(() => {
    refAvisar.current = onNuevoPago;
  }, [onNuevoPago]);

  useEffect(() => {
    let activo = true;
    let ctrl: AbortController | null = null;

    async function cargar() {
      ctrl?.abort();
      ctrl = new AbortController();
      try {
        const lista = await pagosQrService.listarRecientes(ctrl.signal);
        if (!activo) return;
        const vistos = refVistos.current;
        const hayNuevo = vistos !== null && lista.some((p) => !vistos.has(p.reciboId));
        refVistos.current = new Set(lista.map((p) => p.reciboId));
        setPagos(lista);
        setStrError("");
        if (hayNuevo) refAvisar.current?.();
      } catch (error) {
        if (activo && !ctrl?.signal.aborted) setStrError(await mensajeErrorPago(error, "No se pudieron cargar los pagos por QR."));
      } finally {
        if (activo) setCargando(false);
      }
    }

    void cargar();
    // Mismo patrón que la campanita: solo se consulta mientras la pestaña está visible.
    const intervalo = window.setInterval(() => {
      if (document.visibilityState === "visible") void cargar();
    }, INTERVALO_MS);
    return () => {
      activo = false;
      ctrl?.abort();
      window.clearInterval(intervalo);
    };
  }, [intRecarga]);

  return (
    <Card className="mb-6 shadow-sm">
      <CardHeader className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle className="font-subtitle flex items-center gap-2 text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground">
            Pagos recientes por QR
            <Badge className="font-caption bg-accent-secondary/15 text-[11px] text-accent-secondary">QR simulado</Badge>
          </CardTitle>
          <p className={`${CLASE_AYUDA} mt-1`}>
            Últimos pagos que los copropietarios hicieron desde su portal con el QR de demostración. Se actualiza solo cada 5 segundos.
          </p>
        </div>
        <Button variant="outline" size="sm" className="h-9" cargando={cargando} aria-label="Actualizar pagos por QR" onClick={() => setIntRecarga((n) => n + 1)}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {strError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-5 py-6 text-[13px] text-destructive">
            <span>{strError}</span>
            <Button size="sm" variant="outline" onClick={() => setIntRecarga((n) => n + 1)}>Reintentar</Button>
          </div>
        ) : cargando && pagos.length === 0 ? (
          <div className="p-5"><Skeleton className="h-12 w-full" /></div>
        ) : pagos.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">Todavía no hay pagos hechos con QR.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow>
                  <TableHead className={CLASE_HEADER}>Folio</TableHead>
                  <TableHead className={CLASE_HEADER}>Departamento</TableHead>
                  <TableHead className={CLASE_HEADER}>Copropietario</TableHead>
                  <TableHead className={CLASE_HEADER}>Periodo</TableHead>
                  <TableHead className={`${CLASE_HEADER} text-right`}>Monto</TableHead>
                  <TableHead className={CLASE_HEADER}>Fecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagos.map((p) => (
                  <TableRow key={p.reciboId}>
                    <TableCell className="text-[13px] font-medium tabular-nums">
                      {p.folio ?? "—"}
                      <Badge className="font-caption ml-2 bg-accent-secondary/15 text-[10px] text-accent-secondary">QR simulado</Badge>
                    </TableCell>
                    <TableCell className="text-[13px] font-medium">{p.inmueble ?? "—"}</TableCell>
                    <TableCell className="text-[13px]">{p.copropietario ?? "—"}</TableCell>
                    <TableCell className="text-[13px]">{etiquetaPeriodoQr(p.periodo)}</TableCell>
                    <TableCell className="text-right text-[13px] font-medium tabular-nums">{p.monto ? formatCurrency(Number(p.monto)) : "—"}</TableCell>
                    <TableCell className="text-[13px] tabular-nums">{formatearFechaHora(p.fecha)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
