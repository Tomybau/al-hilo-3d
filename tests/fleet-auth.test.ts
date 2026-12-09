/**
 * La puerta por la que entra la planta. Si esto afloja, cualquiera puede
 * inventar impresiones y sumarse stock.
 */
import { afterEach, describe, expect, it } from "vitest";
import { denyUnauthorizedFleet, getFleetToken } from "@/lib/fleet-auth";

const TOKEN = "k".repeat(40);
const original = process.env.FLEET_API_TOKEN;

afterEach(() => {
  if (original === undefined) delete process.env.FLEET_API_TOKEN;
  else process.env.FLEET_API_TOKEN = original;
});

function pedido(authorization?: string): Request {
  return new Request("https://ejemplo/api/fleet/jobs", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  });
}

describe("configuracion del token", () => {
  it("exige que exista", () => {
    delete process.env.FLEET_API_TOKEN;
    expect(() => getFleetToken()).toThrow();
  });

  it("rechaza un token corto, que se puede adivinar", () => {
    process.env.FLEET_API_TOKEN = "corto";
    expect(() => getFleetToken()).toThrow(/32/);
  });

  it("falla cerrado: sin token configurado no deja pasar a nadie", async () => {
    delete process.env.FLEET_API_TOKEN;
    const res = denyUnauthorizedFleet(pedido(`Bearer ${TOKEN}`));
    expect(res?.status).toBe(500);
  });
});

describe("autorizacion de la planta", () => {
  it("deja pasar el token correcto", () => {
    process.env.FLEET_API_TOKEN = TOKEN;
    expect(denyUnauthorizedFleet(pedido(`Bearer ${TOKEN}`))).toBeNull();
  });

  it("acepta la palabra Bearer como venga escrita y con espacios de mas", () => {
    process.env.FLEET_API_TOKEN = TOKEN;
    expect(denyUnauthorizedFleet(pedido(`  bearer   ${TOKEN}  `))).toBeNull();
  });

  it("rechaza sin header, con otro token, o con un prefijo correcto", () => {
    process.env.FLEET_API_TOKEN = TOKEN;
    for (const header of [undefined, "Bearer otra-cosa", `Bearer ${"k".repeat(39)}`, TOKEN, "Basic abc"]) {
      expect(denyUnauthorizedFleet(pedido(header))?.status).toBe(401);
    }
  });

  it("no cuenta de que se queja: siempre el mismo mensaje", async () => {
    process.env.FLEET_API_TOKEN = TOKEN;
    const sinHeader = await denyUnauthorizedFleet(pedido())!.json();
    const tokenMalo = await denyUnauthorizedFleet(pedido("Bearer nope"))!.json();
    expect(sinHeader).toEqual(tokenMalo);
  });
});
