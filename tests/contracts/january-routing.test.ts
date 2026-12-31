import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { describe, it, expect } from "vitest";
import fixtures from "../fixtures/january-routing/records.json";
import keys from "../fixtures/january-routing/public-test-keys.json";
import { parseUceRecord } from "../../src/records/parser";
import { verifyRecord } from "../../src/verification/evidence";
import {
  readProtectedHeader,
  verifyEs256ManifestSignature,
} from "../../src/verification/crypto";
import {
  verifyHybridManifestSignatures,
  QUALIFIED_HYBRID_VERSIONS,
} from "../../src/verification/hybrid-signature";
import {
  canonicalStandardJson,
  standardHashInput,
} from "../../src/verification/standard-hash";
import {
  canonicalExtendedJson,
  extendedHashInput,
  verifyHybridManifestHash,
  verifyManifestHash,
} from "../../src/verification/manifest-hash";
import type { TrustedPlatformKey } from "../../src/security/trusted-platform-keys";
import type { TrustedQuantumKey } from "../../src/security/trusted-quantum-keys";
import type { PublicJwk } from "../../src/types/record";

type Raw = Record<string, unknown>;
const obj = (o: unknown) => o as Raw;
const parse = (raw: Raw) =>
  parseUceRecord(raw, {
    source: "synthetic-january-comparison",
    loadedFrom: "pasted_json",
  });
const sample = (version: string) =>
  structuredClone(
    fixtures.find((row) => row.manifest.schemaVersion === version)!.manifest,
  ) as Raw;
const inspect = (raw: Raw) =>
  String(raw.schemaVersion).startsWith("2.")
    ? verifyHybridManifestHash(parse(raw))
    : verifyManifestHash(parse(raw));
const sha = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

