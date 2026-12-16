import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KB_DIR = path.resolve(__dirname, '../../../data/knowledge_base');

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\-_. ]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

export class SupplyChainRagEngine {
  constructor(kbDir = KB_DIR) {
    this.kbDir = kbDir;
    this.chunks = [];
    this.idf = new Map();
    this.loadAndIndex();
  }

  loadAndIndex() {
    this.chunks = [];
    if (!fs.existsSync(this.kbDir)) return;

    const files = fs.readdirSync(this.kbDir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const content = fs.readFileSync(path.join(this.kbDir, file), 'utf8');
      const sections = content.split(/\n(?=##\s+)/);
      sections.forEach((sec, idx) => {
        const trimmed = sec.trim();
        if (!trimmed) return;
        const firstLine = trimmed.split('\n')[0].replace(/^#+\s*/, '').trim();
        const tokens = tokenize(trimmed);
        this.chunks.push({
          id: `${file}#${idx + 1}`,
          sourceFile: file,
          title: firstLine,
          content: trimmed,
          tokens
        });
      });
    }

    // Compute IDF weights
    const df = new Map();
    for (const chunk of this.chunks) {
      const seen = new Set(chunk.tokens);
      for (const tok of seen) {
        df.set(tok, (df.get(tok) || 0) + 1);
      }
    }
    const n = Math.max(1, this.chunks.length);
    this.idf = new Map();
    for (const [tok, count] of df.entries()) {
      this.idf.set(tok, Math.log((n + 1) / (count + 0.5)) + 1);
    }
  }

  retrieve(query, topK = 3) {
    const qTokens = tokenize(query);
    if (qTokens.length === 0) return this.chunks.slice(0, topK);

    const scored = this.chunks.map((chunk) => {
      const tf = new Map();
      for (const t of chunk.tokens) {
        tf.set(t, (tf.get(t) || 0) + 1);
      }
      let score = 0;
      for (const qt of qTokens) {
        const freq = tf.get(qt) || 0;
        if (freq > 0) {
          const weight = this.idf.get(qt) || 1;
          score += ((freq * 2.2) / (freq + 1.2 * (chunk.tokens.length / 80))) * weight;
        }
        // Boost exact SKU / supplier code matches
        if (qt.includes('-') && chunk.content.toLowerCase().includes(qt)) {
          score += 6;
        }
      }
      return { ...chunk, score: Math.round(score * 100) / 100 };
    });

    return scored
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .filter((c) => c.score > 0 || scored.length <= topK);
  }

  answerQuestion(query, liveContext = {}) {
    const matches = this.retrieve(query, 3);
    const { shortages = [], suppliers = [], externalSignals = {} } = liveContext;

    const criticalSkus = shortages.filter((s) => s.status === 'CRITICAL');
    const riskySuppliers = suppliers.filter((s) => s.riskTier !== 'LOW');

    const lines = [];
    lines.push(`**Grounded Policy & Live Telemetry Analysis for:** "${query}"`);

    if (matches.length > 0) {
      lines.push(`\n**Relevant Contract / SOP Clauses:**`);
      for (const m of matches) {
        const snippet = m.content
          .split('\n')
          .slice(1, 4)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        lines.push(`- **[${m.sourceFile} — ${m.title}]**: ${snippet}`);
      }
    }

    lines.push(`\n**Current Plant & Risk Telemetry:**`);
    lines.push(
      `- External Indices: Port Congestion ${Math.round((externalSignals.portCongestionIndex || 0) * 100)}%, Semiconductor Risk ${Math.round((externalSignals.semiconductorRiskIndex || 0) * 100)}%, Weather Storm ${Math.round((externalSignals.weatherStormSeverity || 0) * 100)}%.`
    );
    if (criticalSkus.length > 0) {
      lines.push(
        `- Critical Shortages (${criticalSkus.length}): ${criticalSkus
          .map((c) => `${c.sku} (${c.stock} units, ${c.daysOfCover}d cover)`)
          .join(', ')}.`
      );
    } else {
      lines.push('- Critical Shortages: None currently below critical threshold.');
    }
    if (riskySuppliers.length > 0) {
      lines.push(
        `- Elevated Supplier Risk: ${riskySuppliers.map((s) => `${s.name} (Score ${s.score}/100, ${s.riskTier})`).join(', ')}.`
      );
    }

    return {
      query,
      answer: lines.join('\n'),
      citations: matches.map((m) => ({
        id: m.id,
        sourceFile: m.sourceFile,
        title: m.title,
        score: m.score,
        excerpt: m.content
      }))
    };
  }
}
