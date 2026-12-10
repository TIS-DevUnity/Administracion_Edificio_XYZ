"use client";

import React, { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QueryProvider } from "./QueryProvider";
import { BadgeEstadoExpensa, ETIQUETA_ESTADO, TablaExpensas } from "./components/TablaExpensas";
import { ResumenMorosidad } from "./components/ResumenMorosidad";
import { DialogoCargaAgua } from "./components/DialogoCargaAgua";
import { AvisoServicioCorreo, DialogoRegistroCorreos } from "./components/RegistroCorreos";
import { formatCurrency, formatearFecha, formatearFechaCalendario, fechaHoyBolivia, fechaRealBolivia, fechaEnBolivia, estaEnPeriodoGracia, periodoActual, tieneMoraAplicada, pagadaConAguaCargada, resumenSaldo, calcularSaldoPendiente, obtenerMensajeError } from "./utils/morosidad";
import axios from "axios";
import {
  CalendarClock,
  CalendarPlus,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FlaskConical,
  Mail,
  PiggyBank,
  UserRound,
  X,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Save,
} from "lucide-react";

import { AlertaPermiso } from "@/components/AlertaPermiso";
import { DialogoEstadoCuenta } from "@/components/DialogoEstadoCuenta";
import { SaldoFavorInmueble } from "@/components/SaldoFavorInmueble";
import { useSesionActual } from "@/lib/session";
import { RUTA_SIMULACION } from "@/lib/simulacion/almacen";
import { normalizarRol, puedeEjecutar, validarAccion } from "@/lib/permissions";
import { listarInmuebles } from "@/lib/inmuebles";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { financeService } from "@/services/finance.service";
import {
  EstadoExpensa,
  ExpensaDTO,
  PaginaExpensasDTO,
  MetodoPago,
  TipoValorMora,
  ResultadoGeneracionDTO,
  TipoInmuebleDTO,
} from "@/types/finance";

const CLASE_LABEL_CAMPO =
  "font-caption text-[11px] font-medium uppercase leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_TITULO_DIALOGO =
  "font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground";
const CLASE_DESCRIPCION_DIALOGO = "text-[13px] leading-[1.45] text-muted-foreground";
// Encabezados de tarjetas, widgets y agrupadores (font-subtitle, ver client/CLAUDE.md).
const CLASE_TITULO_SECCION = "font-subtitle text-[14px] font-semibold leading-[1.3] tracking-[-0.005em] text-foreground";
const CLASE_AYUDA = "font-caption text-[12px] leading-[1.3] tracking-[0.01em] text-muted-foreground";
const CLASE_CIFRA = "font-title text-[22px] font-bold leading-[1.2] tracking-[-0.015em] tabular-nums";
const CLASE_AVISO_ERROR = "rounded-lg border border-destructive/20 bg-danger-subtle px-3 py-2 text-[13px] text-destructive";

const ETIQUETA_METODO_PAGO: Record<MetodoPago, string> = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
  TARJETA: "Tarjeta",
  CHEQUE: "Cheque",
};

const EXPENSAS_VACIAS: ExpensaDTO[] = [];
const DIA_DESCUENTO_POR_DEFECTO = 9;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-10" → "octubre 2026" */
function etiquetaPeriodo(strPeriodo: string) {
  const [strAnio, strMes] = strPeriodo.split("-");
  const strNombre = MESES[Number(strMes) - 1];
  return strNombre ? `${strNombre} ${strAnio}` : strPeriodo;
}

