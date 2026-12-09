/**
 * Confirmar o rechazar el stock de una impresion desde Telegram.
 *
 * El bot identifica el trabajo con la clave natural (`fleetId` + job de
 * Moonraker) y no con el id interno del sistema: asi la Raspberry no necesita
 * conocer ningun id del servidor, y el boton de Telegram entra en los 64 bytes
 * que permite un callback.
 */
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { denyUnauthorizedFleet } from "@/lib/fleet-auth";
import { confirmarStock, rechazarStock } from "@/server/fleet/confirm";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  fleetId: z.string().trim().min(1).max(64),
  moonrakerJobId: z.string().trim().min(1).max(64),
  accion: z.enum(["confirmar", "rechazar"]),
  units: z.number().int().positive().max(10_000).optional(),
  toyId: z.number().int().positive().optional(),
  /** Para atribuir la confirmacion a la persona que apreto el boton. */
  telegramChatId: z.string().trim().max(64).optional(),
  recordarArchivo: z.boolean().optional(),
});

export async function POST(req: Request) {
  const denied = denyUnauthorizedFleet(req);
  if (denied) return denied;

  let parsed;
  try {
    parsed = bodySchema.safeParse(await req.json());
  } catch {
    return Response.json({ error: "Cuerpo invalido." }, { status: 400 });
  }
  if (!parsed.success) {
    return Response.json({ error: "Datos invalidos.", detalle: parsed.error.flatten() }, { status: 400 });
  }
  const { fleetId, moonrakerJobId, accion, telegramChatId, recordarArchivo } = parsed.data;

  const job = await prisma.printJob.findFirst({
    where: { moonrakerJobId, printer: { fleetId } },
    orderBy: { startedAt: "desc" },
    select: { id: true, filename: true, stockStatus: true },
  });
  if (!job) return Response.json({ error: "No encuentro esa impresion." }, { status: 404 });

  const user = telegramChatId
    ? await prisma.user.findUnique({ where: { telegramChatId }, select: { id: true, active: true } })
    : null;
  const userId = user?.active ? user.id : null;

  if (accion === "rechazar") {
    const res = await rechazarStock({ printJobId: job.id, userId });
    revalidatePath("/produccion");
    return res.ok
      ? Response.json({ ok: true })
      : Response.json({ error: res.motivo === "ya_resuelto" ? "Ya estaba resuelta." : "No existe." }, { status: 409 });
  }

  // Si el bot no dice que juguete es, se usa lo que se recordo para ese archivo.
  let toyId = parsed.data.toyId;
  let units = parsed.data.units;
  if ((toyId === undefined || units === undefined) && job.filename) {
    const recordado = await prisma.gcodeMapping.findUnique({
      where: { filename: job.filename },
      select: { toyId: true, unitsPerPlate: true },
    });
    toyId ??= recordado?.toyId;
    units ??= recordado?.unitsPerPlate;
  }
  if (toyId === undefined || units === undefined) {
    return Response.json(
      { error: "Falta saber que juguete es.", necesitaJuguete: true },
      { status: 409 },
    );
  }

  const res = await confirmarStock({ printJobId: job.id, toyId, units, userId, recordarArchivo });
  revalidatePath("/produccion");
  revalidatePath("/juguetes");
  if (!res.ok) {
    const status = res.motivo === "ya_resuelto" ? 409 : 400;
    return Response.json({ error: res.motivo }, { status });
  }
  return Response.json({ ok: true, sumado: res.sumado, juguete: res.juguete });
}
