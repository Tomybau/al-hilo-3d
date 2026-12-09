"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/current-user";
import { confirmarStock, rechazarStock } from "@/server/fleet/confirm";
import type { FormState } from "@/server/actions/auth";

/** Confirma una impresion y suma el stock del juguete elegido. */
export async function confirmJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const datos = z
    .object({
      printJobId: z.coerce.number().int().positive(),
      toyId: z.coerce.number().int().positive(),
      units: z.coerce.number().int().positive().max(10_000),
      recordarArchivo: z.coerce.boolean().optional(),
    })
    .safeParse({
      printJobId: formData.get("printJobId"),
      toyId: formData.get("toyId"),
      units: formData.get("units"),
      recordarArchivo: formData.get("recordarArchivo") === "on",
    });
  if (!datos.success) return { error: "Elegí un juguete y una cantidad válida." };

  const res = await confirmarStock({ ...datos.data, userId: me.id });
  if (!res.ok) {
    const mensajes = {
      ya_resuelto: "Esta impresión ya la resolvió alguien.",
      no_existe: "Esa impresión ya no está.",
      juguete_invalido: "Ese juguete no existe.",
      cantidad_invalida: "La cantidad no es válida.",
    } as const;
    return { error: mensajes[res.motivo] };
  }

  revalidatePath("/produccion");
  revalidatePath("/juguetes");
  return { ok: `Sumé ${res.sumado} a ${res.juguete}.` };
}

/** "Salió mal": la impresion queda registrada pero no suma stock. */
export async function rejectJob(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const printJobId = Number(formData.get("printJobId"));
  if (!Number.isInteger(printJobId)) return { error: "Impresión inválida." };

  const res = await rechazarStock({ printJobId, userId: me.id });
  if (!res.ok) {
    return { error: res.motivo === "ya_resuelto" ? "Ya la resolvió alguien." : "Esa impresión ya no está." };
  }
  revalidatePath("/produccion");
  return { ok: "Marcada como fallida." };
}

/**
 * Vincula una impresora del sistema con su nombre en la planta (ej. "v400-1").
 * Sin esto, lo que reporta la Raspberry no se puede atribuir a ninguna maquina.
 */
export async function linkPrinterToFleet(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireUser();
  const printerId = Number(formData.get("printerId"));
  if (!Number.isInteger(printerId)) return { error: "Impresora inválida." };

  const crudo = String(formData.get("fleetId") ?? "").trim();
  const fleetId = crudo === "" ? null : crudo;
  if (fleetId !== null && !/^[a-zA-Z0-9_-]{1,64}$/.test(fleetId)) {
    return { error: "El nombre de planta solo admite letras, números, guiones y guiones bajos." };
  }

  try {
    await prisma.printer.update({ where: { id: printerId }, data: { fleetId } });
  } catch (err) {
    // P2002: ese nombre de planta ya esta tomado por otra impresora. Si se
    // permitiera, dos maquinas recibirian los trabajos de la misma camara.
    if ((err as { code?: string }).code === "P2002") {
      return { error: `"${fleetId}" ya está asignado a otra impresora.` };
    }
    throw err;
  }

  revalidatePath("/impresoras");
  revalidatePath("/produccion");
  return { ok: fleetId ? `Vinculada a ${fleetId}.` : "Desvinculada." };
}
