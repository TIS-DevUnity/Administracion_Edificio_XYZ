"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AlertCircle, Landmark, Wallet, CheckCircle2, ArrowDownCircle, ArrowUpCircle } from "lucide-react";

import { CajaBancosProvider } from "@/components/caja-bancos/CajaBancosProvider";
import { dinero, mensajeError, mesActual, mesRelativo, montoValido } from "@/components/caja-bancos/format";
import { cajaBancosService } from "@/services/caja-bancos.service";
import { useSesionActual } from "@/lib/session";
import { normalizarRol } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { SaldoCuentaPeriodo } from "@/types/caja-bancos";

// Recharts pinta con atributos SVG: se usan las variables de color del tema (globals.css), igual que el panel
// de Finanzas. No se usan hexadecimales sueltos.
const token = (nombre: string) => `var(--color-${nombre})`;
const COLOR_INGRESO = token("success");
const COLOR_EGRESO = token("destructive");
const COLOR_PENDIENTE = token("accent-secondary");
const COLOR_TEXTO = token("muted-foreground");
const COLOR_BORDE = token("border");

// Estilos del sistema (client/CLAUDE.md): mismas clases que el resto de las pantallas.
const CLASE_LABEL = "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_TITULO = "font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground";
const CLASE_DESCRIPCION = "font-caption text-[12px] leading-[1.3] text-muted-foreground";

interface ItemKpiProps {
  titulo: string;
  valor: string;
  icono?: ReactNode;
  descripcion?: string;
  tono?: "positivo" | "negativo" | "normal";
  cargando?: boolean;
}

function Kpi({ titulo, valor, icono, descripcion, tono = "normal", cargando = false }: ItemKpiProps) {
  return (
    <Card className="shadow-sm">
      <CardContent className="p-5">
        <div className="flex items-center justify-between gap-3">
          <p className={CLASE_LABEL}>{titulo}</p>
          <span className="text-muted-foreground">{icono}</span>
        </div>
        {cargando ? <Skeleton className="mt-3 h-7 w-28" /> : (
          <p className={`font-title mt-2 text-[20px] font-bold leading-[1.2] tracking-[-0.015em] tabular-nums ${tono === "positivo" ? "text-success" : tono === "negativo" ? "text-destructive" : "text-foreground"}`}>
            {valor}
          </p>
        )}
        {descripcion && <p className={`${CLASE_AYUDA} mt-2`}>{descripcion}</p>}
      </CardContent>
    </Card>
  );
}

