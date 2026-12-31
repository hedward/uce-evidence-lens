import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import corpus from "../fixtures/hash-profiles/current-public.json";
import { parseUceRecord } from "../../src/records/parser";
import { verifyRecord } from "../../src/verification/evidence";
import {
  verifyManifestHash,
  verifyHybridManifestHash,
  extendedHashInput,
  canonicalExtendedJson,
} from "../../src/verification/manifest-hash";
import {
  standardHashInput,
  canonicalStandardJson,
} from "../../src/verification/standard-hash";

type Manifest = Record<string, unknown>;
const vector = (version: string) =>
  structuredClone(
    corpus.records.find((c) => c.manifest.schemaVersion === version)!.manifest,
  ) as Manifest;
const obj = (x: unknown) => x as Manifest;
const parse = (raw: Manifest) =>
  parseUceRecord(raw, {
    source: "synthetic-publisher-export",
    loadedFrom: "pasted_json",
  });
const inspect = (raw: Manifest) =>
  String(raw.schemaVersion).startsWith("2.")
    ? verifyHybridManifestHash(parse(raw))
    : verifyManifestHash(parse(raw));
const snapshot = (raw: Manifest) => obj(obj(raw.attestations).claimantAdoption);
const claims = (raw: Manifest) => obj(snapshot(raw).claimParticulars);
const standardVersions = ["1.0.0", "2.0.0"];
const extendedVersions = ["1.1.0", "2.1.0"];
const digest = (s: string) =>
  createHash("sha256").update(s, "utf8").digest("hex");
const serialize = (raw: Manifest) =>
  standardVersions.includes(String(raw.schemaVersion))
    ? canonicalStandardJson(standardHashInput(raw))
    : canonicalExtendedJson(extendedHashInput(raw));

describe("current CbyUCE public compatibility vectors", () => {
  it("pins the synthetic publisher export independently of the older legacy corpus", () => {
    expect(corpus.publisherRevision).toBe(
      "b8f9ff4d7dddcd724af52c665a29ab790f8fdf2f",
    );
    expect(corpus.records.map((r) => r.manifest.schemaVersion)).toEqual([
      ...standardVersions,
      ...extendedVersions,
    ]);
  });
  it.each(corpus.records)(
    "reproduces $id from the full retained public JSON",
    async ({ manifest, kind, expected }) => {
      expect(kind).toBe("synthetic-unsigned-hash-only");
      const record = parse(manifest);
      const raw = record.publicManifest!;
      const standard = standardVersions.includes(record.schemaVersion);
      const input = standard ? standardHashInput(raw) : extendedHashInput(raw);
      expect(input).toEqual(expected.preimage);
      const canonical = serialize(raw);
      expect(canonical).toBe(expected.canonical);
      expect(Buffer.from(canonical, "utf8").toString("hex")).toBe(
        expected.canonicalUtf8Hex,
      );
      expect(digest(canonical)).toBe(expected.sha256);
      expect(digest(canonical)).toBe(record.manifestHash);
      const check = await inspect(raw);
      expect(check.hashProvenance?.computedHash, check.explanation).toBe(
        expected.sha256,
      );
      const checks = (await verifyRecord(record)).checks;
      expect(
        checks.find((c) => c.id === "platform_signature")?.status,
      ).not.toBe("verified");
      if (record.schemaVersion.startsWith("2.")) {
        expect(
          checks.find((c) => c.id === "canonical_manifest_hash")?.status,
        ).toBe("unsupported");
        expect(checks.find((c) => c.id === "platform_signature")?.status).toBe(
          "unsupported",
        );
      }
    },
  );
  it.each(standardVersions)(
    "keeps the %s snapshot separate from its display copies",
    async (version) => {
      const changes: [string, (m: Manifest) => void][] = [
        [
          "work",
          (m) => {
            obj(m.work).title = "different";
          },
        ],
        [
          "license",
          (m) => {
            obj(m.policy).license = "different";
          },
        ],
        [
          "aiProvenance",
          (m) => {
            obj(m.aiProvenance).isAIAssisted = false;
          },
        ],
      ];
      for (const [field, change] of changes) {
        const raw = vector(version);
        change(raw);
        expect(digest(serialize(raw))).toBe(obj(raw.hashes).manifestHash);
        const check = await inspect(raw);
        expect(check.status).toBe("unsupported");
        expect(check.explanation).toContain(field);
      }
      const raw = vector(version);
      obj(claims(raw).copyright).authorityDetails = "different";
      expect(digest(serialize(raw))).not.toBe(obj(raw.hashes).manifestHash);
      expect((await inspect(raw)).status).not.toBe("verified");
    },
  );
  it.each(standardVersions)(
    "requires the %s snapshot and recognized marker together",
    async (version) => {
      for (const mutation of [
        "absent",
        "version",
        "marker",
        "unknown",
        "unknown field",
        "identity",
      ]) {
        const raw = vector(version);
        const signatures = obj(raw.signatures);
        const signer =
          version === "2.0.0" ? obj(signatures.classical) : signatures;
        const name = version === "2.0.0" ? "jws" : "platformSignature";
        const parts = String(signer[name]).split(".");
        const header = JSON.parse(
          Buffer.from(parts[0]!, "base64url").toString(),
        ) as Manifest;
        if (mutation === "marker") delete header.uceClaimParticulars;
        if (mutation === "unknown") header.uceClaimParticulars = "unreviewed";
        if (mutation === "version") claims(raw).version = 2;
        if (mutation === "absent") delete snapshot(raw).claimParticulars;
        if (mutation === "unknown field") claims(raw).unreviewed = true;
        if (mutation === "identity") obj(raw.identity).extra = true;
        parts[0] = Buffer.from(JSON.stringify(header)).toString("base64url");
        signer[name] = parts.join(".");
        const check = await inspect(raw);
        expect(check.status, mutation).toBe("unsupported");
        expect(check.hashProvenance, mutation).toBeUndefined();
      }
    },
  );
  it.each([...standardVersions, ...extendedVersions])(
    "distinguishes covered fields and excluded copies in %s",
    (version) => {
      const covered = [
        ["attestations", "claimantAdoption", "text"],
        ["files", "0", "sha256"],
        ["hashes", "merkleRoot"],
      ];
      const variable = [
        ["files", "0", "filename"],
        ["policy", "doNotTrain"],
        ["policy", "aiOptOut"],
        ["policy", "rights"],
        ["work", "title"],
        ["aiProvenance", "isAIAssisted"],
        ["policy", "license"],
        ["anchors", "fileStorage", "txId"],
      ];
      const excluded = [
        ["anchors", "arweave", "txId"],
        ["audit"],
        ["signatures"],
        ["hashes", "manifestHash"],
      ];
      const standard = standardVersions.includes(version);
      if (standard) {
        for (const leaf of ["license", "work", "aiProvenance", "copyright"])
          covered.push([
            "attestations",
            "claimantAdoption",
            "claimParticulars",
            leaf,
          ]);
      } else covered.push(["recordDetails", "copyright", "rightsDeclaration"]);
      for (const [paths, changes] of [
        [covered, true],
        [variable, !standard],
        [excluded, false],
      ] as const)
        for (const path of paths) {
          const raw = vector(version);
          const previous = digest(serialize(raw));
          const node = path.slice(0, -1).reduce((o, k) => obj(o[k]), raw);
          const field = path.at(-1)!;
          expect(Object.hasOwn(node, field), path.join(".")).toBe(true);
          node[field] = ["sha256", "merkleRoot"].includes(field)
            ? "a".repeat(64)
            : "different";
          expect(digest(serialize(raw)) !== previous, path.join(".")).toBe(
            changes,
          );
        }
    },
  );
  it("checks the Extended fingerprint declaration without fetching private material", async () => {
    const raw = vector("2.1.0");
    const link = obj(obj(obj(raw.recordDetails).copyright).fingerprintLink);
    link.changes = "Synthetic new version";
    expect(digest(serialize(raw))).not.toBe(obj(raw.hashes).manifestHash);
    expect((await inspect(raw)).status).toBe("mismatch");
  });
});

