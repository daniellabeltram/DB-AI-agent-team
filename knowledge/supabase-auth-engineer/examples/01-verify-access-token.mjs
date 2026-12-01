// Worked example 1 (Planned, D-009, not built): verify a Supabase access token in a function with only the project URL.
// Offline: a mocked fetch serves the JWKS, WebCrypto makes the ES256 keys, no Supabase, no dependencies.
// Shows what getClaims() alone would leave to us (iss, aud, alg, kid) and that the JWT "role" is not the app role.
// Run: node knowledge/supabase-auth-engineer/examples/01-verify-access-token.mjs
import assert from "node:assert/strict";
import {
  ISSUER, makeSigningKey, claimsFor, signToken, signHs256, unsignedToken, tamper, bearer, mockJwksFetch, createVerifier,
} from "./fixtures/token-lib.mjs";

const T0 = 1_800_000_000; // a fixed clock, in seconds
let clock = T0;
const SUB = "11111111-1111-4111-8111-111111111111";

const keyA = await makeSigningKey("key-a"); // published in the JWKS
const keyB = await makeSigningKey("key-b"); // not published yet (an attacker's key, then a rotated-in key)
let published = [keyA];
const { fetchImpl, calls } = mockJwksFetch(() => published);
const verify = createVerifier({ fetchImpl, now: () => clock });

let count = 0;
const pass = (label) => console.log(`  ok   ${label}`) || count++;
async function rejects(label, authorization, reason) {
  const r = await verify(authorization);
  assert.equal(r.ok, false, `${label}: must be rejected`);
  assert.equal(r.reason, reason, `${label}: wrong reason`);
  pass(`rejects ${label} (${reason})`);
}

const good = await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0 }) });

// 1. A good token is accepted, and the JWKS is fetched once and then cached.
{
  const r = await verify(bearer(good));
  assert.equal(r.ok, true);
  assert.equal(r.claims.sub, SUB);
  assert.equal(calls.length, 1);
  await verify(bearer(good));
  assert.equal(calls.length, 1, "second check must use the cached JWKS");
  pass("accepts a valid ES256 token and caches the JWKS (1 fetch)");
}

// 2. Rejections. Each token is signed correctly unless the label says otherwise, so only one thing is wrong.
await rejects("an expired token", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0 - 7200, ttl: 3600 }) })), "expired");
await rejects("a token that expires right now (exp == now)", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0 - 900, ttl: 900 }) })), "expired");
await rejects("the wrong issuer", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0, extra: { iss: "https://other-ref.supabase.co/auth/v1" } }) })), "bad_iss");
await rejects("the wrong audience (anon)", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0, extra: { aud: "anon" } }) })), "bad_aud");
await rejects("an issued-in-the-future token", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0 + 3600 }) })), "bad_iat");
await rejects("a sub that is not a UUID", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: "not-a-uuid", now: T0 }) })), "bad_sub");
await rejects("alg none", bearer(unsignedToken(claimsFor({ sub: SUB, now: T0 }), "key-a")), "alg_not_allowed");
await rejects("HS256 signed with the public key as the secret", bearer(signHs256(JSON.stringify(keyA.publicJwk), claimsFor({ sub: SUB, now: T0 }), "key-a")), "alg_not_allowed");
await rejects("a missing kid", bearer(await signToken({ key: keyA, payload: claimsFor({ sub: SUB, now: T0 }), header: { kid: undefined } })), "no_kid");
await rejects("a tampered payload (sub changed, old signature)", bearer(tamper(good, { sub: "22222222-2222-4222-8222-222222222222" })), "bad_signature");
await rejects("a known kid signed with another key", bearer(await signToken({ key: { kid: "key-a", privateKey: keyB.privateKey }, payload: claimsFor({ sub: SUB, now: T0 }) })), "bad_signature");
await rejects("a header with no Bearer prefix", good, "no_bearer");
await rejects("a Basic header", `Basic ${good}`, "no_bearer");
await rejects("a missing header", undefined, "no_bearer");
await rejects("garbage after Bearer", "Bearer not.a.jwt!", "no_bearer");

// 3. An unknown kid is rejected and does NOT cause a fetch storm (the JWKS was fetched less than 60 s ago; R-2).
{
  const before = calls.length;
  await rejects("an unknown kid", bearer(await signToken({ key: keyB, payload: claimsFor({ sub: SUB, now: T0 }) })), "unknown_kid");
  assert.equal(calls.length, before, "no refetch inside the 60 s window");
  pass("an unknown kid does not refetch inside the 60 s window");
}

// 4. The JWT "role" claim is the Postgres role, not our app role.
{
  const profiles = new Map([
    ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "user"],
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "super_admin"],
  ]);
  for (const [sub, appRole] of profiles) {
    const r = await verify(bearer(await signToken({ key: keyA, payload: claimsFor({ sub, now: T0 }) })));
    assert.equal(r.ok, true);
    assert.equal(r.claims.role, "authenticated", "every signed-in user has role=authenticated in the JWT");
    assert.notEqual(r.claims.role, appRole, "the JWT role can never tell user from super_admin");
  }
  pass('the JWT role is "authenticated" for a user and for a super_admin: the app role must come from public.profiles');

  // A user can write anything in user_metadata. The token still verifies, and the verifier does not return it.
  const sneaky = await verify(bearer(await signToken({ key: keyA, payload: claimsFor({ sub: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: T0, extra: { user_metadata: { role: "super_admin" } } }) })));
  assert.equal(sneaky.ok, true);
  assert.equal("user_metadata" in sneaky.claims, false);
  assert.equal(JSON.stringify(sneaky.claims).includes("super_admin"), false);
  pass("user_metadata.role=super_admin verifies but is dropped: it is never an input to authorization");
}

// 5. Key rotation: a new kid appears in the JWKS. After the 60 s throttle one refetch picks it up.
{
  published = [keyA, keyB];
  const tokenB = bearer(await signToken({ key: keyB, payload: claimsFor({ sub: SUB, now: T0 }) }));
  assert.equal((await verify(tokenB)).reason, "unknown_kid", "still throttled at +0 s");
  clock = T0 + 61;
  const before = calls.length;
  const r = await verify(tokenB);
  assert.equal(r.ok, true);
  assert.equal(calls.length, before + 1, "exactly one refetch");
  pass("a rotated-in key is accepted after one throttled refetch");
}

// 6. Fail closed: if the JWKS can't be fetched, nobody is let in and the reason says why (the gate answers 503).
{
  const down = mockJwksFetch(() => [], { status: 503 });
  const v = createVerifier({ fetchImpl: down.fetchImpl, now: () => clock });
  const r = await v(bearer(good));
  assert.equal(r.ok, false);
  assert.equal(r.reason, "jwks_unavailable");
  pass("JWKS unreachable: fails closed (jwks_unavailable)");
}

assert.equal(ISSUER, "https://project-ref.supabase.co/auth/v1");
console.log(`\n${count} checks passed`);
