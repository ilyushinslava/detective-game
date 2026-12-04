// @vitest-environment node
import { generateKeyPairSync, sign, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createSupabaseIdentityVerifier } from "../../../server-supabase-identity.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = { ...publicKey.export({ format: "jwk" }), alg: "ES256", use: "sig", kid: "local-key" };
const encode = (data) => Buffer.from(JSON.stringify(data)).toString("base64url");
const profileId = "a18d6f2e-6da2-42f3-9154-e3fcf403b642";

function fixture() {
  const url = `https://${randomUUID()}.invalid`;
  const fetch = vi.fn(async (input) => {
    expect(String(input)).toBe(`${url}/auth/v1/.well-known/jwks.json`);
    return Response.json({ keys: [jwk] });
  });
  const token = (overrides = {}, signingKey = privateKey) => {
    const header = encode({ alg: "ES256", kid: jwk.kid, typ: "JWT" });
    const claims = encode({
      iss: `${url}/auth/v1`, aud: "authenticated", role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 60, sub: profileId, is_anonymous: false, ...overrides,
    });
    const data = `${header}.${claims}`;
    return `${data}.${sign("sha256", Buffer.from(data), { key: signingKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  return { token, fetch, verify: createSupabaseIdentityVerifier({ url, publicKey: "sb_publishable_test", fetch, timeoutMs: 100 }) };
}

describe("Standalone Supabase identity", () => {
  it("verifies the signature with a public JWK and derives the UUID from sub", async () => {
    const { token, verify } = fixture();
    expect(await verify(token({ aud: ["authenticated"], profileId: "ignored" })))
      .toMatchObject({ status: "verified", profileId });
  });

  it("rejects a signature from a different private key", async () => {
    const { token, verify } = fixture();
    const wrong = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    expect(await verify(token({}, wrong))).toEqual({ status: "invalid" });
  });

  it.each([
    ["issuer", { iss: "https://another.invalid/auth/v1" }],
    ["audience", { aud: "anon" }],
    ["expiry", { exp: 1 }],
    ["role", { role: "service_role" }],
    ["subject", { sub: "not-a-uuid" }],
  ])("rejects invalid %s", async (_name, claims) => {
    const { token, verify } = fixture();
    expect(await verify(token(claims))).toEqual({ status: "invalid" });
  });

  it("keeps an anonymous user a guest", async () => {
    const { token, verify } = fixture();
    expect(await verify(token({ is_anonymous: true }))).toEqual({ status: "guest" });
  });

  it("returns unavailable when the Auth endpoint fails or times out", async () => {
    const failed = fixture();
    failed.fetch.mockResolvedValue(Response.json({ message: "unavailable" }, { status: 503 }));
    expect(await failed.verify(failed.token())).toEqual({ status: "unavailable" });
    const slow = fixture();
    slow.fetch.mockImplementation(() => new Promise(() => {}));
    expect(await slow.verify(slow.token())).toEqual({ status: "unavailable" });
  });
});
