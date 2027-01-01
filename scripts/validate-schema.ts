/**
 * @license Apache-2.0
 * Copyright 2026 KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia
 *
 * JSON Schema Draft 2020-12 structural validator for op-envelope/1.0.
 * Zero external dependencies — executes cleanly in CI and local Node >= 20.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  DEFAULT_USD_IDR_RATE,
  MICRO_SCALE,
  PEG_USD_MICRO,
} from "../packages/shared/src/index.ts";
import { buildLineageMerkleTree } from "../packages/zk-lineage/src/index.ts";
import { serializeOmniRail } from "../packages/omni-rail/src/index.ts";
import { buildOpEnvelopeV1 } from "../packages/pq-attest/src/index.ts";

interface JsonSchemaNode {
  readonly type?: string;
  readonly const?: unknown;
  readonly enum?: ReadonlyArray<unknown>;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly required?: ReadonlyArray<string>;
  readonly additionalProperties?: boolean;
  readonly properties?: Readonly<Record<string, JsonSchemaNode>>;
  readonly items?: JsonSchemaNode;
}

export function validateAgainstSchema(
  value: unknown,
  schema: JsonSchemaNode,
  path = "$"
): string[] {
  const errors: string[] = [];

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    return errors;
  }

  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    errors.push(`${path}: value ${JSON.stringify(value)} is not in enum ${JSON.stringify(schema.enum)}`);
    return errors;
  }

  if (schema.type === "object") {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      errors.push(`${path}: expected object`);
      return errors;
    }
    const obj = value as Record<string, unknown>;
    if (schema.required) {
      for (const reqKey of schema.required) {
        if (!(reqKey in obj)) {
          errors.push(`${path}: missing required property "${reqKey}"`);
        }
      }
    }
    if (schema.properties) {
      for (const [key, propVal] of Object.entries(obj)) {
        const propSchema = schema.properties[key];
        if (!propSchema) {
          if (schema.additionalProperties === false) {
            errors.push(`${path}: unexpected additional property "${key}"`);
          }
          continue;
        }
        errors.push(...validateAgainstSchema(propVal, propSchema, `${path}.${key}`));
      }
    }
    return errors;
  }

  if (schema.type === "array") {
    if (!Array.isArray(value)) {
      errors.push(`${path}: expected array`);
      return errors;
    }
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: array length ${value.length} < minItems ${schema.minItems}`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path}: array length ${value.length} > maxItems ${schema.maxItems}`);
    }
    if (schema.items) {
      value.forEach((item, idx) => {
        errors.push(...validateAgainstSchema(item, schema.items!, `${path}[${idx}]`));
      });
    }
    return errors;
  }

  if (schema.type === "string") {
    if (typeof value !== "string") {
      errors.push(`${path}: expected string`);
      return errors;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: string length ${value.length} < minLength ${schema.minLength}`);
    }
    if (schema.pattern !== undefined) {
      const re = new RegExp(schema.pattern);
      if (!re.test(value)) {
        errors.push(`${path}: "${value}" does not match pattern ${schema.pattern}`);
      }
    }
    return errors;
  }

  if (schema.type === "integer") {
    if (typeof value !== "number" || !Number.isInteger(value)) {
      errors.push(`${path}: expected integer`);
      return errors;
    }
    if (schema.minimum !== undefined && value < schema.minimum) {
      errors.push(`${path}: ${value} < minimum ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      errors.push(`${path}: ${value} > maximum ${schema.maximum}`);
    }
    return errors;
  }

  if (schema.type === "boolean") {
    if (typeof value !== "boolean") {
      errors.push(`${path}: expected boolean`);
    }
    return errors;
  }

  return errors;
}

function runCli(): void {
  const schemaPath = resolve(process.cwd(), "schemas/op-envelope-1.0.schema.json");
  const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as JsonSchemaNode;

  const tree = buildLineageMerkleTree([
    {
      eventId: "SCHEMA-EVT-001",
      rawSubjectId: "raw-id-never-exposed",
      originClass: "CB",
      amountMicroPi: MICRO_SCALE,
      epoch: 1,
      channelTag: "INTERNAL_MERCHANT",
    },
  ]);

  const rail = serializeOmniRail("ISO20022_PACS_008", {
    messageId: "SCHEMA-MSG-001",
    epoch: 1,
    timestampIso: "2026-12-31T00:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    zkLineageRoot: tree.root,
    debtorRef: "TREASURY",
    creditorRef: "MERCHANT",
  });

  const sampleEnvelope = buildOpEnvelopeV1({
    epoch: 1,
    timestampIso: "2026-12-31T00:00:00.000Z",
    provenanceClass: "CB",
    diodeState: "LOCKED_INTERNAL",
    amountMicroPi: MICRO_SCALE,
    pegUsdMicro: PEG_USD_MICRO,
    fxUsdIdr: DEFAULT_USD_IDR_RATE,
    zkLineageRoot: tree.root,
    reserveCoverageBps: 10_500n,
    circuitBreakerState: "CLOSED",
    railFormat: "ISO20022_PACS_008",
    payloadDigestSha256: rail.payloadDigestSha256,
    approvedSignerIds: ["HSM-01-TREASURY", "HSM-02-CLEARING", "HSM-03-COMPLIANCE"],
  });

  const validErrors = validateAgainstSchema(sampleEnvelope, schema);
  if (validErrors.length > 0) {
    console.error("Schema validation failed for valid envelope:");
    for (const err of validErrors) console.error(`  - ${err}`);
    process.exit(1);
  }

  // Negative check: forged aiDirectSigning=true MUST fail validation
  const forgedSigningKey = "aiDirectSigning";
  const forgedSigningVal = Boolean(1);
  const badEnvelope = {
    ...sampleEnvelope,
    quorum: { ...sampleEnvelope.quorum, [forgedSigningKey]: forgedSigningVal },
  };
  const negativeErrors = validateAgainstSchema(badEnvelope, schema);
  if (negativeErrors.length === 0) {
    console.error("Schema validation unexpectedly accepted aiDirectSigning=true!");
    process.exit(1);
  }

  console.log("OK: op-envelope/1.0 validated against schemas/op-envelope-1.0.schema.json (Draft 2020-12).");
  console.log("OK: Rejected tampered aiDirectSigning=true envelope as required.");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli();
}
