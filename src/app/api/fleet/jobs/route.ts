/**
 * Trabajos de impresion que reporta la planta.
 *
 * Recibe una tanda (los ultimos trabajos de cada impresora) y la guarda de forma
 * idempotente: mandar la misma tanda diez veces deja el mismo resultado que
 * mandarla una. Ver src/server/fleet/jobs.ts para las reglas.
 */
import { z } from "zod";
import { prisma } from "@/lib/db";
import { denyUnauthorizedFleet } from "@/lib/fleet-auth";
import { initialStockStatus, isTerminal, translateStatus } from "@/server/fleet/jobs";

export const dynamic = "force-dynamic";

/** Cuando empezo a reportar la planta. Ver `initialStockStatus`. */
const CLAVE_CORTE = "planta_stock_desde";

/**
 * Lee la fecha de puesta en marcha, y la fija la primera vez que la planta
 * reporta. Que se fije sola es a proposito: no hay un paso manual que alguien
 * pueda olvidarse, y el momento correcto es exactamente ese.
 */
async function corteDeStock(): Promise<Date> {
  const guardado = await prisma.setting.findUnique({ where: { key: CLAVE_CORTE } });
  if (guardado) return new Date(guardado.value);

  const ahora = new Date();
  try {
    await prisma.setting.create({ data: { key: CLAVE_CORTE, value: ahora.toISOString() } });
    return ahora;
  } catch {
    // Otra peticion simultanea lo creo primero; vale la suya.
    const otra = await prisma.setting.findUnique({ where: { key: CLAVE_CORTE } });
    return otra ? new Date(otra.value) : ahora;
  }
}

const jobSchema = z.object({
  fleetId: z.string().trim().min(1).max(64),
  moonrakerJobId: z.string().trim().min(1).max(64),
  startedAt: z.coerce.date(),
  endedAt: z.coerce.date().nullish(),
  /** Estado crudo de Moonraker; se traduce aca, no en la Pi. */
  status: z.string().trim().min(1).max(40),
  filename: z.string().trim().max(400).nullish(),
  printDurationSec: z.number().int().nonnegative().nullish(),
  filamentUsedMm: z.number().nonnegative().nullish(),
  filamentGrams: z.number().nonnegative().nullish(),
  material: z.string().trim().max(40).nullish(),
  meta: z.record(z.unknown()).nullish(),
});

const bodySchema = z.object({ jobs: z.array(jobSchema).max(200) });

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

  const printers = await prisma.printer.findMany({
    where: { fleetId: { not: null } },
    select: { id: true, fleetId: true },
  });
  const byFleetId = new Map(printers.map((p) => [p.fleetId as string, p.id]));

  const stockDesde = await corteDeStock();

  let creados = 0;
  let actualizados = 0;
  let sinCambios = 0;
  const desconocidas = new Set<string>();

  for (const job of parsed.data.jobs) {
    const printerId = byFleetId.get(job.fleetId);
    if (printerId === undefined) {
      // La impresora todavia no esta vinculada en /impresoras. No es un error
      // del reporter: se avisa para que alguien la vincule, y se sigue.
      desconocidas.add(job.fleetId);
      continue;
    }

    const status = translateStatus(job.status);
    const datosDelReporter = {
      endedAt: job.endedAt ?? null,
      status,
      filename: job.filename ?? null,
      printDurationSec: job.printDurationSec ?? null,
      filamentUsedMm: job.filamentUsedMm ?? null,
      filamentGrams: job.filamentGrams ?? null,
      material: job.material ?? null,
      meta: (job.meta ?? undefined) as object | undefined,
    };

    const clave = {
      printerId_moonrakerJobId_startedAt: {
        printerId,
        moonrakerJobId: job.moonrakerJobId,
        startedAt: job.startedAt,
      },
    };

    const existente = await prisma.printJob.findUnique({
      where: clave,
      select: { id: true, status: true, stockStatus: true },
    });

    if (!existente) {
      try {
        await prisma.printJob.create({
          data: {
            printerId,
            moonrakerJobId: job.moonrakerJobId,
            startedAt: job.startedAt,
            ...datosDelReporter,
            stockStatus: initialStockStatus(status, job.endedAt ?? null, stockDesde),
          },
        });
        creados++;
      } catch (err) {
        // P2002 = otro envio simultaneo lo creo primero. El suyo tiene los
        // mismos datos, asi que no hay nada que arreglar.
        if ((err as { code?: string }).code !== "P2002") throw err;
        sinCambios++;
      }
      continue;
    }

    if (isTerminal(existente.status)) {
      // Ya termino: ningun reenvio posterior puede cambiarlo, ni para volver a
      // IN_PROGRESS ni para reescribir lo que ya quedo registrado.
      sinCambios++;
      continue;
    }

    await prisma.printJob.update({
      where: { id: existente.id },
      data: {
        ...datosDelReporter,
        // El estado del stock se fija una sola vez, al terminar. Si por algun
        // motivo ya tenia uno, se respeta.
        ...(existente.stockStatus === null
          ? { stockStatus: initialStockStatus(status, job.endedAt ?? null, stockDesde) }
          : {}),
      },
    });
    actualizados++;
  }

  return Response.json({
    ok: true,
    creados,
    actualizados,
    sinCambios,
    impresorasSinVincular: [...desconocidas],
  });
}