// Pin synthetic public keys separately from the eight publisher records.
// No production trust list is changed. Manifest hints cannot add a test key.
const ec: TrustedPlatformKey = {
  kid: "synthetic-january-ec",
  status: "active",
  publicKeyRef: "synthetic-january-registry",
  jwkThumbprint: "GBjz_aoZu0fiuRpcfA8XfG6kkMis2675y1UiVgHQ3Lo",
  jwk: keys.classical as PublicJwk,
  approvalSource: "isolated test fixture",
  publicKeySource: "public-test-keys.json",
  verifiedAt: "2026-12-30",
};
const pq: TrustedQuantumKey = {
  kid: "synthetic-january-pq",
  status: "active",
  publicKeyBase64: keys.quantum.publicKeyBase64,
  sha256: "dd68200eaef7c6ec37a3d39d401cc280b75c6b245ca42d8eb8100aef687d7978",
  publicKeySource: "public-test-keys.json",
  approvalSource: "isolated test fixture",
  reviewedAt: "2026-12-30",
};
describe("January CbyUCE to Lens signing and routing", () => {
  it("uses only the reviewed pair of public test keys", () => {
    const { crv, kty, x, y } = keys.classical;
    expect(Object.keys(keys.classical).sort()).toEqual([
      "alg",
      "crv",
      "kid",
      "kty",
      "use",
      "x",
      "y",
    ]);
    expect(keys.classical.kid).toBe(ec.kid);
    expect(keys.quantum.kid).toBe(pq.kid);
    expect(
      createHash("sha256")
        .update(JSON.stringify({ crv, kty, x, y }))
        .digest("base64url"),
    ).toBe(ec.jwkThumbprint);
    expect(sha(Buffer.from(pq.publicKeyBase64, "base64"))).toBe(pq.sha256);
    expect(fixtures).toHaveLength(8);
    expect(QUALIFIED_HYBRID_VERSIONS).toEqual([]);
  });

  it.each(fixtures)(
    "reproduces $id and checks only its exact signature profile",
    async ({ manifest, canonicalUtf8Hex }) => {
      const record = parse(manifest);
      const raw = record.publicManifest!;
      const extended = record.schemaVersion.endsWith(".1.0");
      const hybrid = record.schemaVersion.startsWith("2.");
      const text = extended
        ? canonicalExtendedJson(extendedHashInput(raw))
        : canonicalStandardJson(standardHashInput(raw));
      const bytes = Buffer.from(text, "utf8");
      expect(bytes.toString("hex")).toBe(canonicalUtf8Hex);
      expect(sha(bytes)).toBe(record.manifestHash);
      const projected = await inspect(raw);
      expect(
        projected.hashProvenance?.computedHash,
        projected.explanation,
      ).toBe(record.manifestHash);
      if (hybrid) {
        expect(projected.status).toBe("verified");
        const signatures = await verifyHybridManifestSignatures(
          record,
          [ec],
          [pq],
        );
        expect(signatures.status, signatures.explanation).toBe("verified");
        expect(signatures.signatureComponents?.map((c) => c.status)).toEqual([
          "verified",
          "verified",
        ]);
      } else {
        expect(
          (
            await verifyEs256ManifestSignature(
              record.platformSignature!,
              record.manifestHash,
              ec.kid,
              [ec.jwk],
              extended ? "extended-v1" : "standard",
            )
          ).status,
        ).toBe("verified");
      }
      const live = await verifyRecord(record);
      const signature = live.checks.find((c) => c.id === "platform_signature")!;
      expect(signature.status).not.toBe("verified");
      if (hybrid) {
        expect(signature.explanation).toContain("Not independently checked");
        expect(signature.status).toBe("unsupported");
        expect(
          live.checks.find((c) => c.id === "canonical_manifest_hash")?.status,
        ).toBe("unsupported");
      } else if (!extended) {
        expect(projected.status).toBe("unsupported");
        expect(projected.explanation).toContain("both AI training flags");
      }
    },
  );

  it.each(["1.0.0", "2.0.0"])(
    "requires matching signed and displayed flags for %s",
    async (v) => {
      for (const field of ["aiOptOut", "doNotTrain"]) {
        for (const value of [false, undefined, 1, "true"]) {
          const raw = sample(v);
          obj(raw.policy)[field] = value;
          if (value === undefined) delete obj(raw.policy)[field];
          if (typeof value === "string" || value === 1) {
            expect(() => parse(raw)).toThrow();
          } else {
            const check = await inspect(raw);
            expect(check.status).toBe("unsupported");
            expect(check.explanation).toContain("displayed AI training");
          }
        }
      }
      for (const mode of [
        "strip",
        "rename",
        "unknown version",
        "mixed",
        "replace both",
        "extra field",
        "missing marker",
        "unknown marker",
      ]) {
        const raw = sample(v);
        const at = obj(raw.attestations);
        const flags = obj(at.aiTrainingRestrictions);
        if (mode === "strip") delete at.aiTrainingRestrictions;
        if (mode === "rename") {
          at.unrelated = flags;
          delete at.aiTrainingRestrictions;
        }
        if (mode === "unknown version") flags.version = 2;
        if (mode === "mixed") flags.doNotTrain = false;
        if (mode === "extra field") flags.other = true;
        if (mode === "replace both")
          for (const key of ["doNotTrain", "aiOptOut"])
            obj(raw.policy)[key] = flags[key] = false;
        if (mode.endsWith("marker")) {
          const sig = obj(raw.signatures);
          const signer = v === "2.0.0" ? obj(sig.classical) : sig;
          const name = v === "2.0.0" ? "jws" : "platformSignature";
          const parts = String(signer[name]).split(".");
          const header = JSON.parse(
            Buffer.from(parts[0]!, "base64url").toString(),
          ) as Raw;
          header.uceTrainingPolicy =
            mode === "missing marker" ? undefined : "unreviewed";
          parts[0] = Buffer.from(JSON.stringify(header)).toString("base64url");
          signer[name] = parts.join(".");
        }
        const check = await inspect(raw);
        expect(check.status, mode).toBe("unsupported");
        expect(check.hashProvenance?.computedHash, mode).not.toBe(
          obj(raw.hashes).manifestHash,
        );
      }
    },
  );

  it.each(["2.0.0", "2.1.0"])(
    "keeps %s verification bound to both components and the same digest",
    async (version) => {
      const raw = sample(version);
      const record = parse(raw);
      const other = fixtures.find(
        (f) =>
          f.manifest.schemaVersion === version && !f.manifest.policy.aiOptOut,
      )!;
      for (const field of ["classical", "postQuantum"]) {
        const copy = structuredClone(raw);
        obj(copy.signatures)[field] = obj(other.manifest.signatures)[field];
        const result = await verifyHybridManifestSignatures(
          parse(copy),
          [ec],
          [pq],
        );
        expect(result.status).toBe("mismatch");
        expect(
          result.signatureComponents?.filter((c) => c.status === "verified"),
        ).toHaveLength(1);
      }
      expect(
        (await verifyHybridManifestSignatures(record, [], [pq])).status,
      ).not.toBe("verified");
      expect(
        (await verifyHybridManifestSignatures(record, [ec], [])).status,
      ).not.toBe("verified");
      expect(
        (await verifyHybridManifestSignatures(record, [ec, ec], [pq])).status,
      ).not.toBe("verified");
      expect((await verifyHybridManifestSignatures(record)).status).not.toBe(
        "verified",
      );
    },
  );
});

