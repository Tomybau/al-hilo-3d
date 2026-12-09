/**
 * Lectura del estado en vivo que manda la planta.
 *
 * El cuerpo es el mismo diccionario que la Raspberry ya arma para su panel
 * local (`_state_dict()` en printfleet/web/app.py): se reutiliza tal cual para
 * no tener dos formatos que se desincronizan. Por eso aca se lee a la
 * defensiva: si manana ese diccionario cambia, la pagina muestra de menos pero
 * no se rompe.
 */

/** Pasados estos segundos sin noticias, lo que se ve ya no es confiable. */
export const SIN_DATOS_SEGUNDOS = 90;

export type EstadoEnVivo = {
  fleetId: string;
  online: boolean;
  printState: string | null;
  filename: string | null;
  /** 0 a 100. */
  progreso: number | null;
  etaSegundos: number | null;
  extrusor: { temp: number | null; objetivo: number | null };
  cama: { temp: number | null; objetivo: number | null };
  error: string | null;
  /** Segundos desde que el VPS recibio el ultimo latido (reloj del servidor). */
  haceSegundos: number;
  sinDatos: boolean;
};

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function texto(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function temperaturas(value: unknown): { temp: number | null; objetivo: number | null } {
  const obj = (value ?? {}) as Record<string, unknown>;
  return { temp: num(obj.temp), objetivo: num(obj.target) };
}

export function leerEstado(fleetId: string, data: unknown, receivedAt: Date, ahora = new Date()): EstadoEnVivo {
  const d = (data ?? {}) as Record<string, unknown>;
  // La antiguedad se mide con el reloj del SERVIDOR, no con el de la Raspberry:
  // si la Pi tiene la hora mal puesta, igual queremos saber si dejo de reportar.
  const haceSegundos = Math.max(0, Math.round((ahora.getTime() - receivedAt.getTime()) / 1000));

  return {
    fleetId,
    online: d.online === true,
    printState: texto(d.print_state),
    filename: texto(d.filename),
    progreso: num(d.progress),
    etaSegundos: num(d.eta_seconds),
    extrusor: temperaturas(d.extruder),
    cama: temperaturas(d.bed),
    error: texto(d.error),
    haceSegundos,
    sinDatos: haceSegundos > SIN_DATOS_SEGUNDOS,
  };
}

/** "2 h 15 min" para lo que falta. */
export function formatearEta(segundos: number | null): string | null {
  if (segundos === null || segundos <= 0) return null;
  const h = Math.floor(segundos / 3600);
  const m = Math.round((segundos % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

const NOMBRES: Record<string, string> = {
  printing: "Imprimiendo",
  paused: "En pausa",
  complete: "Terminada",
  completed: "Terminada",
  cancelled: "Cancelada",
  standby: "Lista",
  error: "Con error",
};

export function nombreEstado(printState: string | null, online: boolean): string {
  if (!online) return "Apagada";
  if (!printState) return "Sin datos";
  return NOMBRES[printState.trim().toLowerCase()] ?? printState;
}
