import type { LanguageModelSettingsSnapshot } from "../deep/product/languageModelSettingsPort";

const MODEL = "deepseek/deepseek-v4-pro-0813";

export function usesRouterAiClassificationProfile(settings: LanguageModelSettingsSnapshot): boolean {
  return settings.provider === "routerai" && settings.model === MODEL;
}

const text = { type: "string" };
const option = {
  type: "object",
  additionalProperties: false,
  required: ["typeId", "projectId", "title", "reason", "evidence", "contextIds"],
  properties: {
    typeId: text,
    projectId: { type: ["string", "null"] },
    title: text,
    reason: text,
    evidence: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["start", "end", "quote"],
        properties: { start: { type: "integer" }, end: { type: "integer" }, quote: text },
      },
    },
    contextIds: { type: "array", items: text },
  },
};

/** JSON Schema constrains the response shape. Local validation still grounds every quote. */
export const routerAiClassificationFields = {
  provider: { only: ["baidu"], order: ["baidu"], allow_fallbacks: false },
  reasoning: { enabled: false, exclude: true },
  response_format: {
    type: "json_schema",
    json_schema: {
      name: "classification_a0s",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        required: ["version", "status", "primary", "alternatives", "limitations"],
        properties: {
          version: { type: "integer", enum: [1] },
          status: { type: "string", enum: ["classified", "ambiguous", "unclassified"] },
          primary: { anyOf: [option, { type: "null" }] },
          alternatives: { type: "array", items: option },
          limitations: { type: "array", items: text },
        },
      },
    },
  },
} as const;