// Keep replacement keys in memory. Preserve each profile's protected markers
// and sign the independently recomputed digest.
async function rotate(manifest: Raw) {
  const raw = structuredClone(manifest);
  const record = parse(raw);
  const projection = await verifyHybridManifestHash(record);
  expect(projection.status).toBe("verified");
  const computedHash = projection.hashProvenance!.computedHash;
  expect(computedHash).toBe(record.manifestHash);
  const classical = obj(obj(raw.signatures).classical);
  const quantum = obj(obj(raw.signatures).postQuantum);
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = {
    ...pair.publicKey.export({ format: "jwk" }),
    kid: "rotation-ec",
    alg: "ES256",
    use: "sig",
  };
  const { crv, kty, x, y } = jwk;
  const nextEc: TrustedPlatformKey = {
    ...ec,
    kid: jwk.kid,
    jwk,
    publicKeySource: "disposable test pair",
    jwkThumbprint: createHash("sha256")
      .update(JSON.stringify({ crv, kty, x, y }))
      .digest("base64url"),
  };
  const header = {
    ...readProtectedHeader(String(classical.jws)),
    kid: nextEc.kid,
  };
  const digest = Buffer.from(computedHash, "hex");
  const input = `${Buffer.from(JSON.stringify(header)).toString("base64url")}.${digest.toString("base64url")}`;
  const signature = sign("sha256", Buffer.from(input), {
    key: pair.privateKey,
    dsaEncoding: "ieee-p1363",
  });
  classical.jws = `${input}.${signature.toString("base64url")}`;
  const { publicKey, secretKey } = ml_dsa65.keygen();
  const nextPq: TrustedQuantumKey = {
    ...pq,
    kid: "rotation-pq",
    publicKeySource: "disposable test pair",
    publicKeyBase64: Buffer.from(publicKey).toString("base64"),
    sha256: sha(Buffer.from(publicKey)),
  };
  quantum.signature = Buffer.from(ml_dsa65.sign(digest, secretKey)).toString(
    "base64",
  );
  secretKey.fill(0);
  return { raw, nextEc, nextPq };
}

