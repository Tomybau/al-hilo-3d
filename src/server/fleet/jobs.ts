/**
 * Reglas de los trabajos de impresion que reporta la planta.
 *
 * El reporter reenvia los ultimos ~30 trabajos de cada impresora cada tanto, no
 * solo los nuevos: asi se recuperan los que ocurrieron mientras el VPS o
 * internet estaban caidos. Eso significa que el MISMO trabajo llega muchas
 * veces, y de ahi salen las dos reglas que no se pueden romper:
 *
 *  1. El reenvio nunca toca los campos que escribe la app (el juguete, las
 *     unidades, quien confirmo). Si los tocara, un reenvio borraria una
 *     confirmacion que alguien ya hizo.
 *  2. El estado no retrocede. Un IN_PROGRESS que llega tarde, despues de que el
 *     trabajo ya termino, se ignora.
 */
import type { PrintJobStatus, StockStatus } from "@prisma/client";

export const TERMINAL_STATUSES = ["COMPLETED", "CANCELLED", "ERROR"] as const;

export function isTerminal(status: PrintJobStatus): boolean {
  return (TERMINAL_STATUSES as readonly string[]).includes(status);
}

/**
 * Traduce el estado que usa Moonraker en `server.history.list`.
 *
 * Los estados de corte (se apago Klipper, se reinicio el servidor, se
 * interrumpio) no son "cancelado por una persona": son una impresion que se
 * corto sola, y para el negocio eso es un error.
 */
export function translateStatus(raw: string): PrintJobStatus {
  switch (raw.trim().toLowerCase()) {
    case "completed":
      return "COMPLETED";
    case "cancelled":
    case "canceled":
      return "CANCELLED";
    case "in_progress":
      return "IN_PROGRESS";
    default:
      // error, klippy_shutdown, klippy_disconnect, interrupted, server_exit y
      // cualquier estado nuevo que agregue Moonraker.
      return "ERROR";
  }
}

/**
 * Que hacer con el stock cuando un trabajo llega a su estado final. Se decide
 * UNA sola vez; despues solo lo cambia una persona al confirmar o rechazar.
 *
 * `stockDesde` es la fecha en que la planta empezo a reportar. Las impresoras
 * guardan cientos de trabajos viejos, y el reporter los manda en su primera
 * sincronizacion: si esos pidieran confirmacion, alguien sumaria de nuevo un
 * stock que ya conto a mano hace semanas. Por eso se guardan para el historial
 * y las metricas, pero no preguntan nada.
 */
export function initialStockStatus(
  status: PrintJobStatus,
  endedAt?: Date | null,
  stockDesde?: Date | null,
): StockStatus | null {
  if (!isTerminal(status)) return null;
  if (status !== "COMPLETED") return "NOT_APPLICABLE";
  if (stockDesde && endedAt && endedAt < stockDesde) return "NOT_APPLICABLE";
  return "PENDING";
}

/** Gramos a partir de los milimetros de filamento que informa Moonraker. */
export function gramsFromMm(
  lengthMm: number,
  diameterMm: number,
  densityGramsPerCm3: number,
): number {
  const radiusCm = diameterMm / 2 / 10;
  const lengthCm = lengthMm / 10;
  return Math.PI * radiusCm * radiusCm * lengthCm * densityGramsPerCm3;
}
