"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Radio } from "lucide-react";
import { linkPrinterToFleet } from "@/server/actions/production";
import type { FormState } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/section-card";

export type LiveRow = {
  printerId: number;
  nombre: string;
  fleetId: string | null;
  estado: string;
  archivo: string | null;
  progreso: number | null;
  falta: string | null;
  extrusor: number | null;
  cama: number | null;
  error: string | null;
  sinDatos: boolean;
  /** Null = esta impresora nunca reporto. */
  haceSegundos: number | null;
};

function LinkForm({ row }: { row: LiveRow }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    async (prev, fd) => linkPrinterToFleet(prev, fd),
    null,
  );
  const [abierto, setAbierto] = useState(false);

  if (!abierto) {
    return (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        <Link2 className="mr-1 inline h-3 w-3" />
        {row.fleetId ? `Planta: ${row.fleetId}` : "Vincular con la planta"}
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="printerId" value={row.printerId} />
      <Input
        name="fleetId"
        defaultValue={row.fleetId ?? ""}
        placeholder="v400-1"
        className="h-8 w-32"
        aria-label={`Nombre de planta de ${row.nombre}`}
      />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? "Guardando…" : "Guardar"}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setAbierto(false)}>
        Cancelar
      </Button>
      {state?.error ? <span className="text-xs text-destructive">{state.error}</span> : null}
      {state?.ok ? <span className="text-xs text-emerald-700">{state.ok}</span> : null}
    </form>
  );
}

export function LiveSection({ rows }: { rows: LiveRow[] }) {
  const router = useRouter();

  // La planta reporta cada 30 segundos; se vuelve a pedir la pagina al mismo
  // ritmo para que esto sea "ahora mismo" y no "cuando abriste la pagina".
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(id);
  }, [router]);

  return (
    <SectionCard
      title="Ahora mismo"
      description="Lo que reporta la Raspberry cada 30 segundos."
      actions={<Radio className="h-4 w-4 text-muted-foreground" />}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <div key={row.printerId} className="flex flex-col gap-2 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-2">
              <span className="truncate font-medium">{row.nombre}</span>
              {row.haceSegundos === null ? (
                <Badge variant="outline">Sin vincular</Badge>
              ) : row.sinDatos ? (
                <Badge variant="destructive">Sin datos de la planta</Badge>
              ) : (
                <Badge variant="secondary">{row.estado}</Badge>
              )}
            </div>

            {row.haceSegundos === null ? (
              <p className="text-xs text-muted-foreground">
                Esta impresora todavía no está asociada a ninguna máquina de la planta.
              </p>
            ) : (
              <>
                {row.archivo ? (
                  <p className="truncate text-xs text-muted-foreground" title={row.archivo}>
                    {row.archivo}
                  </p>
                ) : null}

                {row.progreso !== null ? (
                  <div className="flex flex-col gap-1">
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, row.progreso))}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {Math.round(row.progreso)}%{row.falta ? ` · faltan ${row.falta}` : null}
                    </span>
                  </div>
                ) : null}

                <div className="flex gap-3 text-xs text-muted-foreground">
                  {row.extrusor !== null ? <span>Pico {Math.round(row.extrusor)}°</span> : null}
                  {row.cama !== null ? <span>Cama {Math.round(row.cama)}°</span> : null}
                  {row.sinDatos ? <span>hace {Math.round(row.haceSegundos / 60)} min</span> : null}
                </div>

                {row.error ? <p className="text-xs text-destructive">{row.error}</p> : null}
              </>
            )}

            <LinkForm row={row} />
          </div>
        ))}
      </div>
    </SectionCard>
  );
}
