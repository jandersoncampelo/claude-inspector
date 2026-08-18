// apps/server/src/services/pricing-catalog.ts

export interface ModelPricing {
  input: number;
  output: number;
  cacheWrite: number;
  cacheRead: number;
}

export type ModelFamily = 'opus' | 'sonnet' | 'haiku' | 'unknown';

export interface ModelInfo {
  displayName: string;
  family: ModelFamily;
}

/**
 * Returns per-million-token pricing for a model identifier.
 * Uses case-insensitive substring matching, most-specific first.
 * Falls back to Sonnet pricing for unknown models.
 */
export function getModelPricing(model: string | undefined): ModelPricing {
  if (!model) return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };
  const m = model.toLowerCase();

  // Opus 4.5, 4.6 (cheaper new Opus)
  if (m.includes('opus-4-6') || m.includes('opus-4.6') || m.includes('opus-4-5') || m.includes('opus-4.5'))
    return { input: 5, output: 25, cacheWrite: 6.25, cacheRead: 0.50 };

  // Opus 4.0, 4.1 (expensive older Opus)
  if (m.includes('opus-4-1') || m.includes('opus-4.1') || m.includes('opus-4-0') || m.includes('opus-4.0'))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.50 };

  // Generic Opus fallback (assume expensive)
  if (m.includes('opus'))
    return { input: 15, output: 75, cacheWrite: 18.75, cacheRead: 1.50 };

  // Sonnet (all versions share pricing)
  if (m.includes('sonnet'))
    return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };

  // Haiku 4.0, 4.5 (newer, more expensive)
  if (m.includes('haiku-4-5') || m.includes('haiku-4.5') || m.includes('haiku-4-0') || m.includes('haiku-4.0'))
    return { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.10 };

  // Haiku 3.x (older, cheaper)
  if (m.includes('haiku'))
    return { input: 0.25, output: 1.25, cacheWrite: 0.30, cacheRead: 0.03 };

  // Unknown model → Sonnet pricing
  return { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.30 };
}

/**
 * Calculates USD cost from token counts and model identifier.
 * Returns result rounded to 4 decimal places.
 */
export function calculateCost(
  tokens: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
  },
  model?: string
): number {
  const pricing = getModelPricing(model);
  const cost =
    (tokens.inputTokens * pricing.input +
      tokens.outputTokens * pricing.output +
      tokens.cacheWriteTokens * pricing.cacheWrite +
      tokens.cacheReadTokens * pricing.cacheRead) /
    1_000_000;
  return Math.round(cost * 10000) / 10000;
}

/**
 * Returns display name and family for a model identifier.
 */
export function getModelInfo(model: string | undefined): ModelInfo {
  if (!model) return { displayName: 'Unknown', family: 'unknown' };
  const m = model.toLowerCase();

  // Opus versions
  if (m.includes('opus-4-6') || m.includes('opus-4.6')) return { displayName: 'Opus 4.6', family: 'opus' };
  if (m.includes('opus-4-5') || m.includes('opus-4.5')) return { displayName: 'Opus 4.5', family: 'opus' };
  if (m.includes('opus-4-1') || m.includes('opus-4.1')) return { displayName: 'Opus 4.1', family: 'opus' };
  if (m.includes('opus-4-0') || m.includes('opus-4.0')) return { displayName: 'Opus 4.0', family: 'opus' };

  // Sonnet versions
  if (m.includes('sonnet-4-6') || m.includes('sonnet-4.6')) return { displayName: 'Sonnet 4.6', family: 'sonnet' };
  if (m.includes('sonnet-4-5') || m.includes('sonnet-4.5')) return { displayName: 'Sonnet 4.5', family: 'sonnet' };
  if (m.includes('sonnet-4-0') || m.includes('sonnet-4.0') || m.includes('sonnet-4-20')) return { displayName: 'Sonnet 4', family: 'sonnet' };
  if (m.includes('sonnet-3-7') || m.includes('sonnet-3.7')) return { displayName: 'Sonnet 3.7', family: 'sonnet' };
  if (m.includes('sonnet-3-5') || m.includes('sonnet-3.5')) return { displayName: 'Sonnet 3.5', family: 'sonnet' };

  // Haiku versions
  if (m.includes('haiku-4-5') || m.includes('haiku-4.5')) return { displayName: 'Haiku 4.5', family: 'haiku' };
  if (m.includes('haiku-4-0') || m.includes('haiku-4.0')) return { displayName: 'Haiku 4', family: 'haiku' };
  if (m.includes('haiku-3-5') || m.includes('haiku-3.5')) return { displayName: 'Haiku 3.5', family: 'haiku' };

  // Legacy Claude 3 naming (model string format: claude-3-opus, claude-3-5-sonnet, etc.)
  if (m.includes('3-opus') || m.includes('3.5-opus')) return { displayName: 'Opus 3', family: 'opus' };
  if (m.includes('3-7-sonnet') || m.includes('3.7-sonnet')) return { displayName: 'Sonnet 3.7', family: 'sonnet' };
  if (m.includes('3-5-sonnet') || m.includes('3.5-sonnet')) return { displayName: 'Sonnet 3.5', family: 'sonnet' };
  if (m.includes('3-5-haiku') || m.includes('3.5-haiku')) return { displayName: 'Haiku 3.5', family: 'haiku' };

  // Generic family fallbacks
  if (m.includes('opus')) return { displayName: 'Opus', family: 'opus' };
  if (m.includes('sonnet')) return { displayName: 'Sonnet', family: 'sonnet' };
  if (m.includes('haiku')) return { displayName: 'Haiku', family: 'haiku' };

  return { displayName: model, family: 'unknown' };
}
