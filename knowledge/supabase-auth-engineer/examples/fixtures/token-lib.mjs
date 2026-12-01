// Planned (D-009, not built). Reference code for "verify a Supabase access token with only the project URL".
// Offline: the JWKS comes from an injected fetch, keys are made with WebCrypto. Node >= 18, no dependencies.
// Placeholders only: https://project-ref.supabase.co is not a real project.
import { webcrypto, createHmac } from "node:crypto";

const { subtle } = webcrypto;
const enc = new TextEncoder();

export const PROJECT_URL = "https://project-ref.supabase.co";
export const ISSUER = `${PROJECT_URL}/auth/v1`;
export const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const b64u = (bytes) => Buffer.from(bytes).toString("base64url");
const fromB64u = (s) => Buffer.from(s, "base64url");
const jsonB64u = (obj) => b64u(enc.encode(JSON.stringify(obj)));
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** A P-256 key pair. `publicJwk` is what a JWKS endpoint would publish. */
export async function makeSigningKey(kid) {
  const { publicKey, privateKey } = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await subtle.exportKey("jwk", publicKey);
  return { kid, privateKey, publicJwk: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, kid, alg: "ES256", use: "sig" } };
}

/** Claims shaped like a Supabase user access token. Pass `extra` to override or add claims. */
export function claimsFor({ sub, now, ttl = 900, aal = "aal1", extra = {} }) {
  return {
    iss: ISSUER,
    aud: "authenticated",
    sub,
    role: "authenticated", // the Postgres role. It is NOT the app role.
    aal,
    amr: [{ method: "password", timestamp: now }],
    session_id: "00000000-0000-4000-8000-000000000001",
    iat: now,
    exp: now + ttl,
    email: "owner@example.com",
    is_anonymous: false,
    app_metadata: { provider: "email" },
    user_metadata: {},
    ...extra,
  };
}

/** Sign with ES256 (WebCrypto returns the raw r||s form that JWS wants). `header` overrides header fields. */
export async function signToken({ key, payload, header = {} }) {
  const h = jsonB64u({ alg: "ES256", typ: "JWT", kid: key.kid, ...header });
  const p = jsonB64u(payload);
  const sig = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key.privateKey, enc.encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}

/** The classic algorithm-confusion token: HS256 signed with the public key text as the HMAC secret. */
export function signHs256(secret, payload, kid) {
  const h = jsonB64u({ alg: "HS256", typ: "JWT", kid });
  const p = jsonB64u(payload);
  const sig = createHmac("sha256", secret).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${sig}`;
}

/** A token with `alg: none` and no signature. */
export function unsignedToken(payload, kid) {
  return `${jsonB64u({ alg: "none", typ: "JWT", kid })}.${jsonB64u(payload)}.`;
}

/** Replace the payload of a signed token and keep the old signature (a tampered token). */
export function tamper(token, changes) {
  const [h, p, s] = token.split(".");
  const payload = { ...JSON.parse(fromB64u(p).toString("utf8")), ...changes };
  return `${h}.${jsonB64u(payload)}.${s}`;
}

export const bearer = (token) => `Bearer ${token}`;

/** A mocked fetch that serves the JWKS for whatever keys `getKeys()` returns. `calls` records every URL. */
export function mockJwksFetch(getKeys, { status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(String(url));
    if (status !== 200) return new Response("unavailable", { status });
    if (String(url) !== JWKS_URL) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify({ keys: getKeys().map((k) => k.publicJwk) }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { fetchImpl, calls };
}

/**
 * The verifier. Order: shape of the header, alg allow-list (ES256 only), known kid, signature, then claims.
 * Returns { ok: true, claims } or { ok: false, reason }. It never throws on a bad token and it fails closed.
 * It returns only the claims we use. The JWT `role` is returned for display and must never be used for access.
 */
export function createVerifier({ issuer = ISSUER, jwksUrl = JWKS_URL, fetchImpl, now = () => Math.floor(Date.now() / 1000), refetchAfterSeconds = 30, skewSeconds = 60 }) {
  let keys = new Map();
  let fetchedAt = -Infinity;

  async function refresh() {
    const res = await fetchImpl(jwksUrl, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`jwks_http_${res.status}`);
    const body = await res.json();
    const next = new Map();
    for (const jwk of Array.isArray(body.keys) ? body.keys : []) {
      if (jwk.kty === "EC" && jwk.crv === "P-256" && typeof jwk.kid === "string") {
        const cryptoKey = await subtle.importKey("jwk", { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        next.set(jwk.kid, cryptoKey);
      }
    }
    keys = next;
    fetchedAt = now();
  }

  // An unknown kid triggers at most one refetch per `refetchAfterSeconds` (key rotation without a fetch storm).
  async function keyFor(kid) {
    if (!keys.has(kid) && now() - fetchedAt >= refetchAfterSeconds) await refresh();
    return keys.get(kid);
  }

  return async function verify(authorization) {
    const m = /^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]*)$/.exec(typeof authorization === "string" ? authorization : "");
    if (!m) return { ok: false, reason: "no_bearer" };
    const [, h, p, s] = m;

    let header;
    let payload;
    try {
      header = JSON.parse(fromB64u(h).toString("utf8"));
      payload = JSON.parse(fromB64u(p).toString("utf8"));
    } catch {
      return { ok: false, reason: "malformed" };
    }
    if (!isObject(header) || !isObject(payload)) return { ok: false, reason: "malformed" };

    if (header.alg !== "ES256") return { ok: false, reason: "alg_not_allowed" };
    if (typeof header.kid !== "string") return { ok: false, reason: "no_kid" };

    let key;
    try {
      key = await keyFor(header.kid);
    } catch {
      return { ok: false, reason: "jwks_unavailable" };
    }
    if (!key) return { ok: false, reason: "unknown_kid" };

    let valid = false;
    try {
      valid = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromB64u(s), enc.encode(`${h}.${p}`));
    } catch {
      valid = false;
    }
    if (!valid) return { ok: false, reason: "bad_signature" };

    const t = now();
    if (payload.iss !== issuer) return { ok: false, reason: "bad_iss" };
    if (payload.aud !== "authenticated") return { ok: false, reason: "bad_aud" };
    if (typeof payload.exp !== "number" || payload.exp <= t) return { ok: false, reason: "expired" };
    if (typeof payload.iat !== "number" || payload.iat > t + skewSeconds) return { ok: false, reason: "bad_iat" };
    if (typeof payload.sub !== "string" || !UUID_RE.test(payload.sub)) return { ok: false, reason: "bad_sub" };

    return {
      ok: true,
      claims: {
        sub: payload.sub,
        role: payload.role,
        aal: payload.aal,
        amr: Array.isArray(payload.amr) ? payload.amr : [],
        session_id: payload.session_id,
        iat: payload.iat,
        exp: payload.exp,
      },
    };
  };
}
