/**
 * Confirmar (o rechazar) el stock que produjo una impresion.
 *
 * Esto puede llegar por dos caminos a la vez: el boton de Telegram y la pagina
 * /produccion. Si los dos se tocan casi al mismo tiempo, el stock no puede
 * sumarse dos veces.
 *
 * La garantia no esta en revisar antes y escribir despues (entre una cosa y la
 * otra entra el otro camino), sino en que el UPDATE mismo exija que el trabajo
 * siga PENDING. Solo una de las dos llamadas va a modificar una fila; la otra
 * modifica cero y se entera de que llego tarde.
 */
import { prisma } from "@/lib/db";

export type ResultadoConfirmacion =
  | { ok: true; sumado: number; juguete: string }
  | { ok: false; motivo: "no_existe" | "ya_resuelto" | "juguete_invalido" | "cantidad_invalida" };

export async function confirmarStock(opts: {
  printJobId: number;
  toyId: number;
  units: number;
  userId?: number | null;
  /** Guarda "este archivo imprime N de este juguete" para no volver a elegirlo. */
  recordarArchivo?: boolean;
}): Promise<ResultadoConfirmacion> {
  const { printJobId, toyId, units, userId, recordarArchivo } = opts;

  if (!Number.isInteger(units) || units <= 0 || units > 10_000) {
    return { ok: false, motivo: "cantidad_invalida" };
  }

  const job = await prisma.printJob.findUnique({
    where: { id: printJobId },
    select: { id: true, stockStatus: true, filename: true },
  });
  if (!job) return { ok: false, motivo: "no_existe" };
  if (job.stockStatus !== "PENDING") return { ok: false, motivo: "ya_resuelto" };

  const toy = await prisma.toy.findUnique({ where: { id: toyId }, select: { id: true, name: true } });
  if (!toy) return { ok: false, motivo: "juguete_invalido" };

  const resultado = await prisma.$transaction(async (tx) => {
    // El `stockStatus: "PENDING"` del where es el candado: si otro camino ya
    // confirmo, esto afecta 0 filas y no se suma nada.
    const tocadas = await tx.printJob.updateMany({
      where: { id: printJobId, stockStatus: "PENDING" },
      data: {
        stockStatus: "CONFIRMED",
        toyId,
        units,
        stockAddedQty: units,
        confirmedById: userId ?? null,
        confirmedAt: new Date(),
      },
    });
    if (tocadas.count !== 1) return false;

    // El stock SIEMPRE se mueve por incremento, nunca escribiendo un total:
    // asi no pisa una venta que ocurra en el mismo momento.
    await tx.toy.update({ where: { id: toyId }, data: { stock: { increment: units } } });

    if (recordarArchivo && job.filename) {
      await tx.gcodeMapping.upsert({
        where: { filename: job.filename },
        create: { filename: job.filename, toyId, unitsPerPlate: units },
        update: { toyId, unitsPerPlate: units },
      });
    }
    return true;
  });

  if (!resultado) return { ok: false, motivo: "ya_resuelto" };
  return { ok: true, sumado: units, juguete: toy.name };
}

/** "Salio mal": se registra que no suma stock, sin tocar ningun juguete. */
export async function rechazarStock(opts: {
  printJobId: number;
  userId?: number | null;
}): Promise<{ ok: boolean; motivo?: "no_existe" | "ya_resuelto" }> {
  const tocadas = await prisma.printJob.updateMany({
    where: { id: opts.printJobId, stockStatus: "PENDING" },
    data: {
      stockStatus: "REJECTED",
      confirmedById: opts.userId ?? null,
      confirmedAt: new Date(),
    },
  });
  if (tocadas.count === 1) return { ok: true };

  const existe = await prisma.printJob.count({ where: { id: opts.printJobId } });
  return { ok: false, motivo: existe ? "ya_resuelto" : "no_existe" };
}
