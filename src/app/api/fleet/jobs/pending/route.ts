/**
 * Impresiones terminadas que todavia nadie confirmo. La usa el comando
 * /pendientes del bot para no dejar nada colgado.
 */
import { prisma } from "@/lib/db";
import { denyUnauthorizedFleet } from "@/lib/fleet-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = denyUnauthorizedFleet(req);
  if (denied) return denied;

  const pendientes = await prisma.printJob.findMany({
    where: { stockStatus: "PENDING" },
    orderBy: { endedAt: "desc" },
    take: 50,
    select: {
      moonrakerJobId: true,
      filename: true,
      endedAt: true,
      filamentGrams: true,
      printDurationSec: true,
      printer: { select: { name: true, fleetId: true } },
    },
  });

  // Para cada archivo conocido se sugiere juguete y cantidad, asi el bot puede
  // ofrecer "Sumar 4" en vez de obligar a elegir todo a mano.
  const archivos = [...new Set(pendientes.map((p) => p.filename).filter((f): f is string => !!f))];
  const mapeos = archivos.length
    ? await prisma.gcodeMapping.findMany({
        where: { filename: { in: archivos } },
        select: { filename: true, unitsPerPlate: true, toy: { select: { id: true, name: true } } },
      })
    : [];
  const porArchivo = new Map(mapeos.map((m) => [m.filename, m]));

  return Response.json({
    ok: true,
    pendientes: pendientes.map((p) => {
      const sugerencia = p.filename ? porArchivo.get(p.filename) : undefined;
      return {
        fleetId: p.printer.fleetId,
        impresora: p.printer.name,
        moonrakerJobId: p.moonrakerJobId,
        archivo: p.filename,
        terminoEn: p.endedAt,
        gramos: p.filamentGrams,
        duracionSeg: p.printDurationSec,
        sugerencia: sugerencia
          ? { toyId: sugerencia.toy.id, juguete: sugerencia.toy.name, unidades: sugerencia.unitsPerPlate }
          : null,
      };
    }),
  });
}
