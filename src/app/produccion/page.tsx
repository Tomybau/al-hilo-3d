import { Factory } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/current-user";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PendingSection, type PendingJob, type ToyOption } from "./pending-section";

export const dynamic = "force-dynamic";

/** Las fechas se formatean en el servidor: evita que el navegador muestre otra
 *  zona horaria distinta a la del servidor y rompa la hidratacion. */
const fecha = new Intl.DateTimeFormat("es-AR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function duracion(segundos: number | null): string | null {
  if (segundos === null || segundos <= 0) return null;
  const h = Math.floor(segundos / 3600);
  const m = Math.round((segundos % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

const ESTADOS: Record<string, { texto: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  IN_PROGRESS: { texto: "Imprimiendo", variant: "default" },
  COMPLETED: { texto: "Terminada", variant: "secondary" },
  CANCELLED: { texto: "Cancelada", variant: "outline" },
  ERROR: { texto: "Cortada", variant: "destructive" },
};

const STOCK: Record<string, string> = {
  PENDING: "Falta confirmar",
  CONFIRMED: "Sumada",
  REJECTED: "Salió mal",
  NOT_APPLICABLE: "No aplica",
};

export default async function ProduccionPage() {
  await requireUser();

  const [pendientes, recientes, toys] = await Promise.all([
    prisma.printJob.findMany({
      where: { stockStatus: "PENDING" },
      orderBy: { endedAt: "desc" },
      take: 50,
      select: {
        id: true,
        filename: true,
        endedAt: true,
        filamentGrams: true,
        printDurationSec: true,
        printer: { select: { name: true } },
      },
    }),
    prisma.printJob.findMany({
      orderBy: { startedAt: "desc" },
      take: 50,
      select: {
        id: true,
        filename: true,
        startedAt: true,
        endedAt: true,
        status: true,
        stockStatus: true,
        stockAddedQty: true,
        filamentGrams: true,
        printDurationSec: true,
        printer: { select: { name: true } },
        toy: { select: { name: true } },
        confirmedBy: { select: { name: true } },
      },
    }),
    prisma.toy.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  // Sugerencia por archivo: si ya se confirmo una impresion de este mismo gcode,
  // se propone el mismo juguete y la misma cantidad.
  const archivos = [...new Set(pendientes.map((p) => p.filename).filter((f): f is string => !!f))];
  const mapeos = archivos.length
    ? await prisma.gcodeMapping.findMany({
        where: { filename: { in: archivos } },
        select: { filename: true, toyId: true, unitsPerPlate: true },
      })
    : [];
  const porArchivo = new Map(mapeos.map((m) => [m.filename, m]));

  const pendingJobs: PendingJob[] = pendientes.map((p) => {
    const sug = p.filename ? porArchivo.get(p.filename) : undefined;
    return {
      id: p.id,
      impresora: p.printer.name,
      archivo: p.filename,
      terminoEn: p.endedAt ? fecha.format(p.endedAt) : null,
      gramos: p.filamentGrams,
      duracion: duracion(p.printDurationSec),
      sugerencia: sug ? { toyId: sug.toyId, unidades: sug.unitsPerPlate } : null,
    };
  });

  const toyOptions: ToyOption[] = toys.map((t) => ({ id: t.id, name: t.name }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Producción"
        description="Lo que imprimieron las máquinas, y el stock que todavía falta confirmar."
      />

      <PendingSection jobs={pendingJobs} toys={toyOptions} />

      <SectionCard title="Impresiones recientes" description="Las últimas 50, tal como las reportó la planta.">
        {recientes.length === 0 ? (
          <EmptyState
            icon={Factory}
            title="Todavía no llegó ninguna impresión"
            description="Cuando la Raspberry reporte, cada trabajo aparece acá. Si ya está reportando, revisá que cada impresora tenga su nombre de planta en Impresoras."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Archivo</TableHead>
                <TableHead>Impresora</TableHead>
                <TableHead>Arrancó</TableHead>
                <TableHead>Duración</TableHead>
                <TableHead className="text-right">Gramos</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Stock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recientes.map((j) => {
                const estado = ESTADOS[j.status] ?? { texto: j.status, variant: "outline" as const };
                return (
                  <TableRow key={j.id}>
                    <TableCell className="max-w-[22rem] truncate" title={j.filename ?? undefined}>
                      {j.filename ?? "—"}
                    </TableCell>
                    <TableCell>{j.printer.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{fecha.format(j.startedAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">{duracion(j.printDurationSec) ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      {j.filamentGrams !== null ? j.filamentGrams.toFixed(0) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={estado.variant}>{estado.texto}</Badge>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {j.stockStatus ? STOCK[j.stockStatus] ?? j.stockStatus : "—"}
                      {j.stockStatus === "CONFIRMED" && j.toy
                        ? ` · ${j.stockAddedQty}× ${j.toy.name}`
                        : null}
                      {j.confirmedBy ? ` (${j.confirmedBy.name})` : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </SectionCard>
    </div>
  );
}
