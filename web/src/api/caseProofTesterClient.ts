import type { AuthenticatedActor } from "../types";
import type {
  CaseProofSyntheticVisionDemoClient,
  SyntheticVisionFixture,
  SyntheticVisionReview,
  SyntheticVisionRuntimeReadiness
} from "../pages/caseproof/CaseProofSyntheticVisionTypes";

const REVIEW_SCHEMA = "caseproof.syntheticDentalEvidenceReview.v2";
const MAX_JSON_BYTES = 512 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const safeIdentifierPattern = /^[A-Za-z0-9._:-]{1,160}$/u;
const caseTypes = new Set(["single_crown", "partial_denture", "implant_crown", "complete_denture", "unknown"]);
const sourceTypes = new Set(["rx_document", "impression", "model", "bite_registration", "component_evidence", "unknown"]);
const arches = new Set(["upper", "lower", "bite", "not_applicable", "unknown"]);
const roles = new Set(["prescription", "working", "opposing", "bite", "component", "unknown"]);
const confidenceBands = new Set(["low", "medium", "high", "not_applicable"]);
const reviewStates = new Set(["present", "missing", "unclear", "not_applicable", "not_reviewed", "consistent", "conflict", "not_observed", "observed"]);
const reviewStatuses = new Set(["draft_only", "requires_human_review", "insufficient_evidence", "blocked_by_policy", "not_run"]);

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as RecordValue
    : null;
}

function exactKeys(value: RecordValue, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function safeIdentifier(value: unknown): value is string {
  return typeof value === "string" && safeIdentifierPattern.test(value);
}

function safeText(value: unknown, max = 100): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value);
}

function validRegions(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 8 && value.every((candidate) => {
    const region = record(candidate);
    if (!region || !exactKeys(region, ["x", "y", "width", "height"])) return false;
    const values = [region.x, region.y, region.width, region.height];
    if (!values.every((item) => typeof item === "number" && Number.isInteger(item))) return false;
    const [x, y, width, height] = values as number[];
    return x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= 1000 && y + height <= 1000;
  });
}

function validEvidenceIds(value: unknown, allowed: Set<string>): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= allowed.size &&
    value.every((item) => typeof item === "string" && allowed.has(item)) &&
    new Set(value).size === value.length;
}

function validEvidenceRegions(value: unknown, cited: string[], allowed: Set<string>): boolean {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) return false;
  const unique = new Set<string>();
  const seenEvidence = new Set<string>();
  for (const candidate of value) {
    const item = record(candidate);
    if (!item || !exactKeys(item, ["evidenceId", "region"]) ||
      typeof item.evidenceId !== "string" || !allowed.has(item.evidenceId) || !cited.includes(item.evidenceId) ||
      !validRegions([item.region])) return false;
    const region = item.region as RecordValue;
    const key = `${item.evidenceId}:${region.x}:${region.y}:${region.width}:${region.height}`;
    if (unique.has(key)) return false;
    unique.add(key);
    seenEvidence.add(item.evidenceId);
  }
  return cited.every((id) => seenEvidence.has(id));
}

async function readBounded(response: Response, limit: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) throw new Error("response_too_large");
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) throw new Error("response_too_large");
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function parseActor(value: unknown): AuthenticatedActor {
  const actor = record(value);
  if (!actor || !exactKeys(actor, ["id", "role", "email", "authMode"]) ||
    !safeIdentifier(actor.id) || actor.role !== "caseproof_tester" || actor.authMode !== "oidc" ||
    !safeText(actor.email, 320) || !String(actor.email).includes("@")) {
    throw new Error("tester_identity_rejected");
  }
  return actor as unknown as AuthenticatedActor;
}

function parseReadiness(value: unknown): SyntheticVisionRuntimeReadiness {
  const source = record(value);
  if (!source || !exactKeys(source, ["schemaVersion", "status", "syntheticOnly", "providerCallMade"]) ||
    source.schemaVersion !== "caseproof.syntheticVisionRuntimeReadiness.v1" || source.status !== "ready" ||
    source.syntheticOnly !== true || source.providerCallMade !== false) throw new Error("malformed_readiness");
  return source as unknown as SyntheticVisionRuntimeReadiness;
}

