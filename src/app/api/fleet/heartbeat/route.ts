/**
 * Latido de la planta: cada ~30 segundos la Raspberry manda el estado de cada
 * impresora tal cual lo ve Moonraker.
 *
 * No se encola ni se reintenta: si un latido se pierde, el siguiente llega en
 * 30 segundos. Lo unico que importa es no guardar un estado viejo encima de uno
 * nuevo, que es lo que pasaria si dos latidos se cruzan en la red.
 */
import { z } from "zod";
import { prisma } from "@/lib/db";
import { denyUnauthorizedFleet } from "@/lib/fleet-auth";

export const dynamic = "force-dynamic";

const heartbeatSchema = z.object({
  fleetId: z.string().trim().min(1).max(64),
  /** Reloj de la Raspberry. Solo se usa para ordenar latidos entre si. */
  sentAt: z.coerce.date(),
  /** El estado sin interpretar: progreso, temperaturas, archivo, etc. */
  data: z.record(z.unknown()),
});

export async function POST(req: Request) {
  const denied = denyUnauthorizedFleet(req);
  if (denied) return denied;

  let parsed;
  try {
    parsed = heartbeatSchema.safeParse(await req.json());
  } catch {
    return Response.json({ error: "Cuerpo invalido." }, { status: 400 });
  }
  if (!parsed.success) {
    return Response.json({ error: "Datos invalidos.", detalle: parsed.error.flatten() }, { status: 400 });
  }
  const { fleetId, sentAt, data } = parsed.data;

  // Se actualiza solo si lo guardado es MAS VIEJO que esto. Un latido demorado
  // que llega despues de uno mas nuevo no entra (count === 0) y se descarta.
  const updated = await prisma.printerLiveState.updateMany({
    where: { fleetId, sentAt: { lt: sentAt } },
    data: { data: data as object, sentAt, receivedAt: new Date() },
  });

  if (updated.count === 0) {
    try {
      await prisma.printerLiveState.create({ data: { fleetId, sentAt, data: data as object } });
    } catch (err) {
      // P2002 = otra peticion creo la fila entre el updateMany y el create. Esa
      // fila es igual de nueva o mas, asi que no hay nada que corregir.
      if ((err as { code?: string }).code !== "P2002") throw err;
    }
  }

  return Response.json({ ok: true });
}
