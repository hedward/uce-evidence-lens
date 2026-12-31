import { isPlainObject } from "../security/untrusted";
import { canonicalStandardJson } from "./standard-hash";

export const CLAIM_PROFILE = "claim-particulars-v1";
export const CLAIM_COVERAGE =
  "The Standard digest includes the claimant's snapshot within attestations. Lens compares its work, AI disclosure and license to their display copies. The projection excludes the rest of the top-level policy, including AI training flags. It also excludes filenames and storage references.";
export const CURRENT_PUBLISHER = "b8f9ff4d7dddcd724af52c665a29ab790f8fdf2f";

type Fields = Record<string, unknown>;
function shape(value: unknown, keys: string[]): value is Fields {
  return (
    isPlainObject(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k))
  );
}

export function hasSnapshot(raw: Fields): boolean {
  const attestations = raw.attestations;
  return (
    isPlainObject(attestations) &&
    isPlainObject(attestations.claimantAdoption) &&
    Object.hasOwn(attestations.claimantAdoption, "claimParticulars")
  );
}

// Compare the retained public values exactly, without repairing or hashing
// display defaults. The Standard projection itself still uses attestations.
export function reviewSnapshot(raw: Fields, marker: unknown): boolean {
  if (marker === undefined && !hasSnapshot(raw)) return false;
  const attestations = raw.attestations;
  const claims =
    isPlainObject(attestations) && isPlainObject(attestations.claimantAdoption)
      ? attestations.claimantAdoption.claimParticulars
      : undefined;
  if (
    marker !== CLAIM_PROFILE ||
    !shape(claims, [
      "version",
      "copyright",
      "work",
      "aiProvenance",
      "license",
    ]) ||
    claims.version !== 1 ||
    !isPlainObject(claims.copyright) ||
    typeof claims.copyright.ownershipBasis !== "string" ||
    !claims.copyright.ownershipBasis.trim() ||
    typeof claims.license !== "string" ||
    !claims.license.trim() ||
    !shape(raw.identity, ["assurance"]) ||
    !shape(raw.identity.assurance, ["level", "methods", "verifiedAt"])
  )
    throw new Error(
      "The Standard claimant snapshot and protected marker must match the reviewed version and public shape.",
    );
  for (const field of ["work", "aiProvenance"]) {
    if (
      !isPlainObject(claims[field]) ||
      !isPlainObject(raw[field]) ||
      canonicalStandardJson(claims[field]) !== canonicalStandardJson(raw[field])
    )
      throw new Error(
        "The displayed " + field + " differs from the claimant snapshot.",
      );
  }
  if (!isPlainObject(raw.policy) || raw.policy.license !== claims.license)
    throw new Error(
      "The displayed license differs from the claimant snapshot.",
    );
  return true;
}

// A public link is only the creator's declaration. Never load the target
// or request a private file or kit in order to evaluate this field.
export function validPublicLink(value: unknown): boolean {
  if (
    !isPlainObject(value) ||
    typeof value.recordId !== "string" ||
    !/^fp_[a-f0-9]{32}$/.test(value.recordId) ||
    typeof value.receivedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.receivedAt) ||
    !Number.isFinite(Date.parse(value.receivedAt)) ||
    new Date(value.receivedAt).toISOString() !== value.receivedAt
  )
    return false;
  const required = ["version", "recordId", "receivedAt"];
  if (value.version === "identical") return shape(value, required);
  const text = value.changes;
  return (
    value.version === "revised" &&
    shape(value, [...required, "changes"]) &&
    typeof text === "string" &&
    text.length <= 280 &&
    text === text.trim() &&
    /[^\s\p{Cf}]/u.test(text) &&
    !Array.from(text).some((ch) => {
      const n = ch.charCodeAt(0);
      return n === 127 || (n < 32 && ![9, 10, 12].includes(n));
    })
  );
}

export const TRAINING_PROFILE = "training-policy-v1";

export function hasTrainingSnapshot(raw: Fields): boolean {
  return (
    isPlainObject(raw.attestations) &&
    Object.hasOwn(raw.attestations, "aiTrainingRestrictions")
  );
}

export function reviewTrainingPolicy(raw: Fields, marker: unknown): boolean {
  if (marker === undefined && !hasTrainingSnapshot(raw)) return false;
  const flags = isPlainObject(raw.attestations)
    ? raw.attestations.aiTrainingRestrictions
    : undefined;
  if (
    marker !== TRAINING_PROFILE ||
    !shape(flags, ["version", "aiOptOut", "doNotTrain"]) ||
    flags.version !== 1 ||
    typeof flags.aiOptOut !== "boolean" ||
    flags.aiOptOut !== flags.doNotTrain
  )
    throw new Error(
      "The AI training snapshot and its protected marker must both match the reviewed profile.",
    );
  if (
    !isPlainObject(raw.policy) ||
    raw.policy.aiOptOut !== flags.aiOptOut ||
    raw.policy.doNotTrain !== flags.doNotTrain
  )
    throw new Error(
      "The displayed AI training flags disagree with the recorded snapshot or are missing.",
    );
  return true;
}

export function trainingCoverage(hasClaims: boolean): string {
  const claims = hasClaims
    ? " Work, license and AI disclosure are compared to the separate claimant snapshot."
    : " There is no separate claimant snapshot for work, license or AI disclosure.";
  return (
    "The Standard projection includes both AI training flags in the recorded attestation. The displayed flags match those values." +
    claims +
    " Other policy values, filenames and storage references remain outside this projection. These declarations cannot enforce a restriction or establish consent."
  );
}