function parseFixtures(value: unknown): { fixtures: SyntheticVisionFixture[] } {
  const source = record(value);
  if (!source || !exactKeys(source, ["schemaVersion", "fixtures"]) || source.schemaVersion !== REVIEW_SCHEMA ||
    !Array.isArray(source.fixtures) || source.fixtures.length !== 4) throw new Error("malformed_fixtures");
  const fixtureIds = new Set<string>();
  const fixtures = source.fixtures.map((candidate) => {
    const fixture = record(candidate);
    const assets = fixture?.evidenceAssets;
    if (!fixture || !exactKeys(fixture, ["fixtureId", "packetLabel", "assetVersion", "evidenceAssets"]) ||
      !safeIdentifier(fixture.fixtureId) || fixtureIds.has(fixture.fixtureId) || !safeText(fixture.packetLabel, 80) ||
      !safeIdentifier(fixture.assetVersion) || !Array.isArray(assets) || assets.length < 3 || assets.length > 6) {
      throw new Error("malformed_fixtures");
    }
    fixtureIds.add(fixture.fixtureId);
    const assetIds = new Set<string>();
    const evidenceIds = new Set<string>();
    return {
      fixtureId: fixture.fixtureId,
      packetLabel: fixture.packetLabel,
      assetVersion: fixture.assetVersion,
      assets: assets.map((assetCandidate) => {
        const asset = record(assetCandidate);
        if (!asset || !exactKeys(asset, ["sourceId", "sourceLabel", "evidenceId", "mediaType"]) ||
          !safeIdentifier(asset.sourceId) || assetIds.has(asset.sourceId) || !safeText(asset.sourceLabel, 80) ||
          !safeIdentifier(asset.evidenceId) || evidenceIds.has(asset.evidenceId) || asset.mediaType !== "image/png") {
          throw new Error("malformed_fixtures");
        }
        assetIds.add(asset.sourceId);
        evidenceIds.add(asset.evidenceId);
        return { assetId: asset.sourceId, sourceLabel: asset.sourceLabel, evidenceId: asset.evidenceId, mediaType: "image/png" as const };
      })
    };
  });
  return { fixtures };
}

