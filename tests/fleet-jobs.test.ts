/**
 * Las reglas que deciden que pasa con cada impresion. Si estas se rompen, el
 * stock del negocio queda mal: de mas (sumar dos veces) o de menos.
 */
import { describe, expect, it } from "vitest";
import {
  gramsFromMm,
  initialStockStatus,
  isTerminal,
  translateStatus,
} from "@/server/fleet/jobs";

describe("traduccion de estados de Moonraker", () => {
  it("reconoce los estados normales", () => {
    expect(translateStatus("completed")).toBe("COMPLETED");
    expect(translateStatus("in_progress")).toBe("IN_PROGRESS");
    expect(translateStatus("cancelled")).toBe("CANCELLED");
    expect(translateStatus("canceled")).toBe("CANCELLED");
  });

  it("no se confunde por mayusculas ni espacios", () => {
    expect(translateStatus("  Completed ")).toBe("COMPLETED");
  });

  it("trata los cortes como error, no como cancelacion", () => {
    // Nadie cancelo: se corto sola. Si figurara como CANCELLED, parecerian
    // decisiones del operador y se perderia que hubo una falla.
    for (const corte of ["klippy_shutdown", "klippy_disconnect", "interrupted", "server_exit", "error"]) {
      expect(translateStatus(corte)).toBe("ERROR");
    }
  });

  it("ante un estado nuevo de Moonraker no inventa que salio bien", () => {
    expect(translateStatus("algo_que_no_existe_todavia")).toBe("ERROR");
  });
});

describe("estado inicial del stock", () => {
  it("solo una impresion terminada bien espera confirmacion", () => {
    expect(initialStockStatus("COMPLETED")).toBe("PENDING");
  });

  it("lo que no termino bien no suma stock", () => {
    expect(initialStockStatus("CANCELLED")).toBe("NOT_APPLICABLE");
    expect(initialStockStatus("ERROR")).toBe("NOT_APPLICABLE");
  });

  it("mientras imprime todavia no se decide nada", () => {
    expect(initialStockStatus("IN_PROGRESS")).toBeNull();
  });
});

describe("estados terminales", () => {
  it("distingue lo terminado de lo que sigue en curso", () => {
    expect(isTerminal("IN_PROGRESS")).toBe(false);
    for (const s of ["COMPLETED", "CANCELLED", "ERROR"] as const) {
      expect(isTerminal(s)).toBe(true);
    }
  });
});

describe("gramos a partir de los milimetros de filamento", () => {
  it("calcula un carrete de PLA de 1.75 mm", () => {
    // 1000 mm de 1.75 mm a 1.24 g/cm3 son unos 2.98 g.
    expect(gramsFromMm(1000, 1.75, 1.24)).toBeCloseTo(2.98, 2);
  });

  it("escala lineal con la longitud", () => {
    const uno = gramsFromMm(1000, 1.75, 1.24);
    expect(gramsFromMm(2000, 1.75, 1.24)).toBeCloseTo(uno * 2, 6);
  });

  it("un filamento mas grueso pesa mas", () => {
    expect(gramsFromMm(1000, 2.85, 1.24)).toBeGreaterThan(gramsFromMm(1000, 1.75, 1.24));
  });
});

describe("corte de stock por fecha de puesta en marcha", () => {
  const DESDE = new Date("2026-12-09T20:00:00Z");

  it("un trabajo anterior a la puesta en marcha no pide confirmacion", () => {
    // La impresora guarda cientos de trabajos viejos. Si pidieran confirmacion,
    // alguien sumaria de nuevo un stock que ya conto a mano hace semanas.
    const viejo = new Date("2026-11-26T15:18:00Z");
    expect(initialStockStatus("COMPLETED", viejo, DESDE)).toBe("NOT_APPLICABLE");
  });

  it("un trabajo posterior si la pide", () => {
    const nuevo = new Date("2026-12-10T10:00:00Z");
    expect(initialStockStatus("COMPLETED", nuevo, DESDE)).toBe("PENDING");
  });

  it("sin corte definido se comporta como antes", () => {
    const viejo = new Date("2026-11-26T15:18:00Z");
    expect(initialStockStatus("COMPLETED", viejo, null)).toBe("PENDING");
    expect(initialStockStatus("COMPLETED")).toBe("PENDING");
  });

  it("el corte no convierte un fracaso en algo confirmable", () => {
    const nuevo = new Date("2026-12-10T10:00:00Z");
    expect(initialStockStatus("CANCELLED", nuevo, DESDE)).toBe("NOT_APPLICABLE");
    expect(initialStockStatus("ERROR", nuevo, DESDE)).toBe("NOT_APPLICABLE");
  });

  it("un trabajo en curso sigue sin decidirse", () => {
    expect(initialStockStatus("IN_PROGRESS", null, DESDE)).toBeNull();
  });
});