describe.each(["2.0.0", "2.1.0"])(
  "February hybrid trust checks for %s",
  (version) => {
    const raw = sample(version);
    const withFlags = (manifest: Raw, flag: boolean) =>
      parse({ manifest, verification: { sigValid: flag, hashMatches: flag } });

    it("finds current and retained keys in either registry order despite negative server flags", async () => {
      const previous = withFlags(raw, false);
      const rotated = await rotate(raw);
      const { nextEc, nextPq } = rotated;
      const current = withFlags(rotated.raw, false);
      for (const [record, expectedEc, expectedPq] of [
        [previous, ec, pq],
        [current, nextEc, nextPq],
      ] as const) {
        expect(record.serverSignatureValid).toBe(false);
        expect(
          (await verifyHybridManifestHash(record)).hashProvenance?.computedHash,
        ).toBe(previous.manifestHash);
        for (const [classical, quantum] of [
          [
            [ec, nextEc],
            [pq, nextPq],
          ],
          [
            [nextEc, ec],
            [nextPq, pq],
          ],
        ] as const) {
          const result = await verifyHybridManifestSignatures(
            record,
            classical,
            quantum,
          );
          expect(result.status).toBe("verified");
          expect(result.signatureComponents).toMatchObject([
            {
              algorithm: "ES256",
              status: "verified",
              keyId: expectedEc.kid,
              keyFingerprint: expectedEc.jwkThumbprint,
            },
            {
              algorithm: "ML-DSA-65",
              status: "verified",
              keyId: expectedPq.kid,
              keyFingerprint: expectedPq.sha256,
            },
          ]);
        }
      }
    });

    it("does not substitute the replacement keys for removed or revoked signing keys", async () => {
      const record = withFlags(raw, true);
      const { nextEc, nextPq } = await rotate(raw);
      // Only the classical signature carries a protected key identifier.
      const removed = await verifyHybridManifestSignatures(
        record,
        [nextEc],
        [nextPq],
      );
      expect(removed.signatureComponents).toMatchObject([
        { algorithm: "ES256", status: "unsupported" },
        { algorithm: "ML-DSA-65", status: "mismatch" },
      ]);
      expect(removed.signatureComponents?.every((part) => !part.keyId)).toBe(
        true,
      );
      const revoked = await verifyHybridManifestSignatures(
        record,
        [nextEc, { ...ec, status: "revoked" }],
        [nextPq, { ...pq, status: "revoked" }],
      );
      expect(revoked.status).toBe("mismatch");
      expect(revoked.signatureComponents).toMatchObject([
        { algorithm: "ES256", keyId: ec.kid, status: "mismatch" },
        { algorithm: "ML-DSA-65", keyId: pq.kid, status: "mismatch" },
      ]);
    });

    it("leaves missing, conflicting and unavailable trust unresolved despite positive server flags", async () => {
      const record = withFlags(raw, true);
      expect(record.serverSignatureValid).toBe(true);
      const { nextEc, nextPq } = await rotate(raw);
      const check = async (
        classical: TrustedPlatformKey[] | null,
        quantum: TrustedQuantumKey[] | null,
        expected: string[],
      ) => {
        const result = await verifyHybridManifestSignatures(
          record,
          classical,
          quantum,
        );
        expect(result.status).toBe("unsupported");
        expect(result.signatureComponents?.map((part) => part.status)).toEqual(
          expected,
        );
      };
      for (const registry of [
        null,
        [],
        [nextEc],
        [ec, ec],
        [ec, { ...ec, kid: "alias", jwk: { ...ec.jwk, kid: "alias" } }],
        [ec, { ...nextEc, kid: ec.kid, jwk: { ...nextEc.jwk, kid: ec.kid } }],
        [{ ...ec, jwkThumbprint: nextEc.jwkThumbprint }],
      ]) {
        await check(registry, [pq], ["unsupported", "verified"]);
      }
      for (const registry of [
        null,
        [],
        [pq, pq],
        [pq, { ...pq, kid: "alias" }],
        [pq, { ...nextPq, kid: pq.kid }],
        [{ ...pq, sha256: nextPq.sha256 }],
      ]) {
        await check([ec], registry, ["verified", "unsupported"]);
      }
      await check(null, null, ["unsupported", "unsupported"]);
      const { checks } = await verifyRecord(record);
      for (const id of ["platform_signature", "canonical_manifest_hash"])
        expect(checks.find((c) => c.id === id)?.status).toBe("unsupported");
      expect(
        checks.find((c) => c.id === "server_verification_claim")?.status,
      ).toBe("reported");
    });

    it("keeps altered content separate from signatures over the original digest", async () => {
      const altered = structuredClone(raw);
      const file = (altered.files as Raw[])[0]!;
      file.bytes = Number(file.bytes) + 1;
      const record = withFlags(altered, true);
      const hash = await verifyHybridManifestHash(record);
      expect(hash.status).toBe(
        version === "2.0.0" ? "unsupported" : "mismatch",
      );
      expect(hash.hashProvenance?.computedHash).not.toBe(record.manifestHash);
      expect(
        (await verifyHybridManifestSignatures(record, [ec], [pq])).status,
      ).toBe("verified");
    });
  },
);
