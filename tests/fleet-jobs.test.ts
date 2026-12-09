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