function SaldoRealEditor({ periodo, fila, cerrado }: { periodo: string; fila: SaldoCuentaPeriodo; cerrado: boolean }) {
  const { usuario } = useSesionActual();
  const admin = usuario ? normalizarRol(usuario.rol) === "ADMINISTRADOR" : false;
  const qc = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [monto, setMonto] = useState("");
  const [observacion, setObservacion] = useState("");
  const [error, setError] = useState("");

  const guardar = useMutation({
    mutationFn: () => cajaBancosService.guardarSaldoReal(periodo, fila.cuenta.id, monto.replace(",", "."), observacion),
    onSuccess: async () => {
      setEditando(false);
      setError("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["hu7", "saldos", periodo] }),
        qc.invalidateQueries({ queryKey: ["hu7", "resumen", periodo] }),
      ]);
    },
    onError: (e) => setError(mensajeError(e)),
  });
  const revisar = useMutation({
    mutationFn: () => cajaBancosService.revisarDiferencia(periodo, fila.cuenta.id, observacion),
    onSuccess: async () => {
      setObservacion("");
      setError("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["hu7", "saldos", periodo] }),
        qc.invalidateQueries({ queryKey: ["hu7", "resumen", periodo] }),
      ]);
    },
    onError: (e) => setError(mensajeError(e)),
  });

  const diferencia = fila.diferencia != null && Number(fila.diferencia) !== 0;
  const faltaReal = fila.saldoReal == null;
  const cifras = [
    { etiqueta: "Registrado", monto: fila.saldoRegistrado },
    { etiqueta: "Conciliado", monto: fila.saldoConciliado },
    { etiqueta: "Real", monto: fila.saldoReal },
    { etiqueta: "Diferencia", monto: fila.diferencia },
  ];

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {fila.cuenta.tipo === "CAJA" ? <Wallet className="size-4 text-muted-foreground" /> : <Landmark className="size-4 text-muted-foreground" />}
            <CardTitle className={CLASE_TITULO}>{fila.cuenta.nombre}</CardTitle>
          </div>
          {cerrado && <Badge className="font-caption bg-muted text-[11px] text-muted-foreground">Período cerrado</Badge>}
        </div>
        <CardDescription className={CLASE_DESCRIPCION}>{fila.cuenta.tipo === "CAJA" ? "Efectivo" : "Cuenta bancaria"}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {cifras.map(({ etiqueta, monto }) => (
            <div key={etiqueta}>
              <p className={CLASE_LABEL}>{etiqueta}</p>
              <p className={`mt-1 text-[13px] font-medium tabular-nums ${etiqueta === "Diferencia" && diferencia ? "text-destructive" : "text-foreground"}`}>
                {dinero(monto)}
              </p>
            </div>
          ))}
        </div>
        {faltaReal && <p className="font-caption text-[12px] text-accent-secondary">Falta registrar el saldo real de esta cuenta.</p>}
        {diferencia && (
          <p className="font-caption text-[12px] text-destructive">
            {fila.diferenciaRevisada || fila.diferenciaConfirmada ? "Diferencia revisada / confirmada" : "Diferencia pendiente de aclaración"}
          </p>
        )}
        {fila.observacion && <p className={CLASE_AYUDA}>Observación: {fila.observacion}</p>}
        {admin && !cerrado && (
          <div className="space-y-3 border-t border-border pt-3">
            {!editando && (
              <Button size="sm" variant="outline" onClick={() => {
                setMonto(fila.saldoReal ?? ""); setObservacion(""); setEditando(true); setError("");
              }}>
                {faltaReal ? "Ingresar saldo real" : "Corregir saldo real"}
              </Button>
            )}
            {editando && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className={CLASE_LABEL}>Saldo real (Bs)</span>
                    <Input className="h-9 text-right tabular-nums" value={monto} inputMode="decimal" placeholder="Ej. 500.00" onChange={(e) => setMonto(e.target.value)} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className={CLASE_LABEL}>Observación (opcional)</span>
                    <Input className="h-9" maxLength={500} value={observacion} onChange={(e) => setObservacion(e.target.value)} />
                  </label>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={guardar.isPending || !montoValido(monto)} onClick={() => guardar.mutate()}>
                    {guardar.isPending ? "Guardando..." : "Guardar"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setEditando(false); setError(""); }}>Cancelar</Button>
                </div>
              </div>
            )}
            {diferencia && !fila.diferenciaRevisada && !editando && (
              <div className="space-y-2">
                <label className="flex flex-col gap-1">
                  <span className={CLASE_LABEL}>Justificación de la diferencia</span>
                  <Input className="h-9" value={observacion} maxLength={500} onChange={(e) => setObservacion(e.target.value)} placeholder="Motivo de la diferencia" />
                </label>
                <Button size="sm" variant="outline" disabled={!observacion.trim() || revisar.isPending} onClick={() => revisar.mutate()}>
                  {revisar.isPending ? "Revisando..." : "Marcar diferencia revisada"}
                </Button>
              </div>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-[12px] text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function FlujoCaja() {
  const [periodo, setPeriodo] = useState(mesActual);
  const [cuentaId, setCuentaId] = useState("");
  const cuentas = useQuery({ queryKey: ["hu7", "cuentas"], queryFn: cajaBancosService.cuentas });
  const saldos = useQuery({ queryKey: ["hu7", "saldos", periodo, cuentaId], queryFn: () => cajaBancosService.saldos(periodo, cuentaId || undefined) });
  const resumen = useQuery({ queryKey: ["hu7", "resumen", periodo, cuentaId], queryFn: () => cajaBancosService.resumen(periodo, cuentaId || undefined) });
  const periodos = useMemo(() => Array.from({ length: 6 }, (_, i) => mesRelativo(periodo, i - 5)), [periodo]);
  const historico = useQuery({
    queryKey: ["hu7", "serie", periodos, cuentaId],
    queryFn: () => Promise.all(periodos.map(async (p) => {
      const r = await cajaBancosService.resumen(p, cuentaId || undefined);
      return { mes: p, ingresos: Number(r.totalIngresos), egresos: Number(r.totalEgresos) };
    })),
  });

  const s = saldos.data;
  const r = resumen.data;
  const totalEstado = [
    { name: "Conciliados", value: r?.conciliados.cantidad ?? 0 },
    { name: "Pendientes", value: r?.pendientes.cantidad ?? 0 },
    { name: "Diferencias", value: r?.conDiferencia.cantidad ?? 0 },
  ];
  const COLORES_ESTADO = [COLOR_INGRESO, COLOR_PENDIENTE, COLOR_EGRESO];
  const sinMovimientosHistoricos = historico.data?.every(x => x.ingresos === 0 && x.egresos === 0) ?? false;
  const errorConsulta = cuentas.error ?? saldos.error ?? resumen.error;
  const estiloTooltip = { borderRadius: 10, border: `1px solid ${COLOR_BORDE}`, backgroundColor: token("card"), color: token("foreground") };

  return (
    // El H1 de la pantalla lo pone el layout ("Finanzas"); aquí va el subtítulo de la vista.
    <div className="space-y-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-title text-[20px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">Flujo de caja y gráficos</h2>
          <p className="mt-1 text-[13px] leading-[1.45] text-muted-foreground">Movimientos, saldos y conciliaciones reales de Caja y Bancos.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild><Link href="/admin/finanzas/conciliacion">Conciliación</Link></Button>
          <Button variant="outline" asChild><Link href="/admin/finanzas/conciliacion/historial">Historial</Link></Button>
        </div>
      </header>

      <Card className="shadow-sm">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label className={CLASE_LABEL} htmlFor="flujo-periodo">Período</label>
            <Input id="flujo-periodo" type="month" className="h-9 w-full" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1">
            <span className={CLASE_LABEL}>Cuenta o caja</span>
            <Select value={cuentaId || "todas"} onValueChange={(value) => setCuentaId(value === "todas" ? "" : value)}>
              <SelectTrigger aria-label="Cuenta o caja" className="h-9 w-full"><SelectValue placeholder="Todas las cuentas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas las cuentas</SelectItem>
                {(cuentas.data ?? []).map(c => <SelectItem key={c.id} value={c.id}>{c.nombre}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            {s?.periodoCerrado
              ? <Badge className="font-caption bg-muted text-[11px] text-muted-foreground">Período cerrado · Histórico</Badge>
              : <Badge variant="outline" className="font-caption text-[11px]">Período abierto</Badge>}
          </div>
        </CardContent>
      </Card>

      {errorConsulta && <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive"><AlertCircle className="size-4" />{mensajeError(errorConsulta)}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Saldos de caja y bancos">
        <Kpi titulo="Saldo registrado" valor={dinero(s?.totales.saldoRegistrado ?? null)} cargando={saldos.isLoading} icono={<Wallet className="size-4" />} />
        <Kpi titulo="Saldo conciliado" valor={dinero(s?.totales.saldoConciliado ?? null)} cargando={saldos.isLoading} icono={<CheckCircle2 className="size-4" />} />
        <Kpi titulo="Saldo real" valor={dinero(s?.totales.saldoReal ?? null)} cargando={saldos.isLoading} icono={<Landmark className="size-4" />} />
        <Kpi titulo="Diferencia" valor={dinero(s?.totales.diferencia ?? null)} cargando={saldos.isLoading} tono={s?.totales.diferencia != null && Number(s.totales.diferencia) !== 0 ? "negativo" : "normal"} />
      </section>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Flujo del período">
        <Kpi titulo="Ingresos del mes" valor={r ? dinero(r.totalIngresos) : "—"} cargando={resumen.isLoading} tono="positivo" icono={<ArrowUpCircle className="size-4" />} />
        <Kpi titulo="Egresos del mes" valor={r ? dinero(r.totalEgresos) : "—"} cargando={resumen.isLoading} tono="negativo" icono={<ArrowDownCircle className="size-4" />} />
        <Kpi titulo="Flujo neto del mes" valor={r ? dinero(r.balance) : "—"} cargando={resumen.isLoading} />
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="shadow-sm lg:col-span-2">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className={CLASE_TITULO}>Ingresos y egresos de los últimos 6 meses</CardTitle>
            <CardDescription className={CLASE_DESCRIPCION}>Según la fecha de cada movimiento de caja y bancos.</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {historico.isError ? (
              <p role="alert" className="py-14 text-center text-[13px] text-destructive">{mensajeError(historico.error)}</p>
            ) : historico.isLoading ? (
              <Skeleton className="h-72 w-full" />
            ) : sinMovimientosHistoricos ? (
              <p className="py-14 text-center text-[13px] text-muted-foreground">No hay ingresos ni egresos registrados en los últimos 6 meses.</p>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={historico.data} margin={{ top: 10, right: 4, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={COLOR_BORDE} vertical={false} />
                    <XAxis dataKey="mes" tick={{ fontSize: 11, fill: COLOR_TEXTO }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: COLOR_TEXTO }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(value) => dinero(Number(value ?? 0))} contentStyle={estiloTooltip} />
                    <Legend />
                    <Bar dataKey="ingresos" name="Ingresos" fill={COLOR_INGRESO} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="egresos" name="Egresos" fill={COLOR_EGRESO} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardHeader className="border-b border-border pb-4">
            <CardTitle className={CLASE_TITULO}>Estado de conciliaciones</CardTitle>
            <CardDescription className={CLASE_DESCRIPCION}>Movimientos del período seleccionado.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 pt-4">
            {resumen.isLoading ? <Skeleton className="h-48 w-full" /> : r && r.cantidad > 0 ? (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={totalEstado} dataKey="value" nameKey="name" innerRadius={42} outerRadius={72} stroke="none">
                      {totalEstado.map((x, i) => <Cell key={x.name} fill={COLORES_ESTADO[i]} />)}
                    </Pie>
                    <Tooltip contentStyle={estiloTooltip} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-10 text-center text-[13px] text-muted-foreground">Sin movimientos registrados</p>
            )}
            <div className="space-y-2">
              {totalEstado.map((x, i) => (
                <div className="flex items-center justify-between text-[13px]" key={x.name}>
                  <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: COLORES_ESTADO[i] }} />{x.name}</span>
                  <Badge variant="outline" className="font-caption text-[11px] tabular-nums">{x.value}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      <Card className="shadow-sm">
        <CardHeader className="border-b border-border pb-4">
          <CardTitle className={CLASE_TITULO}>Comparación por caja y cuenta</CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          {saldos.isLoading ? <div className="grid gap-3 xl:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div> : s?.cuentas.length ? (
            <div className="grid gap-3 xl:grid-cols-2">
              {s.cuentas.map((f) => <SaldoRealEditor key={`${periodo}-${f.cuenta.id}`} periodo={periodo} fila={f} cerrado={s.periodoCerrado} />)}
            </div>
          ) : <p className="text-[13px] text-muted-foreground">No hay cuentas con saldos en este período.</p>}
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader className="border-b border-border pb-4"><CardTitle className={CLASE_TITULO}>Diferencias y pendientes</CardTitle></CardHeader>
        <CardContent className="space-y-2 pt-4">
          <p className="text-[13px] text-foreground">Cuentas sin saldo real: <span className="font-medium tabular-nums">{r?.cuentasSinSaldoReal.length ?? "—"}</span>. Cuentas con diferencias: <span className="font-medium tabular-nums">{r?.diferenciasDeSaldo.length ?? "—"}</span>.</p>
          {r?.diferenciasDeSaldo.map((d) => (
            <p key={d.cuenta.id} className={CLASE_AYUDA}>
              {d.cuenta.nombre}: <span className="tabular-nums">{dinero(d.diferencia)}</span> · {d.revisada ? "Revisada" : "Pendiente de revisión"}
            </p>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function FlujoCajaPage() {
  const { usuario } = useSesionActual();
  if (usuario && normalizarRol(usuario.rol) === "CONSULTA") {
    return <p className="px-4 py-6 text-[13px] text-destructive sm:px-6">No tienes permisos para consultar conciliaciones de caja y bancos.</p>;
  }
  return <CajaBancosProvider><FlujoCaja /></CajaBancosProvider>;
}
