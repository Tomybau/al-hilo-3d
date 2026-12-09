/**
 * Autenticacion de la planta (la Raspberry) contra la app.
 *
 * No usa cookies: la Pi no es una persona con sesion, es un proceso que reporta.
 * Manda `Authorization: Bearer <token>` y aca se compara contra FLEET_API_TOKEN.
 *
 * La comparacion es sobre el SHA-256 de cada token y con `timingSafeEqual`: asi
 * el tiempo que tarda en fallar no depende de cuantos caracteres acerto quien
 * prueba, que es como se adivina un token a ciegas.
 */
import { createHash, timingSafeEqual } from "node:crypto";

/** Un token mas corto no tiene suficiente azar para resistir fuerza bruta. */
export const MIN_TOKEN_LENGTH = 32;

export function getFleetToken(): string {
  const token = process.env.FLEET_API_TOKEN?.trim();
  if (!token) throw new Error("Falta FLEET_API_TOKEN.");
  if (token.length < MIN_TOKEN_LENGTH) {
    throw new Error(`FLEET_API_TOKEN debe tener al menos ${MIN_TOKEN_LENGTH} caracteres.`);
  }
  return token;
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Extrae el token del header, sin asumir que viene bien formado. */
function bearerFrom(req: Request): string | null {
  const raw = req.headers.get("authorization");
  if (!raw) return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match ? match[1].trim() : null;
}

/**
 * Devuelve null si el pedido esta autorizado, o la respuesta de error que hay
 * que devolver tal cual. Nunca explica POR QUE fallo: quien prueba tokens no
 * tiene que enterarse de si el servidor esta bien configurado o no.
 */
export function denyUnauthorizedFleet(req: Request): Response | null {
  let expected: string;
  try {
    expected = getFleetToken();
  } catch (err) {
    console.error("[fleet]", err instanceof Error ? err.message : err);
    return Response.json({ error: "Servidor mal configurado." }, { status: 500 });
  }

  const provided = bearerFrom(req);
  if (!provided) return Response.json({ error: "No autorizado." }, { status: 401 });

  // Los hash siempre miden 32 bytes, asi que timingSafeEqual nunca se queja por
  // longitudes distintas (y de paso no filtra el largo del token esperado).
  if (!timingSafeEqual(sha256(provided), sha256(expected))) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }
  return null;
}
