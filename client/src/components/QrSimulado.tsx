"use client";

import { useMemo } from "react";

const MODULOS = 25; // cuadrícula de 25 x 25, como un QR versión 2
const BORDE = 2; // margen blanco alrededor

/** Número de 32 bits a partir de un texto (FNV-1a): la misma expensa siempre dibuja el mismo QR. */
function semillaDe(texto: string): number {
  let hash = 2166136261;
  for (let i = 0; i < texto.length; i += 1) {
    hash ^= texto.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Generador pseudoaleatorio determinista (mulberry32). */
function generador(semilla: number): () => number {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cuadro de esquina: borde negro, anillo blanco y centro negro de 3 x 3. */
function enCuadroDeEsquina(x: number, y: number): boolean {
  const anillo = Math.max(Math.abs(x - 3), Math.abs(y - 3));
  return anillo !== 2 && anillo <= 3;
}

/** Patrón de alineación (5 x 5) cerca de la esquina inferior derecha. */
function enAlineacion(x: number, y: number): boolean {
  const anillo = Math.max(Math.abs(x), Math.abs(y));
  return anillo !== 1 && anillo <= 2;
}

function construirModulos(semilla: string): boolean[][] {
  const azar = generador(semillaDe(semilla));
  const centroAlineacion = MODULOS - 7;
  const celdas: boolean[][] = [];

  for (let y = 0; y < MODULOS; y += 1) {
    const fila: boolean[] = [];
    for (let x = 0; x < MODULOS; x += 1) {
      const esquinas = [
        [0, 0],
        [MODULOS - 7, 0],
        [0, MODULOS - 7],
      ];
      const esquina = esquinas.find(([ex, ey]) => x >= ex - 1 && x <= ex + 7 && y >= ey - 1 && y <= ey + 7);

      let negro: boolean;
      if (esquina) {
        const [ex, ey] = esquina;
        const dentro = x >= ex && x < ex + 7 && y >= ey && y < ey + 7;
        negro = dentro && enCuadroDeEsquina(x - ex, y - ey); // fuera del cuadro queda el separador blanco
      } else if (Math.abs(x - centroAlineacion) <= 2 && Math.abs(y - centroAlineacion) <= 2) {
        negro = enAlineacion(x - centroAlineacion, y - centroAlineacion);
      } else if (y === 6) {
        negro = x % 2 === 0; // línea de sincronía horizontal
      } else if (x === 6) {
        negro = y % 2 === 0; // línea de sincronía vertical
      } else {
        negro = azar() < 0.5;
      }
      fila.push(negro);
    }
    celdas.push(fila);
  }
  return celdas;
}

/**
 * QR FALSO: dibuja una cuadrícula de módulos negros y blancos con los tres cuadros de esquina típicos. El
 * patrón sale del texto `semilla` (el id de la expensa), así que es siempre el mismo para la misma expensa.
 * No contiene ningún dato: no se puede escanear ni cobra nada.
 */
export function QrSimulado({ semilla, className }: { semilla: string; className?: string }) {
  const trazado = useMemo(() => {
    const partes: string[] = [];
    construirModulos(semilla).forEach((fila, y) =>
      fila.forEach((negro, x) => {
        if (negro) partes.push(`M${x} ${y}h1v1h-1z`);
      })
    );
    return partes.join("");
  }, [semilla]);

  const lado = MODULOS + BORDE * 2;
  return (
    <svg
      role="img"
      aria-label="Código QR simulado"
      viewBox={`${-BORDE} ${-BORDE} ${lado} ${lado}`}
      shapeRendering="crispEdges"
      className={`rounded-lg bg-white ${className ?? ""}`}
    >
      <path d={trazado} className="fill-zinc-950" />
    </svg>
  );
}
