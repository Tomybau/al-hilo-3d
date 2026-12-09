"use client";

import { useActionState, useState } from "react";
import { Check, PackagePlus, X } from "lucide-react";
import { confirmJob, rejectJob } from "@/server/actions/production";
import type { FormState } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/section-card";
import { EmptyState } from "@/components/empty-state";

export type ToyOption = { id: number; name: string };

export type PendingJob = {
  id: number;
  impresora: string;
  archivo: string | null;
  terminoEn: string | null;
  gramos: number | null;
  duracion: string | null;
  /** Lo que se recordo para este archivo, si ya se confirmo uno igual antes. */
  sugerencia: { toyId: number; unidades: number } | null;
};

function Feedback({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p role="alert" className="text-sm text-destructive">{state.error}</p>;
  if (state.ok) return <p className="text-sm text-emerald-700">{state.ok}</p>;
  return null;
}

function PendingCard({ job, toys }: { job: PendingJob; toys: ToyOption[] }) {
  const [confirmState, confirmAction, confirming] = useActionState<FormState, FormData>(
    async (prev, fd) => confirmJob(prev, fd),
    null,
  );
  const [rejectState, rejectAction, rejecting] = useActionState<FormState, FormData>(
    async (prev, fd) => rejectJob(prev, fd),
    null,
  );
  const [toyId, setToyId] = useState(job.sugerencia ? String(job.sugerencia.toyId) : "");

  return (
    <div className="rounded-lg border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium" title={job.archivo ?? undefined}>
            {job.archivo ?? "Archivo desconocido"}
          </p>
          <p className="text-xs text-muted-foreground">
            {job.impresora}
            {job.terminoEn ? ` · terminó ${job.terminoEn}` : null}
            {job.duracion ? ` · ${job.duracion}` : null}
            {job.gramos !== null ? ` · ${job.gramos.toFixed(0)} g` : null}
          </p>
        </div>
        {job.sugerencia ? <Badge variant="secondary">Recordado</Badge> : null}
      </div>

      <form action={confirmAction} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="printJobId" value={job.id} />
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Juguete</span>
          <select
            name="toyId"
            required
            value={toyId}
            onChange={(e) => setToyId(e.target.value)}
            className="h-9 w-56 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">Elegir…</option>
            {toys.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">Unidades</span>
          <Input
            name="units"
            type="number"
            min={1}
            max={10000}
            required
            defaultValue={job.sugerencia?.unidades ?? 1}
            className="h-9 w-24"
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-xs text-muted-foreground">
          <input type="checkbox" name="recordarArchivo" defaultChecked={!job.sugerencia} />
          Recordar para este archivo
        </label>
        <Button type="submit" size="sm" disabled={confirming} className="mb-0.5">
          <Check className="mr-1 h-4 w-4" />
          {confirming ? "Sumando…" : "Sumar al stock"}
        </Button>
      </form>

      <form action={rejectAction} className="mt-2">
        <input type="hidden" name="printJobId" value={job.id} />
        <Button type="submit" size="sm" variant="ghost" disabled={rejecting}>
          <X className="mr-1 h-4 w-4" />
          {rejecting ? "Marcando…" : "Salió mal, no sumar"}
        </Button>
      </form>

      <Feedback state={confirmState} />
      <Feedback state={rejectState} />
    </div>
  );
}

export function PendingSection({ jobs, toys }: { jobs: PendingJob[]; toys: ToyOption[] }) {
  return (
    <SectionCard
      title="Esperando confirmación"
      description="Impresiones que terminaron bien. Al confirmar, el stock del juguete sube."
    >
      {jobs.length === 0 ? (
        <EmptyState
          icon={PackagePlus}
          title="No hay nada pendiente"
          description="Cuando una impresión termine, aparece acá para confirmar cuántas piezas salieron."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {jobs.map((job) => (
            <PendingCard key={job.id} job={job} toys={toys} />
          ))}
        </div>
      )}
    </SectionCard>
  );
}