function parseReview(value: unknown): SyntheticVisionReview {
  const source = record(value);
  const evidence = source?.evidence;
  const classification = record(source?.classification);
  const telemetry = record(source?.telemetry);
  const baseline = record(source?.evaluationBaseline);
  const review = record(source?.review);
  const arrays = [source?.sourceClassifications, source?.fieldSuggestions, source?.qualityFindings, source?.crossChecks];
  if (!source || !exactKeys(source, ["schemaVersion", "fixtureId", "assetVersion", "evidence", "classification", "sourceClassifications", "fieldSuggestions", "qualityFindings", "crossChecks", "review", "telemetry", "evaluationBaseline", "humanReviewRequired", "autonomousApprovalAllowed"]) ||
    source.schemaVersion !== REVIEW_SCHEMA || !safeIdentifier(source.fixtureId) || !safeIdentifier(source.assetVersion) ||
    source.humanReviewRequired !== true || source.autonomousApprovalAllowed !== false || !Array.isArray(evidence) ||
    evidence.length < 3 || evidence.length > 6 || !classification || !telemetry || !baseline || !review ||
    arrays.some((items) => !Array.isArray(items))) throw new Error("malformed_review");

  const evidenceIds = new Set<string>();
  const sourceToEvidence = new Map<string, string>();
  for (const candidate of evidence) {
    const item = record(candidate);
    if (!item || !exactKeys(item, ["sourceId", "sourceLabel", "evidenceId", "mediaType"]) ||
      !safeIdentifier(item.sourceId) || sourceToEvidence.has(item.sourceId) || !safeText(item.sourceLabel, 80) ||
      !safeIdentifier(item.evidenceId) || evidenceIds.has(item.evidenceId) || item.mediaType !== "image/png") throw new Error("malformed_review");
    sourceToEvidence.set(item.sourceId, item.evidenceId);
    evidenceIds.add(item.evidenceId);
  }

  const classificationIds = classification.evidenceIds;
  if (!exactKeys(classification, ["caseType", "confidenceBand", "reasonCode", "evidenceIds", "evidenceRegions"]) ||
    !caseTypes.has(String(classification.caseType)) || !confidenceBands.has(String(classification.confidenceBand)) ||
    !safeIdentifier(classification.reasonCode) || !validEvidenceIds(classificationIds, evidenceIds) ||
    !validEvidenceRegions(classification.evidenceRegions, classificationIds, evidenceIds)) throw new Error("malformed_review");

  const sourceClassifications = source.sourceClassifications as unknown[];
  if (sourceClassifications.length !== evidence.length || !sourceClassifications.every((candidate) => {
    const item = record(candidate);
    const ids = item?.evidenceIds;
    return Boolean(item && exactKeys(item, ["sourceId", "evidenceIds", "evidenceRegions", "sourceType", "arch", "role", "confidenceBand", "regions"]) &&
      safeIdentifier(item.sourceId) && sourceToEvidence.has(item.sourceId) && sourceTypes.has(String(item.sourceType)) &&
      arches.has(String(item.arch)) && roles.has(String(item.role)) && confidenceBands.has(String(item.confidenceBand)) &&
      validEvidenceIds(ids, evidenceIds) && ids.length === 1 && ids[0] === sourceToEvidence.get(item.sourceId) &&
      validEvidenceRegions(item.evidenceRegions, ids, evidenceIds) && validRegions(item.regions));
  })) throw new Error("malformed_review");

  const validateItems = (items: unknown[], prefix: string, allowEmpty: boolean) => {
    if ((!allowEmpty && items.length === 0) || items.length > 12) return false;
    const keys = new Set<string>();
    return items.every((candidate) => {
      const item = record(candidate);
      const ids = item?.evidenceIds;
      if (!item || !exactKeys(item, ["itemKey", "requirementKey", "label", "state", "confidenceBand", "reasonCode", "evidenceIds", "evidenceRegions", "required", "regions"]) ||
        !safeIdentifier(item.itemKey) || !String(item.itemKey).startsWith(prefix) || keys.has(String(item.itemKey)) ||
        !safeIdentifier(item.requirementKey) || !safeText(item.label) || !reviewStates.has(String(item.state)) ||
        !confidenceBands.has(String(item.confidenceBand)) || !safeIdentifier(item.reasonCode) || typeof item.required !== "boolean" ||
        !validEvidenceIds(ids, evidenceIds) || !validEvidenceRegions(item.evidenceRegions, ids, evidenceIds) || !validRegions(item.regions)) return false;
      keys.add(item.itemKey);
      return true;
    });
  };
  const fields = source.fieldSuggestions as unknown[];
  if (fields.length > 8 || !fields.every((candidate) => {
    const item = record(candidate);
    const ids = item?.evidenceIds;
    return Boolean(item && exactKeys(item, ["fieldKey", "label", "value", "evidenceIds", "evidenceRegions", "confidenceBand", "required", "regions"]) &&
      safeIdentifier(item.fieldKey) && safeText(item.label) && (item.value === null || safeText(item.value, 80)) &&
      confidenceBands.has(String(item.confidenceBand)) && typeof item.required === "boolean" && validEvidenceIds(ids, evidenceIds) &&
      validEvidenceRegions(item.evidenceRegions, ids, evidenceIds) && validRegions(item.regions));
  }) || !exactKeys(review, ["status", "requirements", "issues"]) || !reviewStatuses.has(String(review.status)) || !Array.isArray(review.requirements) || !Array.isArray(review.issues) ||
    !validateItems(review.requirements, "requirement:", false) ||
    !validateItems(source.qualityFindings as unknown[], "quality:", true) ||
    !validateItems(source.crossChecks as unknown[], "cross_check:", false) ||
    !exactKeys(telemetry, ["providerLabel", "modelLabel", "durationMs"]) || !safeIdentifier(telemetry.providerLabel) ||
    !safeIdentifier(telemetry.modelLabel) || typeof telemetry.durationMs !== "number" || !Number.isFinite(telemetry.durationMs) || telemetry.durationMs < 0 ||
    !exactKeys(baseline, ["schemaVersion", "fixtureVersion", "promptVersion", "modelLabel", "modelPolicyVersion", "evaluatorVersion", "configurationVersion"]) ||
    baseline.schemaVersion !== REVIEW_SCHEMA || baseline.fixtureVersion !== source.assetVersion || baseline.modelLabel !== telemetry.modelLabel ||
    [baseline.promptVersion, baseline.modelPolicyVersion, baseline.evaluatorVersion, baseline.configurationVersion].some((item) => !safeIdentifier(item))) {
    throw new Error("malformed_review");
  }
  return {
    schemaVersion: REVIEW_SCHEMA,
    fixtureId: String(source.fixtureId),
    assetVersion: String(source.assetVersion),
    classification: classification as unknown as SyntheticVisionReview["classification"],
    sourceClassifications: sourceClassifications as unknown as SyntheticVisionReview["sourceClassifications"],
    fieldSuggestions: fields.map((candidate) => ({
      ...(candidate as RecordValue),
      value: (candidate as RecordValue).value ?? "Not detected"
    })) as unknown as SyntheticVisionReview["fieldSuggestions"],
    qualityFindings: source.qualityFindings as SyntheticVisionReview["qualityFindings"],
    crossChecks: source.crossChecks as SyntheticVisionReview["crossChecks"],
    requirements: review.requirements as SyntheticVisionReview["requirements"],
    status: String(review.status),
    providerLabel: telemetry.providerLabel === "openai" ? "OpenAI" : String(telemetry.providerLabel),
    modelLabel: String(telemetry.modelLabel),
    durationMs: Number(telemetry.durationMs),
    evaluationBaseline: baseline as unknown as SyntheticVisionReview["evaluationBaseline"],
    humanReviewRequired: true,
    autonomousApprovalAllowed: false
  };
}