function ContenidoMorosidad() {
  const searchParams = useSearchParams();
  const bolEnSimulacion = usePathname().startsWith(RUTA_SIMULACION);
  const { usuario } = useSesionActual();
  const rol = normalizarRol(usuario?.rol ?? "CONSULTA");
  const bolPuedeGestionar = puedeEjecutar(rol, "morosidad", "editar");
  // GET /notificaciones/correos: ADMINISTRADOR y DIRECTORIO (notificaciones.routes.js).
  const bolPuedeVerCorreos = rol !== "CONSULTA";
  // El rol CONSULTA solo puede ver la cuenta de sus propios inmuebles (acceso-propio.js).
  const bolPuedeVerAnticipados = rol !== "CONSULTA";
  const [bolCargaAguaAbierta, setBolCargaAguaAbierta] = useState(false);
  const [bolRegistroCorreosAbierto, setBolRegistroCorreosAbierto] = useState(false);

  // Carga manual del agua de la expensa abierta en el detalle.
  const [bolEditandoAgua, setBolEditandoAgua] = useState(false);
  const [montoAgua, setMontoAgua] = useState("");
  const [errorAgua, setErrorAgua] = useState("");
  const [guardandoAgua, setGuardandoAgua] = useState(false);
  const [tipoEditando, setTipoEditando] = useState<TipoInmuebleDTO | null>(null);
  const [dialogTipoAbierto, setDialogTipoAbierto] = useState(false);
  const [nombreTipo, setNombreTipo] = useState("");
  const [tarifaTipo, setTarifaTipo] = useState("");
  const [errorTipo, setErrorTipo] = useState("");
  const [guardandoTipo, setGuardandoTipo] = useState(false);


  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("q") ?? "");
  const [filtroInmuebleId, setFiltroInmuebleId] = useState("");
  // Un solo selector de mes; inicialmente muestra el mes actual.
  // Al salir de la simulación este render ocurre antes de que cambie la URL: por eso se decide con la ruta nueva.
  const [filtroPeriodo, setFiltroPeriodo] = useState(() => (bolEnSimulacion ? periodoActual() : fechaRealBolivia().slice(0, 7)));
  const [filtroTipo, setFiltroTipo] = useState("TODOS");
  const [filtroEstado, setFiltroEstado] = useState("TODOS");
  const [strMensajePermiso, setStrMensajePermiso] = useState("");

  // Revisión manual de mora / generación manual del mes
  const [bolRevisandoMora, setBolRevisandoMora] = useState(false);
  const [bolGenerandoMes, setBolGenerandoMes] = useState(false);
  const [strErrorAccion, setStrErrorAccion] = useState("");
  // Generación de la expensa de UN solo departamento (pruebas y demos).
  const [strInmuebleUnico, setStrInmuebleUnico] = useState("");
  const [strPeriodoUnico, setStrPeriodoUnico] = useState(() => fechaRealBolivia().slice(0, 7));
  const [bolGenerandoUno, setBolGenerandoUno] = useState(false);
  const [strErrorUnico, setStrErrorUnico] = useState("");
  const [resultadoGeneracion, setResultadoGeneracion] = useState<ResultadoGeneracionDTO | null>(null);
  const [expensaVencimiento, setExpensaVencimiento] = useState<ExpensaDTO | null>(null);
  const [nuevaFechaVencimiento, setNuevaFechaVencimiento] = useState("");
  const [motivoVencimiento, setMotivoVencimiento] = useState("");
  const [guardandoVencimiento, setGuardandoVencimiento] = useState(false);
  const [errorVencimiento, setErrorVencimiento] = useState("");

  // Configuración de mora
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [strErrorConfig, setStrErrorConfig] = useState("");
  const [formData, setFormData] = useState<{
    // "" mientras el campo está vacío (el usuario borrando para escribir de
    // nuevo), para que el input no se rellene solo con un "0".
    diaGeneracion: number | "";
    diaVencimiento: number | "";
    diaDescuentoSaldo: number | "";
    diasGracia: number | "";
    tipoValor: TipoValorMora;
    modoMora: "UNICA" | "MENSUAL";
    valor: number | "";
    vigenteDesde: string;
  }>({
    diaGeneracion: 1,
    diaVencimiento: 10,
    diaDescuentoSaldo: DIA_DESCUENTO_POR_DEFECTO,
    diasGracia: 5,
    tipoValor: "PORCENTAJE",
    modoMora: "MENSUAL",
    valor: 2,
    vigenteDesde: "",
  });

  // Detalle de expensa
  const [expensaDetalle, setExpensaDetalle] = useState<ExpensaDTO | null>(null);
  const [strInmuebleCuentaId, setStrInmuebleCuentaId] = useState<string | null>(null);

  // Registro de pago
  const [expensaParaPago, setExpensaParaPago] = useState<ExpensaDTO | null>(null);
  const [strMontoPago, setStrMontoPago] = useState("");
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("EFECTIVO");
  const [strReferenciaPago, setStrReferenciaPago] = useState("");
  const [strErrorPago, setStrErrorPago] = useState("");
  const [bolGuardandoPago, setBolGuardandoPago] = useState(false);
  const [strExito, setStrExito] = useState("");

  // Consultas cacheadas y paralelas, independientes entre sí.
  // pagina/porPagina activan el formato {expensas, paginacion} del backend.
  const queryClient = useQueryClient();
  const [pagina, setPagina] = useState(1);
  const porPagina = 25;
  const paramsExpensas = {
    pagina, porPagina,
    ...(filtroPeriodo !== "TODOS" ? { periodo: filtroPeriodo } : {}),
    ...(filtroEstado !== "TODOS" ? { estado: filtroEstado as EstadoExpensa } : {}),
    ...(filtroInmuebleId ? { inmuebleId: filtroInmuebleId } : {}),
  };
  const expensasQuery = useQuery({
    queryKey: ["morosidad", "expensas", paramsExpensas],
    queryFn: ({ signal }) => financeService.getExpensasPaginadas(paramsExpensas, signal),
  });
  const configQuery = useQuery({
    queryKey: ["morosidad", "configuracion"],
    queryFn: async () => financeService.getConfiguracionVigente().catch((error: unknown) => {
      if (axios.isAxiosError(error) && error.response?.status === 404) return null;
      throw error;
    }),
  });
  const historialQuery = useQuery({
    queryKey: ["morosidad", "configuracion-historial"],
    queryFn: () => financeService.getConfiguracionHistorial(),
  });
  const inmueblesQuery = useQuery({
    queryKey: ["morosidad", "inmuebles"], queryFn: listarInmuebles,
    staleTime: 120_000,
  });
  const tiposQuery = useQuery({
    queryKey: ["morosidad", "tipos"], queryFn: () => financeService.listarTiposInmueble(),
    staleTime: 120_000,
  });
  const expensas = expensasQuery.data?.expensas ?? EXPENSAS_VACIAS;
  const paginacion = expensasQuery.data?.paginacion;
  const configMora = configQuery.data ?? null;
  const historialConfiguracion = historialQuery.data ?? [];
  const inmuebles = inmueblesQuery.data ?? [];
  const tiposInmueble = tiposQuery.data ?? [];
  const isLoading = expensasQuery.isPending;
  const errorCarga = expensasQuery.isError
    ? obtenerMensajeError(expensasQuery.error, "No se pudieron cargar las expensas.") : "";

  async function actualizarExpensas() {
    await queryClient.invalidateQueries({ queryKey: ["morosidad", "expensas"] });
  }
  async function reintentarConsultas() {
    await Promise.all([
      expensasQuery.refetch(), configQuery.refetch(), historialQuery.refetch(),
      inmueblesQuery.refetch(), tiposQuery.refetch(),
    ]);
  }


  useEffect(() => {
    if (!configMora) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormData({
      diaGeneracion: Number(configMora.diaGeneracion),
      diaVencimiento: Number(configMora.diaVencimiento),
      diaDescuentoSaldo: Number(configMora.diaDescuentoSaldo ?? DIA_DESCUENTO_POR_DEFECTO),
      diasGracia: Number(configMora.diasGracia),
      tipoValor: configMora.tipoValor, modoMora: configMora.modoMora,
      valor: Number(configMora.valor), vigenteDesde: "",
    });
  }, [configMora]);

  function abrirFormularioTipo(tipo: TipoInmuebleDTO) {
    setTipoEditando(tipo);
    setNombreTipo(tipo.nombre);
    setTarifaTipo(String(tipo.montoBase));
    setErrorTipo("");
    setDialogTipoAbierto(true);
  }

  async function handleGuardarTipo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validarAccion(rol, "morosidad", "editar").permitido) return;
    if (!tipoEditando?.id) {
      setErrorTipo("Solo es posible editar tipos de departamento existentes.");
      return;
    }
    const montoBase = Number(tarifaTipo);
    if (!nombreTipo.trim() || !tarifaTipo || !Number.isFinite(montoBase) || montoBase < 0 ||
        !/^\d+(\.\d{1,2})?$/.test(tarifaTipo)) {
      setErrorTipo("Revisa el nombre y la tarifa (0 o más, hasta 2 decimales).");
      return;
    }
    setGuardandoTipo(true);
    setErrorTipo("");
    try {
      await financeService.guardarTipoInmueble({ nombre: nombreTipo.trim(), montoBase }, tipoEditando.id);
      setDialogTipoAbierto(false);
      setStrExito("Tarifa del tipo actualizada para próximas generaciones.");
      await queryClient.invalidateQueries({ queryKey: ["morosidad", "tipos"] });
    } catch (error) {
      setErrorTipo(obtenerMensajeError(error, "No se pudo guardar el tipo de departamento."));
    } finally {
      setGuardandoTipo(false);
    }
  }

  async function handleCargarAgua(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expensaDetalle) return;
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setErrorAgua(objValidacion.mensaje);
      return;
    }
    const monto = Number(montoAgua);
    if (montoAgua.trim() === "" || !Number.isFinite(monto) || monto < 0 || !/^\d+(\.\d{1,2})?$/.test(montoAgua.trim())) {
      setErrorAgua("Introduce un importe de agua de 0 o más, con máximo 2 decimales.");
      return;
    }
    setGuardandoAgua(true);
    setErrorAgua("");
    try {
      const actualizada = await financeService.cargarAgua(expensaDetalle.id, monto);
      // El PATCH no devuelve las relaciones: se conservan las del detalle abierto.
      setExpensaDetalle({
        ...expensaDetalle,
        ...actualizada,
        inmueble: expensaDetalle.inmueble,
        pagos: actualizada.pagos ?? expensaDetalle.pagos,
        moras: actualizada.moras ?? expensaDetalle.moras,
        cambiosVencimiento: actualizada.cambiosVencimiento ?? expensaDetalle.cambiosVencimiento,
      });
      const intSaldoAplicado = Number(actualizada.saldoFavorAplicado ?? 0);
      setStrExito(
        `Agua de ${expensaDetalle.inmueble.codigo} (${expensaDetalle.periodo}) registrada: ${formatCurrency(monto)}.` +
          (intSaldoAplicado > 0 ? ` Se cubrieron ${formatCurrency(intSaldoAplicado)} con el saldo a favor.` : "")
      );
      setBolEditandoAgua(false);
      await actualizarExpensas();
    } catch (error) {
      setErrorAgua(obtenerMensajeError(error, "No se pudo registrar el agua de esta expensa."));
    } finally {
      setGuardandoAgua(false);
    }
  }

  // El PATCH devuelve la expensa actualizada: reutilizamos esos valores para
  // refrescar inmediatamente la fila sin esperar otro GET de 25 expensas.
  async function actualizarFilaExpensa(strId: string, resultado: ExpensaDTO) {
    // Cancelamos cualquier consulta anterior que pudiera sobrescribirlos.
    await queryClient.cancelQueries({ queryKey: ["morosidad", "expensas"] });
    queryClient.setQueriesData<PaginaExpensasDTO>(
      { queryKey: ["morosidad", "expensas"] },
      (paginaAnterior) => {
        if (!paginaAnterior?.expensas.some((item) => item.id === strId)) {
          return paginaAnterior;
        }
        return {
          ...paginaAnterior,
          expensas: paginaAnterior.expensas.map((item) =>
            item.id === strId
              ? {
                  ...item,
                  ...resultado,
                  inmueble: item.inmueble,
                  pagos: resultado.pagos ?? item.pagos,
                  moras: resultado.moras ?? item.moras,
                  cambiosVencimiento:
                    resultado.cambiosVencimiento ?? item.cambiosVencimiento,
                }
              : item
          ),
        };
      }
    );

    // Reconciliación en segundo plano: no bloquea el formulario ni otra edición.
    void queryClient.invalidateQueries({ queryKey: ["morosidad", "expensas"] });
  }

  // Guardado desde la celda Agua (sin abrir el detalle). Reutiliza el endpoint existente.
  async function guardarAguaEnTabla(exp: ExpensaDTO, monto: number): Promise<void> {
    const permiso = validarAccion(rol, "morosidad", "editar");
    if (!permiso.permitido) throw new Error(permiso.mensaje);
    if (pagadaConAguaCargada(exp)) throw new Error("No se puede editar agua de una expensa pagada.");
    if ((exp.moras?.length ?? 0) > 0) throw new Error("No se puede editar agua con mora generada.");

    // Confirmamos primero la operación en el servidor. Evita presentar un importe
    // como guardado si el backend lo rechaza (por pagos, mora o plan de cuotas).
    const resultado = await financeService.cargarAgua(exp.id, monto);
    await actualizarFilaExpensa(exp.id, resultado);
    const aplicado = Number(resultado.saldoFavorAplicado ?? 0);
    setStrExito(
      `Agua de ${exp.inmueble.codigo} (${exp.periodo}) guardada: ${formatCurrency(monto)}.` +
        (aplicado > 0 ? ` Se aplicaron ${formatCurrency(aplicado)} de crédito disponible.` : "")
    );
  }

  // Mismas reglas que el agua, salvo que una expensa pagada sí admite un extra nuevo (vuelve a tener deuda).
  async function guardarExtraEnTabla(exp: ExpensaDTO, monto: number, concepto: string): Promise<void> {
    const permiso = validarAccion(rol, "morosidad", "editar");
    if (!permiso.permitido) throw new Error(permiso.mensaje);
    if ((exp.moras?.length ?? 0) > 0) throw new Error("No se puede editar el extra con mora generada.");

    const resultado = await financeService.cargarExtra(exp.id, { montoExtra: monto, ...(monto > 0 ? { concepto } : {}) });
    await actualizarFilaExpensa(exp.id, resultado);
    const aplicado = Number(resultado.saldoFavorAplicado ?? 0);
    setStrExito(
      (monto > 0
        ? `Extra de ${exp.inmueble.codigo} (${exp.periodo}) guardado: ${concepto}, ${formatCurrency(monto)}.`
        : `Se quitó el extra de ${exp.inmueble.codigo} (${exp.periodo}).`) +
        (aplicado > 0 ? ` Se aplicaron ${formatCurrency(aplicado)} de crédito disponible.` : "")
    );
  }

  async function handleSaveConfig() {
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setStrMensajePermiso(objValidacion.mensaje);
      return;
    }
    setStrMensajePermiso("");

    if (formData.diaGeneracion === "" || formData.diaGeneracion < 1 || formData.diaGeneracion > 28) {
      setStrErrorConfig("El día de generación debe estar entre 1 y 28.");
      return;
    }
    if (formData.diaVencimiento === "" || !Number.isInteger(formData.diaVencimiento) ||
        formData.diaVencimiento < 1 || formData.diaVencimiento > 28 ||
        formData.diaVencimiento < Number(formData.diaGeneracion)) {
      setStrErrorConfig("El vencimiento debe estar entre 1 y 28 y no puede preceder a la generación.");
      return;
    }
    if (formData.diaDescuentoSaldo === "" || !Number.isInteger(formData.diaDescuentoSaldo) ||
        formData.diaDescuentoSaldo < Number(formData.diaGeneracion) || formData.diaDescuentoSaldo > Number(formData.diaVencimiento)) {
      setStrErrorConfig("El día de descuento de pagos anticipados debe estar entre el de generación y el de vencimiento.");
      return;
    }
    if (formData.diasGracia === "" || !Number.isInteger(formData.diasGracia) || formData.diasGracia < 0) {
      setStrErrorConfig("Los días de gracia no pueden ser negativos.");
      return;
    }
    if (formData.valor === "" || !Number.isFinite(Number(formData.valor)) || formData.valor < 0) {
      setStrErrorConfig("El valor de la mora no puede ser negativo.");
      return;
    }
    if (formData.tipoValor === "PORCENTAJE" && Number(formData.valor) > 100) {
      setStrErrorConfig("El porcentaje de mora no puede superar el 100%.");
      return;
    }
    if (formData.vigenteDesde && formData.vigenteDesde < fechaHoyBolivia()) {
      setStrErrorConfig("La fecha de vigencia no puede ser anterior a hoy.");
      return;
    }

    setIsSaving(true);
    setStrErrorConfig("");

    try {
      await financeService.actualizarConfiguracion({
        diaGeneracion: Number(formData.diaGeneracion),
        diaVencimiento: Number(formData.diaVencimiento),
        diaDescuentoSaldo: Number(formData.diaDescuentoSaldo),
        diasGracia: Number(formData.diasGracia),
        tipoValor: formData.tipoValor,
        modoMora: formData.modoMora,
        valor: Number(formData.valor),
        ...(formData.vigenteDesde ? { vigenteDesde: formData.vigenteDesde } : {}),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["morosidad", "configuracion"] }),
        queryClient.invalidateQueries({ queryKey: ["morosidad", "configuracion-historial"] }),
      ]);
      setIsConfigOpen(false);
      setStrExito("Configuración de mora actualizada correctamente.");
    } catch (error) {
      setStrErrorConfig(obtenerMensajeError(error, "Ocurrió un error al guardar la configuración."));
    } finally {
      setIsSaving(false);
    }
  }

  function abrirDialogoVencimiento(exp: ExpensaDTO) {
    const permiso = validarAccion(rol, "morosidad", "editar");
    if (!permiso.permitido) {
      setStrMensajePermiso(permiso.mensaje);
      return;
    }
    setStrMensajePermiso("");
    setExpensaDetalle(null);
    setExpensaVencimiento(exp);
    setNuevaFechaVencimiento(exp.fechaVencimiento.slice(0, 10));
    setMotivoVencimiento("");
    setErrorVencimiento("");
  }

  async function handleCambiarVencimiento(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expensaVencimiento) return;
    const fechaMinima = fechaEnBolivia(expensaVencimiento.createdAt);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nuevaFechaVencimiento) || nuevaFechaVencimiento < fechaMinima) {
      setErrorVencimiento(`La fecha debe ser válida y no anterior a ${formatearFecha(fechaMinima + "T12:00:00-04:00")}.`);
      return;
    }
    if (nuevaFechaVencimiento === expensaVencimiento.fechaVencimiento.slice(0, 10)) {
      setErrorVencimiento("Selecciona una fecha distinta a la actual.");
      return;
    }
    if (motivoVencimiento.length > 300) {
      setErrorVencimiento("El motivo no puede superar 300 caracteres.");
      return;
    }
    setGuardandoVencimiento(true);
    setErrorVencimiento("");
    try {
      await financeService.cambiarVencimiento(expensaVencimiento.id, {
        fechaVencimiento: nuevaFechaVencimiento,
        motivo: motivoVencimiento.trim() || undefined,
      });
      setExpensaVencimiento(null);
      setStrExito("Fecha de vencimiento actualizada; el cambio quedó registrado en el historial.");
      await actualizarExpensas();
    } catch (error) {
      setErrorVencimiento(obtenerMensajeError(error, "No se pudo cambiar el vencimiento."));
    } finally {
      setGuardandoVencimiento(false);
    }
  }

  function abrirDialogoPago(exp: ExpensaDTO) {
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setStrMensajePermiso(objValidacion.mensaje);
      return;
    }
    setStrMensajePermiso("");
    setStrExito("");
    setExpensaParaPago(exp);
    setStrMontoPago(calcularSaldoPendiente(exp).toFixed(2));
    setMetodoPago("EFECTIVO");
    setStrReferenciaPago("");
    setStrErrorPago("");
  }

  function cerrarDialogoPago() {
    setExpensaParaPago(null);
    setStrErrorPago("");
  }

  async function handleConfirmarPago(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!expensaParaPago) return;

    const monto = Number(strMontoPago);
    if (!strMontoPago || !Number.isFinite(monto) || monto <= 0 ||
        !/^\d+(\.\d{1,2})?$/.test(strMontoPago)) {
      setStrErrorPago("Ingresa un monto válido, mayor a cero.");
      return;
    }

    setBolGuardandoPago(true);
    setStrErrorPago("");

    try {
      const intPendienteAntes = calcularSaldoPendiente(expensaParaPago);
      const respuesta = await financeService.registrarPago(expensaParaPago.id, {
        monto,
        metodoPago,
        referencia: strReferenciaPago.trim() || undefined,
      });

      const intAplicado = Number(respuesta.montoAplicado ?? Math.min(monto, intPendienteAntes));
      const intRestante = Math.max(intPendienteAntes - intAplicado, 0);
      const intSaldoFavor = Number(respuesta.saldoFavorGenerado ?? 0);
      setExpensaParaPago(null);
      setStrExito(
        `Pago de ${formatCurrency(monto)} registrado en ${expensaParaPago.inmueble.codigo} (${expensaParaPago.periodo}). ` +
          (intRestante > 0
            ? `Saldo pendiente de esta expensa: ${formatCurrency(intRestante)}.`
            : "La expensa quedó pagada.") +
          (intSaldoFavor > 0 ? ` ${formatCurrency(intSaldoFavor)} quedaron como saldo a favor.` : "")
      );
      await actualizarExpensas();
    } catch (error) {
      setStrErrorPago(obtenerMensajeError(error, "Ocurrió un error al registrar el pago."));
    } finally {
      setBolGuardandoPago(false);
    }
  }

  async function handleRevisarMora() {
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setStrMensajePermiso(objValidacion.mensaje);
      return;
    }
    setStrMensajePermiso("");
    setStrErrorAccion("");
    setStrExito("");
    setBolRevisandoMora(true);

    try {
      // Se usa el endpoint del job (no el aplicar-mora por expensa) porque es el
      // único camino que también notifica por correo a los ocupantes afectados.
      const resultado = await financeService.ejecutarMoraJob();

      const strSaldos = resultado.saldosAplicados ? ` Se descontó saldo a favor en ${resultado.saldosAplicados} expensa${resultado.saldosAplicados === 1 ? "" : "s"}.` : "";
      if (resultado.aplicadas > 0) {
        setStrExito(
          `Revisión completa: se aplicó o actualizó mora en ${resultado.aplicadas} expensa${resultado.aplicadas === 1 ? "" : "s"}.${strSaldos}`
        );
      } else {
        setStrExito(`Revisión completa: el backend no aplicó recargos nuevos. Puede ser por fechas, reglas históricas o pagos registrados.${strSaldos}`);
      }
      await actualizarExpensas();
    } catch (error) {
      setStrErrorAccion(obtenerMensajeError(error, "Ocurrió un error al revisar las deudas pendientes."));
    } finally {
      setBolRevisandoMora(false);
    }
  }

  async function handleGenerarMes() {
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setStrMensajePermiso(objValidacion.mensaje);
      return;
    }
    setStrMensajePermiso("");
    setStrErrorAccion("");
    setStrExito("");
    setResultadoGeneracion(null);
    setBolGenerandoMes(true);

    try {
      // Se usa el endpoint del job (forzar=true) en vez de crear expensas una por una
      // porque es el único camino que también notifica por correo a los ocupantes.
      const resultado = await financeService.ejecutarGeneracionJob(true);
      setResultadoGeneracion(resultado);
      setStrExito(`Generación del período ${resultado.periodo ?? periodoActual()}: ${resultado.generadas} nuevas, ${resultado.yaGeneradas?.length ?? 0} ya existentes y ${resultado.pendientes?.length ?? 0} pendientes por error.`);
      await actualizarExpensas();
    } catch (error) {
      setStrErrorAccion(obtenerMensajeError(error, "Ocurrió un error al generar las expensas del mes."));
    } finally {
      setBolGenerandoMes(false);
    }
  }

  // Departamentos que pagan expensa: activos y con alguien asignado (misma regla del backend).
  const departamentosGenerables = inmuebles.filter(
    (inmueble) => inmueble.clase === "DEPARTAMENTO" && inmueble.activo && inmueble.asignado
  );

  function mensajeErrorGenerarUno(error: unknown): string {
    if (axios.isAxiosError(error) && error.response) {
      const { codigo, error: strMensaje } = (error.response.data ?? {}) as { codigo?: string; error?: string };
      switch (codigo) {
        case "EXPENSA_DUPLICADA": return "Ese departamento ya tiene su expensa de ese período.";
        case "SIN_ASIGNAR": return "Ese departamento no tiene a nadie asignado, así que no genera expensa.";
        case "INMUEBLE_INACTIVO": return "Ese departamento está inactivo y no genera expensa.";
        case "NO_ES_DEPARTAMENTO": return "Solo los departamentos pagan expensa.";
        case "SIN_TIPO": return "Ese departamento no tiene un tipo asignado. Asígnale uno primero.";
      }
      if (error.response.status === 404) return "No se encontró el departamento seleccionado.";
      if (strMensaje) return strMensaje;
    }
    return "Ocurrió un error al generar la expensa del departamento.";
  }

  async function handleGenerarUno() {
    const objValidacion = validarAccion(rol, "morosidad", "editar");
    if (!objValidacion.permitido) {
      setStrMensajePermiso(objValidacion.mensaje);
      return;
    }
    setStrMensajePermiso("");
    setStrErrorUnico("");
    setStrExito("");
    if (!strInmuebleUnico) {
      setStrErrorUnico("Selecciona un departamento.");
      return;
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(strPeriodoUnico)) {
      setStrErrorUnico("El período debe tener el formato AAAA-MM (por ejemplo 2026-12).");
      return;
    }
    if (!configMora) {
      setStrErrorUnico("Primero configura las reglas de mora: se necesita el día de vencimiento.");
      return;
    }
    // Igual que el job: el día de vencimiento de la configuración dentro del período.
    const [anio, mes] = strPeriodoUnico.split("-").map(Number);
    const strVencimiento = new Date(Date.UTC(anio, mes - 1, Number(configMora.diaVencimiento))).toISOString().slice(0, 10);

    setBolGenerandoUno(true);
    try {
      const expensa = await financeService.generarExpensaManual({
        inmuebleId: strInmuebleUnico,
        periodo: strPeriodoUnico,
        fechaVencimiento: strVencimiento,
      });
      setStrExito(`Expensa de ${expensa.inmueble?.codigo ?? "el departamento"} generada para ${etiquetaPeriodo(strPeriodoUnico)}.`);
      await actualizarExpensas();
    } catch (error) {
      setStrErrorUnico(mensajeErrorGenerarUno(error));
    } finally {
      setBolGenerandoUno(false);
    }
  }

  // El backend NO soporta filtros por tipo ni búsquedas de texto.
  // Se aplican a la página cargada, y la interfaz lo informa expresamente.
  const filteredExpensas = useMemo(() => {
    const texto = searchTerm.trim().toLocaleLowerCase("es");
    return expensas.filter((exp) =>
      (filtroTipo === "TODOS" || exp.tipoNombre === filtroTipo) &&
      (!texto || [exp.inmueble.codigo, exp.periodo, exp.responsableNombre ?? "", exp.tipoNombre ?? ""]
        .some((valor) => valor.toLocaleLowerCase("es").includes(texto)))
    );
  }, [expensas, filtroTipo, searchTerm]);

  // `aguaRegistradaEn` null = el administrador todavía no cargó el agua de esa expensa.
  const expensasSinAgua = useMemo(
    () => expensas.filter((exp) => !exp.aguaRegistradaEn),
    [expensas]
  );

  function abrirDetalleExpensa(exp: ExpensaDTO, bolCargarAgua = false) {
    setExpensaDetalle(exp);
    setErrorAgua("");
    setMontoAgua(Number(exp.montoAgua) > 0 ? String(Number(exp.montoAgua)) : "");
    setBolEditandoAgua(bolCargarAgua && bolPuedeGestionar && (exp.moras?.length ?? 0) === 0);
  }

  // Si el detalle está abierto cuando se recargan las expensas (tras un pago), se muestra la versión nueva.
  useEffect(() => {
    if (!expensaDetalle) return;
    const actualizada = expensas.find((exp) => exp.id === expensaDetalle.id);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (actualizada && actualizada !== expensaDetalle) setExpensaDetalle(actualizada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expensas]);

  const hayFiltrosActivos =
    filtroPeriodo !== periodoActual() || filtroTipo !== "TODOS" || filtroEstado !== "TODOS" || Boolean(filtroInmuebleId) || Boolean(searchTerm.trim());

  function limpiarFiltros() {
    setPagina(1);
    setFiltroPeriodo(periodoActual());
    setFiltroTipo("TODOS");
    setFiltroEstado("TODOS");
    setFiltroInmuebleId("");
    setSearchTerm("");
  }

  return (
    <div className="px-4 py-6 sm:px-6">
      <div className="mb-6 flex flex-col justify-between gap-4 2xl:flex-row 2xl:items-start">
        <p className="max-w-2xl text-[13px] leading-[1.45] text-muted-foreground">
          Supervisión de expensas generadas por el job automático y aplicación de recargos por mora.
        </p>

        {bolPuedeGestionar && (
          <div className="grid gap-2 sm:grid-cols-2 xl:flex xl:shrink-0">
            {!bolEnSimulacion && (
              <Button asChild className="w-full bg-accent-secondary text-white hover:bg-accent-secondary/80 md:w-auto">
                <Link href={RUTA_SIMULACION}>
                  <FlaskConical className="mr-2 h-4 w-4" />
                  Entorno de Simulación
                </Link>
              </Button>
            )}

            <Button
              variant="outline"
              className="w-full md:w-auto"
              onClick={handleGenerarMes}
              cargando={bolGenerandoMes}
              disabled={bolRevisandoMora}
            >
              <CalendarPlus className="mr-2 h-4 w-4" />
              {bolGenerandoMes ? "Generando..." : "Generar expensas del mes"}
            </Button>

            <Button
              variant="outline"
              className="w-full md:w-auto"
              onClick={handleRevisarMora}
              cargando={bolRevisandoMora}
              disabled={bolGenerandoMes}
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              {bolRevisandoMora ? "Revisando..." : "Revisar mora"}
            </Button>


          <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
            <DialogTrigger asChild>
              <Button variant="outline" className="w-full md:w-auto">
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Configurar reglas de mora
              </Button>
            </DialogTrigger>

            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
              <DialogHeader>
                <DialogTitle className={CLASE_TITULO_DIALOGO}>Configuración de mora y generación</DialogTitle>
                <DialogDescription className="text-[13px] leading-[1.45] text-muted-foreground">
                  Ajusta los parámetros para la generación automática de expensas y recargos.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 py-2">
                <div className="grid gap-1">
                  <label className={CLASE_LABEL_CAMPO}>Día de generación (1-28)</label>
                  <Input
                    type="number"
                    min="1"
                    max="28"
                    value={formData.diaGeneracion}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        diaGeneracion: e.target.value === "" ? "" : Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="grid gap-1">
                  <label htmlFor="diaVencimiento" className={CLASE_LABEL_CAMPO}>Día de vencimiento (1-28)</label>
                  <Input
                    id="diaVencimiento" type="number" min="1" max="28"
                    value={formData.diaVencimiento}
                    onChange={(e) => setFormData((prev) => ({ ...prev, diaVencimiento: e.target.value === "" ? "" : Number(e.target.value) }))}
                  />
                </div>
                <div className="grid gap-1">
                  <label htmlFor="diaDescuentoSaldo" className={CLASE_LABEL_CAMPO}>Día de descuento de pagos anticipados</label>
                  <Input
                    id="diaDescuentoSaldo" type="number" min="1" max="28"
                    value={formData.diaDescuentoSaldo}
                    onChange={(e) => setFormData((prev) => ({ ...prev, diaDescuentoSaldo: e.target.value === "" ? "" : Number(e.target.value) }))}
                  />
                  <p className={CLASE_AYUDA}>Da tiempo a cargar el agua del mes antes de descontar el saldo a favor. Debe estar entre el día de generación y el de vencimiento.</p>
                </div>
                <div className="grid gap-1">
                  <label className={CLASE_LABEL_CAMPO}>Días de gracia</label>
                  <Input
                    type="number"
                    min="0"
                    value={formData.diasGracia}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        diasGracia: e.target.value === "" ? "" : Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-1">
                    <label className={CLASE_LABEL_CAMPO}>Tipo de valor</label>
                    <Select
                      value={formData.tipoValor}
                      onValueChange={(val: TipoValorMora) => setFormData((prev) => ({ ...prev, tipoValor: val }))}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PORCENTAJE">Porcentaje (%)</SelectItem>
                        <SelectItem value="MONTO_FIJO">Monto fijo (Bs)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid gap-1">
                    <label className={CLASE_LABEL_CAMPO}>Valor</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.1"
                      value={formData.valor}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          valor: e.target.value === "" ? "" : Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1">
                  <label className={CLASE_LABEL_CAMPO}>Frecuencia del recargo</label>
                  <Select value={formData.modoMora} onValueChange={(value: "UNICA" | "MENSUAL") => setFormData((prev) => ({ ...prev, modoMora: value }))}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNICA">Una sola vez</SelectItem>
                      <SelectItem value="MENSUAL">Mensualmente</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <label htmlFor="vigenteDesde" className={CLASE_LABEL_CAMPO}>Vigente desde (opcional)</label>
                  <Input id="vigenteDesde" type="date" min={fechaHoyBolivia()}
                    value={formData.vigenteDesde}
                    onChange={(e) => setFormData((prev) => ({ ...prev, vigenteDesde: e.target.value }))} />
                </div>
              </div>
              <p className={CLASE_AYUDA}>
                Sin fecha se aplica desde ahora. Una fecha futura programa la nueva regla.
                Las expensas antiguas conservan su configuración histórica.
              </p>
              <div className="space-y-2 rounded-lg border border-border p-3">
                <h4 className={CLASE_TITULO_SECCION}>Historial de configuraciones</h4>
                {historialConfiguracion.length === 0 ? (
                  <p className={CLASE_AYUDA}>No hay historial disponible.</p>
                ) : (
                  <div className="max-h-36 space-y-2 overflow-y-auto">
                    {historialConfiguracion.map((regla) => (
                      <div key={regla.id} className="border-b border-border pb-2 text-[12px] leading-[1.45] text-foreground last:border-0">
                        <span className="font-medium">{formatearFecha(regla.vigenteDesde)}</span> · {regla.modoMora === "UNICA" ? "Única" : "Mensual"} · {Number(regla.valor)}{regla.tipoValor === "PORCENTAJE" ? "%" : " Bs"}
                        <div className="text-muted-foreground">Generación día {regla.diaGeneracion}, descuento de anticipados día {regla.diaDescuentoSaldo ?? DIA_DESCUENTO_POR_DEFECTO}, vence día {regla.diaVencimiento}, gracia {regla.diasGracia} días</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {strErrorConfig && <p className={CLASE_AVISO_ERROR}>{strErrorConfig}</p>}

              <DialogFooter>
                <Button onClick={handleSaveConfig} cargando={isSaving} className="w-full">
                  <Save className="mr-2 h-4 w-4" />
                  {isSaving ? "Guardando..." : "Guardar configuración"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          </div>
        )}
      </div>

      {strMensajePermiso && <AlertaPermiso mensaje={strMensajePermiso} />}
      {bolPuedeVerCorreos && <AvisoServicioCorreo onVerRegistro={() => setBolRegistroCorreosAbierto(true)} />}
      {errorCarga && (
        <div role="alert" className={`${CLASE_AVISO_ERROR} mb-4 flex flex-wrap items-center justify-between gap-3`}>
          <span>{errorCarga}</span>
          <Button type="button" variant="outline" size="sm" onClick={reintentarConsultas}>Reintentar carga</Button>
        </div>
      )}
      {configQuery.isError && <p role="alert" className={`${CLASE_AVISO_ERROR} mb-4`}>
        No se pudo consultar la configuración de mora. Verifica los permisos o la conexión.
      </p>}
      {strExito && (
        <div className="animate-in fade-in slide-in-from-top-1 duration-300 mb-4 rounded-lg border border-success/20 bg-success-subtle px-3.5 py-2.5 text-[13px] text-success">
          {strExito}
        </div>
      )}
      {strErrorAccion && (
        <div className="animate-in fade-in slide-in-from-top-1 duration-300 mb-4 rounded-lg border border-destructive/20 bg-danger-subtle px-3.5 py-2.5 text-[13px] text-destructive">
          {strErrorAccion}
        </div>
      )}

      {bolPuedeGestionar && !bolEnSimulacion && (
        <Card className="mb-6 shadow-sm">
          <CardHeader>
            <CardTitle className={CLASE_TITULO_SECCION}>Generar la expensa de un solo departamento</CardTitle>
            <p className={CLASE_AYUDA}>Útil para pruebas y demostraciones. No envía avisos por correo y no afecta a los demás departamentos.</p>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_200px_auto] xl:items-end">
              <div>
                <label htmlFor="expensaUnicaInmueble" className={CLASE_LABEL_CAMPO}>Departamento</label>
                <Select value={strInmuebleUnico} onValueChange={setStrInmuebleUnico}>
                  <SelectTrigger id="expensaUnicaInmueble" className="mt-1 w-full">
                    <SelectValue placeholder="Selecciona un departamento" />
                  </SelectTrigger>
                  <SelectContent>
                    {departamentosGenerables.map((inmueble) => (
                      <SelectItem key={inmueble.id} value={inmueble.id}>{inmueble.codigo}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label htmlFor="expensaUnicaPeriodo" className={CLASE_LABEL_CAMPO}>Período (AAAA-MM)</label>
                <Input
                  id="expensaUnicaPeriodo"
                  type="month"
                  className="mt-1"
                  value={strPeriodoUnico}
                  onChange={(e) => setStrPeriodoUnico(e.target.value)}
                />
              </div>
              <Button variant="outline" onClick={handleGenerarUno} cargando={bolGenerandoUno} disabled={bolGenerandoMes || bolRevisandoMora}>
                <CalendarPlus className="mr-2 h-4 w-4" />
                {bolGenerandoUno ? "Generando..." : "Generar solo este"}
              </Button>
            </div>
            {strErrorUnico && <p role="alert" className={`${CLASE_AVISO_ERROR} mt-3`}>{strErrorUnico}</p>}
          </CardContent>
        </Card>
      )}

      {resultadoGeneracion && (
        <Card className="mb-6 border-primary/20 shadow-sm">
          <CardHeader>
            <CardTitle className={CLASE_TITULO_SECCION}>Resultado de generación — {resultadoGeneracion.periodo ?? periodoActual()}</CardTitle>
            <p className={CLASE_AYUDA}>Es el resultado de la última ejecución desde esta pantalla. Repetir la generación no duplica los registros existentes.</p>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-lg border border-border p-3"><p className={CLASE_LABEL_CAMPO}>Generadas</p><p className={`${CLASE_CIFRA} mt-1 text-success`}>{resultadoGeneracion.generadas}</p></div>
            <div className="rounded-lg border border-border p-3"><p className={CLASE_LABEL_CAMPO}>Ya existentes</p><p className={`${CLASE_CIFRA} mt-1 text-foreground`}>{resultadoGeneracion.yaGeneradas?.length ?? 0}</p></div>
            <div className="rounded-lg border border-border p-3"><p className={CLASE_LABEL_CAMPO}>Pendientes por error</p><p className={`${CLASE_CIFRA} mt-1 text-destructive`}>{resultadoGeneracion.pendientes?.length ?? 0}</p></div>
            <div className="rounded-lg border border-border p-3"><p className={CLASE_LABEL_CAMPO}>Excluidas</p><p className={`${CLASE_CIFRA} mt-1 text-muted-foreground`}>{resultadoGeneracion.excluidos?.length ?? 0}</p></div>
            {(resultadoGeneracion.yaGeneradas?.length ?? 0) > 0 && (
              <details className="rounded-lg border border-border p-3 sm:col-span-2 xl:col-span-4">
                <summary className="cursor-pointer text-[13px] font-medium text-foreground">Ver departamentos con expensa existente</summary>
                <p className={`${CLASE_AYUDA} mt-2`}>{resultadoGeneracion.yaGeneradas?.join(", ")}</p>
              </details>
            )}
            {(resultadoGeneracion.pendientes?.length ?? 0) > 0 && (
              <div className="rounded-lg border border-destructive/20 bg-danger-subtle p-3 sm:col-span-2 xl:col-span-4">
                <p className="text-[13px] font-medium text-destructive">Pendientes para reintentar</p>
                <ul className="mt-2 list-inside list-disc space-y-1 text-[12px] text-foreground">
                  {resultadoGeneracion.pendientes?.map((item) => <li key={item.inmuebleId}>{item.codigo}: {item.motivo}</li>)}
                </ul>
                <Button variant="outline" className="mt-3" onClick={handleGenerarMes} cargando={bolGenerandoMes}>Reintentar generación del mes</Button>
              </div>
            )}
            {(resultadoGeneracion.excluidos?.length ?? 0) > 0 && (
              <details className="rounded-lg border border-border p-3 sm:col-span-2 xl:col-span-4">
                <summary className="cursor-pointer text-[13px] font-medium text-foreground">Ver departamentos excluidos</summary>
                <ul className="mt-2 list-inside list-disc space-y-1 text-[12px] text-muted-foreground">
                  {resultadoGeneracion.excluidos?.map((item) => <li key={item.codigo}>{item.codigo}: {item.motivo}</li>)}
                </ul>
              </details>
            )}
            {resultadoGeneracion.motivo && <p className={`${CLASE_AYUDA} sm:col-span-2 xl:col-span-4`}>Motivo: {resultadoGeneracion.motivo}</p>}
            {resultadoGeneracion.correos && (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between xl:col-span-4">
                <p className="text-[13px] text-foreground">
                  <Mail className="mr-1.5 inline h-4 w-4 text-muted-foreground" />
                  Avisos por correo: <span className="font-medium text-success">{resultadoGeneracion.correos.enviados} enviados</span>
                  {" · "}<span className="font-medium text-destructive">{resultadoGeneracion.correos.fallidos} fallidos</span>
                  {" · "}<span className="font-medium text-muted-foreground">{resultadoGeneracion.correos.omitidos} omitidos</span>
                </p>
                <Button size="sm" variant="outline" onClick={() => setBolRegistroCorreosAbierto(true)}>Ver registro de correos</Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Reglas actuales de mora */}
      {!isLoading && configMora && (
        <div className="mb-6 rounded-lg border border-primary/20 bg-primary/5 p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-primary" />
            <h4 className={CLASE_TITULO_SECCION}>Configuración vigente del cron job</h4>
          </div>

          <p className="mt-2 text-[13px] leading-[1.45] text-muted-foreground">
            Las expensas se generan automáticamente el día{" "}
            <span className="font-medium text-foreground">{configMora.diaGeneracion}</span> de cada mes. El
            vencimiento está configurado para el día{" "}
            <span className="font-medium text-foreground">{configMora.diaVencimiento}</span>
            , los pagos anticipados se descuentan desde el día{" "}
            <span className="font-medium text-foreground">{configMora.diaDescuentoSaldo ?? DIA_DESCUENTO_POR_DEFECTO}</span> y el recargo por mora es
            de{" "}
            <span className="font-medium text-foreground">
              {Number(configMora.valor)}
              {configMora.tipoValor === "PORCENTAJE" ? "%" : " Bs"}
            </span>{" "}
            aplicable tras <span className="font-medium text-foreground">{configMora.diasGracia} días</span> de
            gracia desde el vencimiento. Modalidad:{" "}
            <span className="font-medium text-foreground">
              {configMora.modoMora === "UNICA" ? "recargo único" : "recargo mensual"}
            </span>
            .
          </p>
          {bolPuedeVerCorreos && (
            <button
              type="button"
              onClick={() => setBolRegistroCorreosAbierto(true)}
              className="font-caption mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:text-primary/80"
            >
              <Mail className="h-3.5 w-3.5" /> Ver registro de avisos por correo
            </button>
          )}
        </div>
      )}

      {/* Tarifas y agua. Los importes oficiales siempre los calcula el backend. */}
      <Card className="mb-6 shadow-sm">
        <CardHeader>
          <CardTitle className={CLASE_TITULO_SECCION}>Tarifas y agua</CardTitle>
          <p className={CLASE_AYUDA}>
            Las tarifas de cada tipo se aplican a las nuevas expensas. El agua se carga a mano en la expensa de cada
            departamento.
          </p>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-2">
          <section className="space-y-3">
            <h3 className={CLASE_LABEL_CAMPO}>Tipos y tarifas fijas</h3>
            {tiposInmueble.length === 0 ? (
              <p className={CLASE_AYUDA}>No se cargaron tipos de departamento.</p>
            ) : (
              <div className="space-y-2">
                {tiposInmueble.map((tipo) => (
                  <div key={tipo.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="flex items-center gap-3">
                      <span className="font-title flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-[16px] font-bold text-primary">
                        {tipo.nombre}
                      </span>
                      <p className="text-[13px] font-medium tabular-nums text-foreground">
                        {formatCurrency(Number(tipo.montoBase))}
                        <span className="font-normal text-muted-foreground"> / mes</span>
                      </p>
                    </div>
                    {bolPuedeGestionar && <Button size="sm" variant="outline" onClick={() => abrirFormularioTipo(tipo)}>Editar</Button>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className={CLASE_LABEL_CAMPO}>Agua de {etiquetaPeriodo(filtroPeriodo)}</h3>
              {bolPuedeGestionar && (
                <Button size="sm" onClick={() => setBolCargaAguaAbierta(true)}>
                  <Droplets className="h-4 w-4" />
                  Cargar agua del mes
                </Button>
              )}
            </div>
            {expensasSinAgua.length === 0 ? (
              <p className="rounded-lg border border-success/20 bg-success-subtle px-3 py-2 text-[13px] text-success">
                {expensas.length === 0
                  ? "No hay expensas generadas en este mes."
                  : "Todas las expensas de esta página tienen el agua cargada."}
              </p>
            ) : (
              <>
                <p className="text-[13px] leading-[1.45] text-muted-foreground">
                  <span className="font-medium text-destructive">{expensasSinAgua.length}</span>{" "}
                  expensa{expensasSinAgua.length === 1 ? "" : "s"} de esta página todavía no tiene{expensasSinAgua.length === 1 ? "" : "n"} el agua
                  cargada.{bolPuedeGestionar && " Ábrela para registrar su importe."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {expensasSinAgua.slice(0, 12).map((exp) => (
                    <Button key={exp.id} size="sm" variant="outline" onClick={() => abrirDetalleExpensa(exp, true)}>
                      {exp.inmueble.codigo}
                    </Button>
                  ))}
                  {expensasSinAgua.length > 12 && (
                    <span className={`${CLASE_AYUDA} self-center`}>y {expensasSinAgua.length - 12} más</span>
                  )}
                </div>
              </>
            )}
            <p className={CLASE_AYUDA}>
              El agua puede corregirse mientras la expensa no tenga mora y el nuevo total no quede por debajo de lo ya pagado. Una expensa pagada solo admite cargarla si todavía no la tiene.
            </p>
          </section>
        </CardContent>
      </Card>

      {!configQuery.isPending && !configQuery.isError && !configMora && (
        <div role="alert" className={`${CLASE_AVISO_ERROR} mb-6`}>
          No existe una configuración de mora vigente. Antes de ejecutar el proceso mensual,
          un Administrador debe guardar las reglas de generación, vencimiento y mora.
        </div>
      )}

      <ResumenMorosidad expensas={expensas} />

      {bolPuedeVerAnticipados && (
        <div className="mb-6 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className={CLASE_TITULO_SECCION}>Pagos anticipados y saldo a favor</h2>
            <p className={`${CLASE_AYUDA} mt-1`}>Quiénes pagaron por adelantado y cómo se descuenta ese monto de las expensas generadas.</p>
          </div>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href={bolEnSimulacion ? `${RUTA_SIMULACION}/anticipados` : "/admin/morosidad/anticipados"}>
              <PiggyBank className="h-4 w-4" />
              Ver listado
            </Link>
          </Button>
        </div>
      )}

      {/* Registro general */}
      <Card className="gap-0 overflow-hidden py-0 shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className={CLASE_TITULO_SECCION}>Registro general de expensas</h2>
            <p className={`${CLASE_AYUDA} mt-1`}>
              {paginacion ? `${paginacion.total} expensa${paginacion.total === 1 ? "" : "s"}` : `${expensas.length} expensas`}{" "}
              en {etiquetaPeriodo(filtroPeriodo)}
              {filteredExpensas.length !== expensas.length && ` · ${filteredExpensas.length} visibles con los filtros de esta página`}
            </p>
          </div>
          <div className="flex gap-2">
            {hayFiltrosActivos && (
              <Button variant="ghost" size="sm" onClick={limpiarFiltros}>
                <X className="h-4 w-4" />
                Limpiar filtros
              </Button>
            )}
            <Button variant="outline" size="sm" cargando={expensasQuery.isFetching} onClick={() => { void expensasQuery.refetch(); }}>
              <RefreshCw className="h-4 w-4" />
              Actualizar
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 border-b border-border bg-muted/20 px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[170px_150px_170px_minmax(0,1fr)_minmax(0,1.4fr)]">
            <div className="flex flex-col gap-1">
              <label htmlFor="filtro-mes" className={CLASE_LABEL_CAMPO}>Mes</label>
              <Input
                id="filtro-mes"
                type="month"
                className="h-9 cursor-pointer"
                value={filtroPeriodo}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPagina(1);
                  setFiltroPeriodo(e.target.value);
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className={CLASE_LABEL_CAMPO}>Tipo</span>
              <Select value={filtroTipo} onValueChange={setFiltroTipo}>
                <SelectTrigger aria-label="Filtrar por tipo" className="h-9 w-full"><SelectValue placeholder="Tipo" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los tipos</SelectItem>
                  {tiposInmueble.map((tipo) => <SelectItem key={tipo.id} value={tipo.nombre}>Tipo {tipo.nombre}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <span className={CLASE_LABEL_CAMPO}>Estado</span>
              <Select value={filtroEstado} onValueChange={(valor) => { setPagina(1); setFiltroEstado(valor); }}>
                <SelectTrigger aria-label="Filtrar por estado" className="h-9 w-full"><SelectValue placeholder="Estado" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los estados</SelectItem>
                  {(["PENDIENTE", "PARCIAL", "PAGADA", "VENCIDA"] as EstadoExpensa[]).map((estado) => (
                    <SelectItem key={estado} value={estado}>{ETIQUETA_ESTADO[estado]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <span className={CLASE_LABEL_CAMPO}>Departamento</span>
              <Select value={filtroInmuebleId || "TODOS"} onValueChange={(val) => { setPagina(1); setFiltroInmuebleId(val === "TODOS" ? "" : val); }}>
                <SelectTrigger aria-label="Filtrar por departamento" className="h-9 w-full">
                  <SelectValue placeholder="Todos los departamentos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">Todos los departamentos</SelectItem>
                  {inmuebles.map((inmueble) => (
                    <SelectItem key={inmueble.id} value={inmueble.id}>
                      {inmueble.codigo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1 sm:col-span-2 lg:col-span-1">
              <label htmlFor="buscar-expensa" className={CLASE_LABEL_CAMPO}>Buscar</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="buscar-expensa"
                  placeholder="Código, responsable o tipo..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-9"
                />
              </div>
            </div>
          </div>
          <p className={CLASE_AYUDA}>
            Mes, estado y departamento se consultan en el servidor. Tipo y búsqueda filtran solo las {porPagina} expensas de esta página.
          </p>
        </div>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <TablaExpensas
              filteredExpensas={filteredExpensas}
              totalCargadas={expensas.length}
              historialConfiguracion={historialConfiguracion}
              bolPuedeGestionar={bolPuedeGestionar}
              errorCarga={errorCarga}
              onDetalle={(exp) => abrirDetalleExpensa(exp)}
              onGuardarAgua={guardarAguaEnTabla}
              onGuardarExtra={guardarExtraEnTabla}
              onPago={abrirDialogoPago}
            />
          )}
        </CardContent>

        <div className="flex flex-col gap-3 border-t border-border px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <span className={CLASE_AYUDA}>
            Página <span className="font-medium text-foreground">{paginacion?.pagina ?? pagina}</span> de{" "}
            <span className="font-medium text-foreground">{Math.max(paginacion?.totalPaginas ?? 1, 1)}</span>
            {expensasQuery.isFetching ? " · Actualizando…" : ""}
          </span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" disabled={pagina <= 1 || expensasQuery.isFetching}
              onClick={() => setPagina((p) => Math.max(1, p - 1))}>
              <ChevronLeft className="h-4 w-4" />
              Anterior
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={pagina >= (paginacion?.totalPaginas ?? 1) || expensasQuery.isFetching}
              onClick={() => setPagina((p) => p + 1)}>
              Siguiente
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </Card>

      <Dialog open={dialogTipoAbierto} onOpenChange={(abierto) => !guardandoTipo && setDialogTipoAbierto(abierto)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle className={CLASE_TITULO_DIALOGO}>Editar tipo de departamento</DialogTitle>
            <DialogDescription className={CLASE_DESCRIPCION_DIALOGO}>La tarifa se usa para las próximas expensas; no cambia las ya generadas.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={handleGuardarTipo}>
            <div className="space-y-1"><label htmlFor="nombreTipo" className={CLASE_LABEL_CAMPO}>Nombre del tipo</label>
              <Input id="nombreTipo" maxLength={50} required value={nombreTipo} onChange={(e) => setNombreTipo(e.target.value)} placeholder="A, B, C" /></div>
            <div className="space-y-1"><label htmlFor="tarifaTipo" className={CLASE_LABEL_CAMPO}>Tarifa mensual fija (Bs)</label>
              <Input id="tarifaTipo" type="number" min="0" step="0.01" required value={tarifaTipo} onChange={(e) => setTarifaTipo(e.target.value)} /></div>
            {errorTipo && <p role="alert" className={CLASE_AVISO_ERROR}>{errorTipo}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogTipoAbierto(false)} disabled={guardandoTipo}>Cancelar</Button>
              <Button type="submit" cargando={guardandoTipo}>{guardandoTipo ? "Guardando..." : "Guardar tipo"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Diálogo de registro de pago */}
      <Dialog open={expensaParaPago !== null} onOpenChange={(bolOpen) => !bolOpen && cerrarDialogoPago()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className={CLASE_TITULO_DIALOGO}>Registrar pago</DialogTitle>
            <DialogDescription className="text-[13px] leading-[1.45] text-muted-foreground">
              {expensaParaPago &&
                `Expensa ${expensaParaPago.periodo} · ${expensaParaPago.inmueble.codigo}`}
            </DialogDescription>
          </DialogHeader>

          {expensaParaPago && (
            <form onSubmit={handleConfirmarPago} className="flex flex-col gap-3">
              <div className="rounded-lg bg-muted/30 p-3">
                <p className={CLASE_LABEL_CAMPO}>Saldo pendiente</p>
                <p className="font-title mt-1 text-[20px] font-bold leading-[1.2] tracking-[-0.015em] tabular-nums text-foreground">
                  {formatCurrency(calcularSaldoPendiente(expensaParaPago))}
                </p>
              </div>

              <div className="grid gap-1">
                <label htmlFor="montoPago" className="text-[12px] font-medium text-foreground">
                  Monto
                </label>
                <Input
                  id="montoPago"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={strMontoPago}
                  onChange={(event) => setStrMontoPago(event.target.value)}
                />
              </div>

              <div className="grid gap-1">
                <label htmlFor="metodoPago" className="text-[12px] font-medium text-foreground">
                  Método de pago
                </label>
                <Select value={metodoPago} onValueChange={(val: MetodoPago) => setMetodoPago(val)}>
                  <SelectTrigger id="metodoPago" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(ETIQUETA_METODO_PAGO) as MetodoPago[]).map((metodo) => (
                      <SelectItem key={metodo} value={metodo}>
                        {ETIQUETA_METODO_PAGO[metodo]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-1">
                <label htmlFor="referenciaPago" className="text-[12px] font-medium text-foreground">
                  Referencia <span className="text-muted-foreground">(opcional)</span>
                </label>
                <Input
                  id="referenciaPago"
                  placeholder="Comprobante 00123"
                  value={strReferenciaPago}
                  onChange={(event) => setStrReferenciaPago(event.target.value)}
                />
              </div>

              {strErrorPago && <p className={CLASE_AVISO_ERROR}>{strErrorPago}</p>}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={cerrarDialogoPago} disabled={bolGuardandoPago}>
                  Cancelar
                </Button>
                <Button type="submit" cargando={bolGuardandoPago}>
                  {bolGuardandoPago ? "Guardando..." : "Confirmar pago"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Diálogo de detalle de la expensa */}
      <Dialog open={expensaDetalle !== null} onOpenChange={(bolOpen) => !bolOpen && setExpensaDetalle(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle className={CLASE_TITULO_DIALOGO}>Detalle de la expensa</DialogTitle>
            <DialogDescription className="text-[13px] leading-[1.45] text-muted-foreground">
              {expensaDetalle && `${expensaDetalle.periodo} · ${expensaDetalle.inmueble.codigo}`}
            </DialogDescription>
          </DialogHeader>

          {expensaDetalle && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <BadgeEstadoExpensa estado={expensaDetalle.estado} />
                {estaEnPeriodoGracia(expensaDetalle, historialConfiguracion) && (
                  <Badge className="font-caption bg-accent-secondary/10 text-[10px] text-accent-secondary">
                    En período de gracia
                  </Badge>
                )}
                {tieneMoraAplicada(expensaDetalle) && (
                  <Badge className="font-caption bg-danger-subtle text-[10px] text-destructive">
                    Mora aplicada
                  </Badge>
                )}
                {expensaDetalle.planPagoId && (
                  <Badge className="font-caption bg-accent-secondary/10 text-[10px] text-accent-secondary">
                    En plan de pagos
                  </Badge>
                )}
              </div>
              {expensaDetalle.planPagoId && (
                <p className="rounded-lg border border-accent-secondary/30 bg-accent-secondary/10 px-3 py-2 text-[13px] text-foreground">
                  Esta expensa se cobra por las cuotas de un plan de pagos.{" "}
                  <Link href="/admin/pagos/planes" className="font-medium text-primary hover:text-primary/80">Ver planes de pago</Link>
                </p>
              )}

              <div className="flex items-start gap-3 rounded-lg border border-border p-3">
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <p className={CLASE_LABEL_CAMPO}>Responsable de la expensa</p>
                  <p className="mt-1 text-[13px] font-medium text-foreground">{expensaDetalle.responsableNombre || "No registrado"}</p>
                  <p className={CLASE_AYUDA}>{expensaDetalle.responsableRol === "PROPIETARIO" ? "Propietario" : expensaDetalle.responsableRol === "INQUILINO" ? "Inquilino" : "Sin rol registrado"}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className={CLASE_LABEL_CAMPO}>Tipo de departamento</p>
                  <p className="mt-1 text-[13px] text-foreground">
                    {expensaDetalle.tipoNombre ? `Tipo ${expensaDetalle.tipoNombre}` : "No registrado"}
                  </p>
                </div>
                <div>
                  <p className={CLASE_LABEL_CAMPO}>Fecha de generación</p>
                  <p className="mt-1 text-[13px] text-foreground">{formatearFecha(expensaDetalle.createdAt)}</p>
                </div>
                <div>
                  <p className={CLASE_LABEL_CAMPO}>Fecha de vencimiento</p>
                  <p className="mt-1 text-[13px] text-foreground">
                    {formatearFechaCalendario(expensaDetalle.fechaVencimiento)}
                  </p>
                  {bolPuedeGestionar && expensaDetalle.estado !== "PAGADA" && (expensaDetalle.moras?.length ?? 0) === 0 && (
                    <Button variant="outline" size="sm" className="mt-2" onClick={() => abrirDialogoVencimiento(expensaDetalle)}>
                      <CalendarDays className="mr-1 h-4 w-4" /> Cambiar vencimiento
                    </Button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-border p-3">
                <p className={`${CLASE_LABEL_CAMPO} mb-3`}>Desglose de la expensa</p>
                <div className="flex flex-col gap-2 text-[13px] tabular-nums">
                  {/* Un cargo por concepto: el departamento y cada baulera/parqueo con cobro (HU3 CA-4). */}
                  {(expensaDetalle.cargos?.length ?? 0) > 0 ? (
                    expensaDetalle.cargos!.map((cargo) => (
                      <div key={cargo.id} className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">
                          {cargo.clase === "DEPARTAMENTO"
                            ? `Tarifa fija · Departamento ${cargo.codigo}${expensaDetalle.tipoNombre ? ` (tipo ${expensaDetalle.tipoNombre})` : ""}`
                            : `${cargo.clase === "BAULERA" ? "Baulera" : "Parqueo"} ${cargo.codigo}`}
                        </span>
                        <span className="text-foreground">{formatCurrency(Number(cargo.monto))}</span>
                      </div>
                    ))
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Tarifa fija</span>
                      <span className="text-foreground">{formatCurrency(Number(expensaDetalle.montoBase))}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      Agua del período
                      {!expensaDetalle.aguaRegistradaEn && (
                        <span className="font-caption ml-2 rounded-full bg-danger-subtle px-2 py-0.5 text-[10px] text-destructive">
                          Sin cargar
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-2 text-foreground">
                      {formatCurrency(Number(expensaDetalle.montoAgua))}
                      {bolPuedeGestionar && !bolEditandoAgua && !pagadaConAguaCargada(expensaDetalle) && (expensaDetalle.moras?.length ?? 0) === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setMontoAgua(Number(expensaDetalle.montoAgua) > 0 ? String(Number(expensaDetalle.montoAgua)) : "");
                            setErrorAgua("");
                            setBolEditandoAgua(true);
                          }}
                          className="font-caption text-[12px] font-medium text-primary hover:text-primary/80"
                        >
                          {expensaDetalle.aguaRegistradaEn ? "Corregir" : "Cargar agua"}
                        </button>
                      )}
                    </span>
                  </div>
                  {bolEditandoAgua && (
                    <form onSubmit={handleCargarAgua} noValidate className="flex flex-col gap-2 rounded-lg bg-muted/30 p-3">
                      <label htmlFor="montoAgua" className={CLASE_LABEL_CAMPO}>
                        Importe de agua de {expensaDetalle.inmueble.codigo} (Bs)
                      </label>
                      <div className="flex gap-2">
                        <Input
                          id="montoAgua"
                          type="number"
                          min="0"
                          step="0.01"
                          autoFocus
                          placeholder="0.00"
                          value={montoAgua}
                          onChange={(e) => {
                            setMontoAgua(e.target.value);
                            setErrorAgua("");
                          }}
                        />
                        <Button type="button" variant="outline" disabled={guardandoAgua} onClick={() => setBolEditandoAgua(false)}>
                          Cancelar
                        </Button>
                        <Button type="submit" cargando={guardandoAgua}>
                          {guardandoAgua ? "Guardando..." : "Guardar"}
                        </Button>
                      </div>
                      {errorAgua && <p role="alert" className={CLASE_AVISO_ERROR}>{errorAgua}</p>}
                      <p className={CLASE_AYUDA}>
                        Se suma a la tarifa fija y recalcula el total. Desde el día de descuento, el saldo a favor del inmueble cubre el aumento.
                      </p>
                    </form>
                  )}
                  {Number(expensaDetalle.montoExtra ?? 0) > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">{expensaDetalle.extraEtiqueta ?? "Extra"}</span>
                      <span className="text-foreground">{formatCurrency(Number(expensaDetalle.montoExtra))}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="font-medium text-foreground">Total expensa (sin mora)</span>
                    <span className="font-medium text-foreground">{formatCurrency(Number(expensaDetalle.montoTotal))}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Mora acumulada</span>
                    <span className="text-destructive">{formatCurrency(Number(expensaDetalle.montoMora || 0))}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="font-medium text-foreground">Total exigible</span>
                    <span className="font-title text-[18px] font-bold leading-[1.2] tracking-[-0.015em] text-foreground">
                      {formatCurrency(Number(expensaDetalle.montoTotal) + Number(expensaDetalle.montoMora || 0))}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-lg bg-muted/30 p-3">
                <p className={`${CLASE_LABEL_CAMPO} mb-2`}>Estado de cuenta de esta expensa</p>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { etiqueta: "Pagado", valor: resumenSaldo(expensaDetalle).pagado, clase: "text-success" },
                    { etiqueta: "Capital pendiente", valor: resumenSaldo(expensaDetalle).capitalPendiente, clase: "text-foreground" },
                    { etiqueta: "Mora pendiente", valor: resumenSaldo(expensaDetalle).moraPendiente, clase: "text-destructive" },
                    { etiqueta: "Saldo total pendiente", valor: resumenSaldo(expensaDetalle).total, clase: "text-foreground" },
                  ].map((item) => (
                    <div key={item.etiqueta}>
                      <p className={CLASE_AYUDA}>{item.etiqueta}</p>
                      <p className={`text-[13px] font-medium tabular-nums ${item.valor > 0 ? item.clase : "text-muted-foreground"}`}>
                        {formatCurrency(item.valor)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <SaldoFavorInmueble
                strInmuebleId={expensaDetalle.inmuebleId}
                strCodigo={expensaDetalle.inmueble.codigo}
                onVerEstadoCuenta={() => setStrInmuebleCuentaId(expensaDetalle.inmuebleId)}
              />

              <div>
                <p className={`${CLASE_LABEL_CAMPO} mb-2`}>Recargos de mora individuales</p>
                {expensaDetalle.moras?.length ? (
                  <div className="space-y-2">
                    {expensaDetalle.moras.map((mora) => (
                      <div key={mora.id} className="rounded-lg border border-border p-3">
                        <div className="flex justify-between gap-2 text-[13px]">
                          <span className="font-medium text-foreground">Recargo {mora.numero} — {mora.mes}</span>
                          <span className="font-medium tabular-nums text-destructive">{formatCurrency(Number(mora.monto))}</span>
                        </div>
                        <p className={`${CLASE_AYUDA} mt-1`}>Corte: {formatearFechaCalendario(mora.fechaCorte)} · Base: {formatCurrency(Number(mora.base))} · {mora.tipoValor === "PORCENTAJE" ? `${Number(mora.valor)}%` : `Bs ${mora.valor} fijo`}</p>
                      </div>
                    ))}
                  </div>
                ) : <p className={CLASE_AYUDA}>No se registraron recargos para esta expensa.</p>}
              </div>

              <div>
                <p className={`${CLASE_LABEL_CAMPO} mb-2`}>Historial de modificaciones al vencimiento</p>
                {expensaDetalle.cambiosVencimiento?.length ? (
                  <div className="space-y-2">
                    {expensaDetalle.cambiosVencimiento.map((cambio) => (
                      <div key={cambio.id} className="rounded-lg border border-border p-3">
                        <p className="text-[13px] font-medium text-foreground">{formatearFechaCalendario(cambio.fechaAnterior)} → {formatearFechaCalendario(cambio.fechaNueva)}</p>
                        <p className={`${CLASE_AYUDA} mt-1`}>{formatearFecha(cambio.createdAt)}{cambio.motivo ? ` · ${cambio.motivo}` : ""}</p>
                      </div>
                    ))}
                  </div>
                ) : <p className={CLASE_AYUDA}>Sin cambios registrados.</p>}
              </div>

              <div>
                <p className={`${CLASE_LABEL_CAMPO} mb-2`}>Historial de pagos</p>
                {expensaDetalle.pagos.length === 0 ? (
                  <p className={CLASE_AYUDA}>Todavía no se registraron pagos.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {expensaDetalle.pagos.map((pago) => (
                      <div
                        key={pago.id}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
                      >
                        <div>
                          <p className="text-[13px] text-foreground">
                            {pago.metodoPago === "SALDO_A_FAVOR"
                              ? "Saldo a favor"
                              : ETIQUETA_METODO_PAGO[pago.metodoPago]}
                          </p>
                          <p className="font-caption text-[11px] leading-[1.3] tracking-[0.01em] text-muted-foreground">
                            {formatearFecha(pago.fechaPago)}
                            {pago.referencia ? ` · ${pago.referencia}` : ""}
                          </p>
                          <p className="font-caption text-[11px] leading-[1.3] tracking-[0.01em] text-muted-foreground">A capital: {formatCurrency(Number(pago.montoExpensa))} · A mora: {formatCurrency(Number(pago.montoMora))}</p>
                        </div>
                        <p className="text-[13px] font-medium tabular-nums text-success">
                          {formatCurrency(Number(pago.monto))}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setExpensaDetalle(null)}>
                  Cerrar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <DialogoEstadoCuenta strInmuebleId={strInmuebleCuentaId} onCerrar={() => setStrInmuebleCuentaId(null)} />

      {bolPuedeGestionar && (
        <DialogoCargaAgua
          bolAbierto={bolCargaAguaAbierta}
          onCerrar={() => setBolCargaAguaAbierta(false)}
          strPeriodoInicial={filtroPeriodo}
          tiposInmueble={tiposInmueble}
          onGuardado={() => void actualizarExpensas()}
        />
      )}
      {bolPuedeVerCorreos && (
        <DialogoRegistroCorreos bolAbierto={bolRegistroCorreosAbierto} onCerrar={() => setBolRegistroCorreosAbierto(false)} />
      )}

      <Dialog open={expensaVencimiento !== null} onOpenChange={(abierto) => !abierto && !guardandoVencimiento && setExpensaVencimiento(null)}>
        <DialogContent className="sm:max-w-[430px]">
          <DialogHeader>
            <DialogTitle className={CLASE_TITULO_DIALOGO}>Modificar fecha de vencimiento</DialogTitle>
            <DialogDescription className={CLASE_DESCRIPCION_DIALOGO}>
              {expensaVencimiento ?`${expensaVencimiento.inmueble.codigo} · ${expensaVencimiento.periodo}` : ""}. Solo se permite si la expensa no está pagada ni tiene recargos de mora.
            </DialogDescription>
          </DialogHeader>
          {expensaVencimiento && (
            <form className="space-y-4" onSubmit={handleCambiarVencimiento}>
              <div className="space-y-1">
                <label htmlFor="nuevaFechaVencimiento" className={CLASE_LABEL_CAMPO}>Nuevo vencimiento</label>
                <Input id="nuevaFechaVencimiento" type="date" value={nuevaFechaVencimiento}
                  min={fechaEnBolivia(expensaVencimiento.createdAt)} onChange={(event) => setNuevaFechaVencimiento(event.target.value)} required />
              </div>
              <div className="space-y-1">
                <label htmlFor="motivoVencimiento" className={CLASE_LABEL_CAMPO}>Motivo (opcional)</label>
                <Input id="motivoVencimiento" value={motivoVencimiento} maxLength={300} onChange={(event) => setMotivoVencimiento(event.target.value)} placeholder="Ej. acuerdo de pago, feriado" />
              </div>
              {errorVencimiento && <p className={CLASE_AVISO_ERROR}>{errorVencimiento}</p>}
              <DialogFooter>
                <Button variant="outline" type="button" disabled={guardandoVencimiento} onClick={() => setExpensaVencimiento(null)}>Cancelar</Button>
                <Button type="submit" cargando={guardandoVencimiento}>{guardandoVencimiento ? "Guardando..." : "Guardar cambio"}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
// Provider aislado: no altera otras pantallas ni deja datos financieros cacheados entre sesiones.
export default function GeneracionExpensasAdminPage() {
  return (
    <QueryProvider>
      <Suspense fallback={<div className="px-4 py-6 text-[13px] text-muted-foreground">Cargando morosidad...</div>}>
        <ContenidoMorosidad />
      </Suspense>
    </QueryProvider>
  );
}
