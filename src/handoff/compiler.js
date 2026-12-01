// src/handoff/compiler.js — Platform-tailored Zero-Amnesia Handoff Packet compiler

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function groupByCategory(nodes = []) {
  const groups = {
    failed_approach: [],
    decision: [],
    fact: [],
    open_task: [],
  };
  if (!Array.isArray(nodes)) return groups;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (node.active === false || node.archived) continue;
    if (Object.hasOwn(groups, node.category)) {
      groups[node.category].push(node);
    }
  }
  return groups;
}

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export class HandoffCompiler {
  /**
   * Compile active memory nodes into a platform-optimized handoff packet.
   *
   * @param {Array<object>} memoryNodes
   * @param {'claude-web'|'claude'|'chatgpt-web'|'chatgpt'|'gemini-web'|'gemini'|'universal'} target
   * @param {string} [threadTitle='Continuum Session']
   * @param {Array<object>} [threads=[]] Optional threads for exact raw token comparison
   * @returns {{ packet: string, stats: { rawTokens: number, compressedTokens: number, savingsPercent: number } }}
   */
  compile(memoryNodes = [], target = 'universal', threadTitle = 'Continuum Session', threads = []) {
    const groups = groupByCategory(memoryNodes);
    const normalizedTarget = String(target || 'universal').toLowerCase();

    let packet = '';

    if (normalizedTarget === 'claude-web' || normalizedTarget === 'claude') {
      packet = this._compileClaudeXml(groups, threadTitle);
    } else if (normalizedTarget === 'chatgpt-web' || normalizedTarget === 'chatgpt') {
      packet = this._compileMarkdown(groups, threadTitle, 'ChatGPT');
    } else if (normalizedTarget === 'gemini-web' || normalizedTarget === 'gemini') {
      packet = this._compileMarkdown(groups, threadTitle, 'Gemini');
    } else {
      packet = this._compileUniversal(groups, threadTitle);
    }

    const compressedTokens = estimateTokens(packet);
    let rawTokens = 0;
    if (Array.isArray(threads) && threads.length > 0) {
      rawTokens = threads.reduce((sum, t) => {
        if (typeof t.rawTokenEstimate === 'number') return sum + t.rawTokenEstimate;
        if (typeof t.tokenEstimate === 'number') return sum + t.tokenEstimate;
        const msgChars = (t.messages || []).reduce((mSum, m) => mSum + (m.content?.length || 0), 0);
        return sum + Math.ceil(msgChars / 4);
      }, 0);
    }
    if (rawTokens === 0) {
      const nodeChars = memoryNodes.reduce(
        (s, n) => s + (n.title?.length || 0) + (n.detail?.length || 0) + (n.rationaleOrAvoidReason?.length || 0),
        0,
      );
      rawTokens = Math.ceil((nodeChars / 4) * 3);
    }

    const savingsPercent =
      rawTokens > 0 ? Math.max(0, Math.round(((rawTokens - compressedTokens) / rawTokens) * 100)) : 0;

    return {
      packet,
      stats: {
        rawTokens,
        compressedTokens,
        savingsPercent,
      },
    };
  }

  _compileClaudeXml(groups, threadTitle) {
    const lines = [];
    lines.push(`<context project="${escapeXml(threadTitle)}">`);
    lines.push('  <critical_guardrails title="DO NOT REPEAT THESE FAILED APPROACHES">');
    for (const n of groups.failed_approach) {
      lines.push(`    <failed_approach title="${escapeXml(n.title)}">`);
      lines.push(`      <detail>${escapeXml(n.detail)}</detail>`);
      if (n.rationaleOrAvoidReason) {
        lines.push(`      <avoid_reason>${escapeXml(n.rationaleOrAvoidReason)}</avoid_reason>`);
      }
      lines.push('    </failed_approach>');
    }
    lines.push('  </critical_guardrails>');

    lines.push('  <locked_decisions>');
    for (const n of groups.decision) {
      lines.push(`    <decision title="${escapeXml(n.title)}">`);
      lines.push(`      <detail>${escapeXml(n.detail)}</detail>`);
      if (n.rationaleOrAvoidReason) {
        lines.push(`      <rationale>${escapeXml(n.rationaleOrAvoidReason)}</rationale>`);
      }
      lines.push('    </decision>');
    }
    lines.push('  </locked_decisions>');

    lines.push('  <verified_facts>');
    for (const n of groups.fact) {
      lines.push(`    <fact title="${escapeXml(n.title)}">`);
      lines.push(`      <detail>${escapeXml(n.detail)}</detail>`);
      lines.push('    </fact>');
    }
    lines.push('  </verified_facts>');

    lines.push('  <open_tasks>');
    for (const n of groups.open_task) {
      lines.push(`    <task title="${escapeXml(n.title)}">`);
      lines.push(`      <detail>${escapeXml(n.detail)}</detail>`);
      lines.push('    </task>');
    }
    lines.push('  </open_tasks>');
    lines.push('</context>');
    return lines.join('\n');
  }

  _compileMarkdown(groups, threadTitle, targetName) {
    const lines = [];
    lines.push(`# Handoff Context (${targetName}): ${threadTitle}`);
    lines.push('');
    lines.push('## CRITICAL: Failed Approaches — DO NOT REPEAT');
    if (groups.failed_approach.length === 0) {
      lines.push('- None recorded.');
    } else {
      for (const n of groups.failed_approach) {
        const reason = n.rationaleOrAvoidReason ? ` — *Avoid because: ${n.rationaleOrAvoidReason}*` : '';
        lines.push(`- **${n.title}**: ${n.detail}${reason}`);
      }
    }

    lines.push('');
    lines.push('## Locked Decisions — Honor These');
    if (groups.decision.length === 0) {
      lines.push('- None recorded.');
    } else {
      for (const n of groups.decision) {
        const reason = n.rationaleOrAvoidReason ? ` *(${n.rationaleOrAvoidReason})*` : '';
        lines.push(`- **${n.title}**: ${n.detail}${reason}`);
      }
    }

    lines.push('');
    lines.push('## Verified Facts');
    if (groups.fact.length === 0) {
      lines.push('- None recorded.');
    } else {
      for (const n of groups.fact) {
        lines.push(`- **${n.title}**: ${n.detail}`);
      }
    }

    lines.push('');
    lines.push('## Open Tasks');
    if (groups.open_task.length === 0) {
      lines.push('- None recorded.');
    } else {
      for (const n of groups.open_task) {
        lines.push(`- [ ] **${n.title}**: ${n.detail}`);
      }
    }

    lines.push('');
    lines.push('Continue seamlessly from these guardrails and decisions without revisiting failed paths.');
    return lines.join('\n');
  }

  _compileUniversal(groups, threadTitle) {
    const lines = [];
    lines.push(`CONTINUUM HANDOFF: ${threadTitle}`);
    lines.push('='.repeat(48));

    const writeSection = (header, list, includeAvoid = false) => {
      lines.push(`\n[${header}]`);
      if (list.length === 0) {
        lines.push('- None');
        return;
      }
      for (const n of list) {
        const suffix = includeAvoid && n.rationaleOrAvoidReason ? ` | Avoid: ${n.rationaleOrAvoidReason}` : '';
        lines.push(`- ${n.title}: ${n.detail}${suffix}`);
      }
    };

    writeSection('DO NOT REPEAT — FAILED APPROACHES', groups.failed_approach, true);
    writeSection('LOCKED DECISIONS', groups.decision);
    writeSection('VERIFIED FACTS', groups.fact);
    writeSection('OPEN TASKS', groups.open_task);

    return lines.join('\n');
  }
}