export interface CaseProofTesterClient {
  verifyIdentity(accessToken: string): Promise<AuthenticatedActor>;
  vision: CaseProofSyntheticVisionDemoClient;
}

export function createCaseProofTesterClient({
  baseUrl,
  getAccessToken,
  fetchImpl = globalThis.fetch
}: {
  baseUrl: string;
  getAccessToken: () => string | undefined;
  fetchImpl?: typeof fetch;
}): CaseProofTesterClient {
  const origin = new URL(baseUrl);
  if (origin.protocol !== "https:" && origin.hostname !== "localhost") throw new Error("unsafe_tester_backend_origin");
  origin.pathname = "/";
  origin.search = "";
  origin.hash = "";

  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = getAccessToken();
    if (!token) throw new Error("tester_authentication_required");
    const target = new URL(path, origin);
    if (target.origin !== origin.origin || target.username || target.password || target.hash) throw new Error("unsafe_tester_request");
    const response = await fetchImpl(target, {
      ...init,
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...init.headers }
    });
    if (!response.ok) throw new Error(`tester_request_failed_${response.status}`);
    return response;
  }

  async function json(path: string, init?: RequestInit): Promise<unknown> {
    const response = await request(path, init);
    if (!String(response.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) throw new Error("unexpected_tester_content_type");
    const bytes = await readBounded(response, MAX_JSON_BYTES);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  return {
    verifyIdentity: async (accessToken) => {
      if (!accessToken || accessToken !== getAccessToken()) throw new Error("tester_authentication_required");
      return parseActor(await json("/v1/me"));
    },
    vision: {
      checkReadiness: async () => parseReadiness(await json("/v1/internal/caseproof/synthetic-vision/readiness")),
      listFixtures: async () => parseFixtures(await json("/v1/internal/caseproof/synthetic-vision/fixtures")),
      reviewFixture: async (fixtureId) => {
        if (!safeIdentifier(fixtureId)) throw new Error("unknown_tester_fixture");
        return parseReview(await json("/v1/internal/caseproof/synthetic-vision/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ schemaVersion: REVIEW_SCHEMA, fixtureId })
        }));
      },
      loadAsset: async (fixtureId, assetId) => {
        if (!safeIdentifier(fixtureId) || !safeIdentifier(assetId)) throw new Error("unknown_tester_asset");
        const response = await request(`/v1/internal/caseproof/synthetic-vision/fixtures/${encodeURIComponent(fixtureId)}/assets/${encodeURIComponent(assetId)}`, {
          headers: { Accept: "image/png" }
        });
        if (response.headers.get("content-type") !== "image/png") throw new Error("unexpected_tester_asset_type");
        const bytes = await readBounded(response, MAX_IMAGE_BYTES);
        const blobBytes = Uint8Array.from(bytes);
        return URL.createObjectURL(new Blob([blobBytes.buffer], { type: "image/png" }));
      }
    }
  };
}
