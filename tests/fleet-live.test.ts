/**
 * Lectura del estado en vivo. Lo que mas importa aca es que un dato viejo se
 * marque como viejo: mostrar "imprimiendo al 40%" de hace dos horas como si
 * fuera ahora es peor que no mostrar nada.
 */
import { describe, expect, it } from "vitest";
import { SIN_DATOS_SEGUNDOS, formatearEta, leerEstado, nombreEstado } from "@/server/fleet/live";

const AHORA = new Date("2026-12-09T18:00:00Z");
const payload = {
  online: true,
  print_state: "printing",
  filename: "dino.gcode",
  progress: 42.6,
  eta_seconds: 3900,
  extruder: { temp: 210.4, target: 210 },
  bed: { temp: 60.1, target: 60 },
  error: null,
};

describe("leerEstado", () => {
  it("lee el estado que manda la planta", () => {
    const e = leerEstado("v400-1", payload, new Date(AHORA.getTime() - 10_000), AHORA);
    expect(e.online).toBe(true);
    expect(e.filename).toBe("dino.gcode");
    expect(e.progreso).toBeCloseTo(42.6);
    expect(e.extrusor.temp).toBeCloseTo(210.4);
    expect(e.cama.objetivo).toBe(60);
    expect(e.sinDatos).toBe(false);
  });

  it("marca sin datos cuando el ultimo latido quedo viejo", () => {
    const viejo = new Date(AHORA.getTime() - (SIN_DATOS_SEGUNDOS + 5) * 1000);
    expect(leerEstado("v400-1", payload, viejo, AHORA).sinDatos).toBe(true);
  });

  it("usa el reloj del servidor, no el de la Raspberry", () => {
    // Aunque la Pi diga que mando esto "recien" (sent_at en el futuro), lo que
    // vale es cuando llego: si la Pi tiene la hora mal, igual hay que avisar.
    const viejo = new Date(AHORA.getTime() - 10 * 60 * 1000);
    const e = leerEstado("v400-1", { ...payload, sent_at: AHORA.toISOString() }, viejo, AHORA);
    expect(e.sinDatos).toBe(true);
    expect(e.haceSegundos).toBe(600);
  });

  it("no se rompe con un cuerpo vacio o con campos faltantes", () => {
    for (const data of [null, undefined, {}, { extruder: null }, { progress: "mucho" }]) {
      const e = leerEstado("v400-1", data, AHORA, AHORA);
      expect(e.progreso).toBeNull();
      expect(e.extrusor.temp).toBeNull();
      expect(e.online).toBe(false);
    }
  });

  it("descarta numeros que no son finitos", () => {
    const e = leerEstado("v400-1", { progress: NaN, eta_seconds: Infinity }, AHORA, AHORA);
    expect(e.progreso).toBeNull();
    expect(e.etaSegundos).toBeNull();
  });
});

describe("formatearEta", () => {
  it("muestra horas y minutos", () => {
    expect(formatearEta(3900)).toBe("1 h 5 min");
    expect(formatearEta(600)).toBe("10 min");
  });

  it("no muestra nada si no hay dato util", () => {
    expect(formatearEta(null)).toBeNull();
    expect(formatearEta(0)).toBeNull();
    expect(formatearEta(-5)).toBeNull();
  });
});

describe("nombreEstado", () => {
  it("traduce los estados al castellano", () => {
    expect(nombreEstado("printing", true)).toBe("Imprimiendo");
    expect(nombreEstado("paused", true)).toBe("En pausa");
  });

  it("una impresora desconectada esta apagada, sin importar lo ultimo que dijo", () => {
    expect(nombreEstado("printing", false)).toBe("Apagada");
  });

  it("muestra tal cual un estado que no conoce", () => {
    expect(nombreEstado("algo_raro", true)).toBe("algo_raro");
  });
});
