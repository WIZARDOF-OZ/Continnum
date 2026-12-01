// src/synthesis/localExtractor.js — 100% browser-local keyless rule extractor
import { safeId } from '../core/uuid.js';

const RULES = [
  {
    category: 'failed_approach',
    patterns: [
      /\b(error|failed|failure|doesn't work|does not work|didn't work|did not work)\b/i,
      /\b(bug|broken|reverted|rollback|rolled back|wrong approach|won't work|not working)\b/i,
      /\b(TypeError|ReferenceError|SyntaxError|Exception|stack trace|crash|crashed)\b/i,
      /\btried\s+[^.\n]{1,120}\s+but\b/i,
      /\b(dead end|still failing|still happening|mismatch|avoid|do not use|never use|anti-pattern)\b/i,
    ],
  },
  {
    category: 'decision',
    patterns: [
      /\b(let's go with|let us go with|decided to|we'll use|we will use|confirmed|agreed|the plan is)\b/i,
      /\b(going forward|final answer|settled on|choosing|selected|our approach|locked decision)\b/i,
      /\b(proper pattern|fixed it|this fixed|solution is|use\s+`?[A-Za-z0-9_]+`?\s+instead)\b/i,
    ],
  },
  {
    category: 'open_task',
    patterns: [
      /\b(TODO|need to|still need|haven't done|remaining|next step|follow up)\b/i,
      /\b(pending|should also|don't forget|left to do|watch out for|recommend auditing|open task)\b/i,
    ],
  },
  {
    category: 'fact',
    patterns: [
      /\b(note that|remember|important:|FYI|for reference|the reason is|root cause|verified fact)\b/i,
      /\b(actually|turns out|keep in mind|worth noting|key point|key insight|must respond)\b/i,
    ],
  },
];

/**
 * Split message text into meaningful candidate sentences/blocks.
 * @param {string} content
 * @returns {string[]}
 */
function splitIntoCandidates(content) {
  if (!content) return [];
  return content
    .split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z0-9`*#-])/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 18);
}

/**
 * Compute Jaccard word similarity between two strings for deduplication.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function wordSimilarity(a, b) {
  const wordsA = new Set(a.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  const wordsB = new Set(b.toLowerCase().split(/\W+/).filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;

  let intersection = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) intersection++;
  }
  const union = wordsA.size + wordsB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Make a clean short title (<= 64 chars) from a snippet.
 * @param {string} text
 * @returns {string}
 */
function makeTitle(text) {
  const cleaned = text.replace(/```[\s\S]*?```/g, '').replace(/[*_`#>-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 60) return cleaned || 'Extracted Insight';
  return cleaned.slice(0, 57).trimEnd() + '...';
}

export class LocalRuleExtractor {
  /**
   * Extract structured anti-mistake memory nodes deterministically in the browser.
   * Zero API calls, zero network required.
   *
   * @param {Array<{ role: string, content: string }>} messages
   * @param {string} [platform='custom']
   * @returns {Array<object>}
   */
  extract(messages, platform = 'custom') {
    if (!Array.isArray(messages) || messages.length === 0) return [];

    const extracted = [];

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (!msg?.content || typeof msg.content !== 'string') continue;

      const prevMsg = i > 0 ? messages[i - 1] : null;
      const contextSnippet =
        typeof prevMsg?.content === 'string' && prevMsg.content
          ? `Context (${prevMsg.role}): ${prevMsg.content.replace(/\s+/g, ' ').slice(0, 140)}`
          : `Captured from ${platform} (${msg.role})`;

      const candidates = splitIntoCandidates(msg.content);

      for (const candidate of candidates) {
        const boundedCandidate = candidate.slice(0, 1200);
        let matchedCategory = null;
        for (const rule of RULES) {
          if (rule.patterns.some((re) => re.test(boundedCandidate))) {
            matchedCategory = rule.category;
            break;
          }
        }
        if (!matchedCategory) continue;

        const detail = boundedCandidate.slice(0, 420);
        const title = makeTitle(boundedCandidate);

        // Deduplicate by >80% word similarity within the same extraction batch
        const dupIdx = extracted.findIndex(
          (existing) =>
            existing.category === matchedCategory &&
            wordSimilarity(existing.detail, detail) > 0.8,
        );

        if (dupIdx !== -1) {
          if (detail.length > extracted[dupIdx].detail.length) {
            extracted[dupIdx].detail = detail;
            extracted[dupIdx].title = title;
          }
          continue;
        }

        extracted.push({
          id: safeId(),
          category: matchedCategory,
          title,
          detail,
          rationaleOrAvoidReason: contextSnippet,
          sourcePlatforms: platform ? [platform] : [],
          extractionSource: 'local',
          pinned: false,
          active: true,
          archived: false,
          createdAt: new Date().toISOString(),
        });
      }
    }

    return extracted;
  }
}