describe("new declaration limits", () => {
  it("keeps the matching Standard snapshot pending qualification and identifies the excluded policy", async () => {
    const record = parse(vector("1.0.0"));
    const result = await verifyRecord(record);
    const check = result.checks.find(
      (c) => c.id === "canonical_manifest_hash",
    )!;
    expect(check.status).toBe("unsupported");
    expect(check.hashProvenance?.computedHash).toBe(record.manifestHash);
    expect(check.hashProvenance?.publisherRevision).toBe(
      corpus.publisherRevision,
    );
    expect(result.coverage.limitations[0]).toContain("AI training flags");
    expect(result.coverage.limitations[0]).toContain("qualification");
  });
  it.each([
    { recordId: "bad" },
    { receivedAt: "2026-02-30T00:00:00.000Z" },
    { receivedAt: "2026-02-12" },
    { changes: " ".repeat(2) },
    { changes: "\u200B" },
    { changes: "test\u0000sample" },
    { changes: "a".repeat(281) },
    { changes: "spaces " },
    { version: "identical" },
    { version: "future" },
    { extra: "unrecognized" },
  ])(
    "rejects malformed fingerprint claims even after a matching recomputation, %j",
    async (changes) => {
      const raw = vector("2.1.0");
      Object.assign(
        obj(obj(obj(raw.recordDetails).copyright).fingerprintLink),
        changes,
      );
      obj(raw.hashes).manifestHash = digest(serialize(raw));
      const check = await inspect(raw);
      expect(check.status).toBe("unsupported");
      expect(check.explanation).toContain("fingerprint");
    },
  );
  it("compares an identical-version declaration without asserting a private match", async () => {
    const raw = vector("2.1.0");
    const link = obj(obj(obj(raw.recordDetails).copyright).fingerprintLink);
    link.version = "identical";
    delete link.changes;
    obj(raw.hashes).manifestHash = digest(serialize(raw));
    expect((await inspect(raw)).status).toBe("verified");
    expect((await verifyManifestHash(parse(raw))).status).toBe("unsupported");
  });
  it("prevents unreviewed public fingerprint coverage from inheriting an Extended 1.1.0 pass", async () => {
    const raw = vector("1.1.0");
    obj(obj(raw.recordDetails).copyright).fingerprintLink = obj(
      obj(vector("2.1.0").recordDetails).copyright,
    ).fingerprintLink;
    obj(raw.hashes).manifestHash = digest(serialize(raw));
    const result = await inspect(raw);
    expect(result.status).toBe("unsupported");
    expect(result.hashProvenance?.computedHash).toBe(
      obj(raw.hashes).manifestHash,
    );
  });
});
