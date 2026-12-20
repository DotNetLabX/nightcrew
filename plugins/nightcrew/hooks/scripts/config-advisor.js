#!/usr/bin/env node
/**
 * Nightcrew PostToolUse(Write|Edit) config-time model advisory. Async, advice-only — it NEVER blocks and
 * never changes a setting.
 *
 * WHY AN ADVISORY AND NOT A GATE. The only warning wanted is while the user is *configuring* models:
 * check whether a producer and its checker resolve to the same model, and if so say so and suggest an
 * alternate. The user can always supersede, so no runtime model gate ships, and this is the whole
 * mechanism.
 *
 * MODEL-NEUTRAL BY CONSTRUCTION. Every model fact here comes from the model presets table
 * (`lib/model-presets.json`, read through `lib/model-presets.js`): the families, the default ranking,
 * the families never suggested under the preset in force, and which families can be a checker. A seat
 * resolves to the per-agent entry when the config has one — the value as the user wrote it, since this
 * advises on the file being configured — else to
 * the preset's model for the seat where the preset names one, else to the SHIPPED FRONTMATTER read at
 * runtime from this plugin's own `agents/{name}.md`, resolved PLUGIN-relative — never from the project
 * tree: `{project}/agents/` exists in no consuming repo, so a project-relative read would fail silent
 * forever with a green test sitting over it. A pair whose two seats both come from the preset is never
 * reported: the preset's reader-pair order already seats another family at spawn. A seat's value is
 * compared by its Claude family or by its exact Codex model. Names outside the Claude table are
 * kept as written for Codex comparisons. The job checks
 * below use the same list, since a job value must be one of the families — save `codex`:
 * usable at `doneCheck` and the helper jobs (`discovery`, `audit`, `general`), either bare or as an
 * object naming its effort and optional Codex model. The launcher checks the name at start, and
 * lib/codex-entry.js owns the entry's keys and effort levels.
 * at a miner key `codex` draws a line naming nightcrew-miner's mining job table, where Codex already leads
 * the jobs that only read; at every other job `codex` draws the same outside-the-families line, and it
 * is never listed as a family.
 * The miner pair is reported only where `minerJudge` equals `minerGenerator`: under the job table the
 * judge key sets a fallback, a different model by design.
 *
 * FAMILIES NEVER SUGGESTED, AND WHY THAT IS NOT A BREACH OF IT. `NEVER_SUGGESTED` and `NOT_A_CHECKER`
 * are not permitted-model lists and not judgments about what any seat is configured to — a user may still
 * set any seat to either. The preset in force names the families this advisory never suggests (a family
 * the preset does not seat on its own), and a family the table marks as no checker is in no pair.
 *
 * NO SECOND ADVISORY. On per-agent entries only the PAIRING is reported. A producer seat may name any
 * model — policing the value would re-impose exactly what the reversal freed. One exception is
 * the `jobs`, `codex` and Speed `lists` blocks. A malformed or consent-held list entry gets a line of its own.
 * The first two blocks have closed lists of keys and values, so a typo there is worth one
 * line each. A further exception is the top-level `fullChecks` key, the path patterns the architect
 * reads to pick a plan's check level: a value that is not a list of non-blank strings draws one line.
 * A per-agent `effort` key draws one line too, saying what it does, never that it is wrong.
 *
 * A ROLE'S CODEX ENTRY (`"developer": { "model": "codex", … }`) is a seat setting, never the seat's Claude
 * model. Its `effort` draws no per-agent effort line, since a seat's effort is sent to Codex. Where
 * the model preset library reads the entry as unset — the role's row allows no
 * Codex seat, or the entry carries a key outside `model`, `effort` and `codexModel` — one line names it with
 * that reason; a well-shaped entry at a seat that allows one draws nothing, whatever model it names.
 *
 * `modelRanking` default is the table's ranking, best first. It feeds this advisory only — no checker is
 * picked from it — and it is an ORDERING default, never a list of permitted models.
 *
 * Fail silent on anything unparseable, on any path that is not the config itself, and where the presets
 * library cannot be loaded.
 */
'use strict';
const fs = require('fs');
const path = require('path');

// From hooks/scripts/ up to the plugin root — the inject-rules.js pattern.
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');

let presets = null;
try { presets = require('./lib/model-presets'); } catch { presets = null; }
let ce = null;
try { ce = require('./lib/codex-entry'); } catch { ce = null; }
const DEFAULT_RANKING = presets ? [...presets.table().ranking] : [];
// Never a checker, so never a suggested checker model.
const NOT_A_CHECKER = presets ? presets.families().filter((f) => !f.checker).map((f) => f.name) : [];
const FAMILY_RE = presets ? presets.familyPattern() : /(?!)/;

// The pairing doctrine's producer -> checker pairs (ADR-93: the verifier/critic/judge of any
// judgment artifact). Every agent against every other would report collisions nobody acts on.
const PAIRS = [
  ['architect', 'critic'],
  ['po', 'critic'],
  ['learner', 'critic'],
  ['developer', 'reviewer'],
];

// The Claude model families the presets table knows, best first.
const FAMILIES = presets ? presets.families().map((f) => f.name) : [];
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
const FAMILY_COUNT = COUNT_WORDS[FAMILIES.length] || String(FAMILIES.length);

const JOBS = [
  'discovery', 'audit', 'general', 'research', 'secondReader', 'doneCheck', 'conformanceReview',
  'minerGenerator', 'minerJudge', 'minerMechanical',
];
// The names the unknown-key line prints: the jobs this plugin itself reads. A name another plugin
// reads stays recognised above and is never listed to a user who did not ask for it.
const OWN_JOBS = ['discovery', 'audit', 'general', 'secondReader', 'doneCheck'];
const HELPER_JOBS = ['discovery', 'audit', 'general'];
const RESEARCH_TIERS = ['routine', 'highStakes'];
const CHECKER_JOBS = ['secondReader', 'doneCheck'];
const MINER_JOBS = ['minerGenerator', 'minerJudge', 'minerMechanical'];

// The family a model value reads as: a family named as a whole word (a full model id, an alias with a
// suffix), else the value itself, so an unknown name stays its own family.
function family(value) {
  const v = String(value).trim().toLowerCase();
  const m = v.match(FAMILY_RE);
  return m ? m[1] : v;
}

/**
 * The model an agent resolves to, and where it came from: the config's entry ('repo'), else the preset's
 * model for the seat ('preset'), else the shipped frontmatter default ('agent file'). The empty string is
 * unresolved.
 */
function resolveSeat(agent, cfg, preset, resolveCodex) {
  const codex = preset.seats[agent];
  if (codex) {
    const model = resolveCodex(codex.codexModel);
    if (model !== null) return { model, from: codex.source ? 'preset' : 'repo', engine: 'codex' };
  }
  const entry = cfg && cfg[agent];
  if (entry && typeof entry.model === 'string' && entry.model.trim() && !ce.readsCodex(entry.model)) {
    const model = entry.model.trim().toLowerCase();
    if (presets.resolveCodexModel(model) === null) return { model: resolveCodex(model), from: 'repo', engine: 'codex' };
    return { model, from: 'repo' };
  }
  const seat = presets.seatFor(preset.name, { role: agent });
  if (seat) return { model: seat.model.toLowerCase(), from: 'preset' };
  try {
    const text = fs.readFileSync(path.join(PLUGIN_ROOT, 'agents', `${agent}.md`), 'utf8');
    const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const fm = m ? m[1].match(/^model:\s*(\S+)\s*$/m) : null;
    return { model: fm ? fm[1].toLowerCase() : '', from: 'agent file' };
  } catch { return { model: '', from: 'agent file' }; }
}

function collisionModel(seat, codex) {
  if (!seat.model) return null;
  if (!codex) return family(seat.model);
  return seat.engine === 'codex' || !presets.familyOf(seat.model) ? seat.model.toLowerCase() : null;
}

/** The family the preset in force runs its own done check on, or null where the architect's resolved model decides. */
function presetDoneCheckFamily(preset) {
  const seat = presets.seatFor(preset.name, { job: 'doneCheck' });
  return seat ? family(seat.model) : null;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// JSON form, so a value with a line break or a quote cannot split or blur its advisory line.
const show = (v) => JSON.stringify(v);
const PREFIX = 'nightcrew-agents.json:';

// A job value is checked exactly: only a bare family name is usable, because the spawn reads any
// other spelling as unset. Returns the family, or '' when the value is not one.
function exactFamily(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return FAMILIES.includes(s) ? s : '';
}

const isCodex = (v) => ce.isCodexValue(v);
const levelsText = () => ce.LEVELS.join(', ');

// The effort is matched exactly, as codex-job.js matches it before sending it.
function checkCodexJob(key, v) {
  const entry = ce.codexEntry(v);
  if (!entry || !entry.textModel) {
    return [`${PREFIX} jobs.${key} takes a family name, codex, or {"model": "codex", "effort": "{level}", "codexModel": "{name}"} — the spawn reads it as unset.`];
  }
  if ('effort' in v && !entry.effort) {
    return [`${PREFIX} jobs.${key}.effort is ${show(v.effort)}, outside the Codex levels (${levelsText()}) — the entry's effort is not sent.`];
  }
  return [];
}

function checkJobs(jobs, developer, preset, resolveCodex) {
  const out = [];
  const valueLine = (key, v) =>
    `${PREFIX} jobs.${key} is ${show(v)}, outside the ${FAMILY_COUNT} families (${FAMILIES.join(', ')}) — the spawn reads it as unset.`;
  for (const [key, v] of Object.entries(jobs)) {
    if (!JOBS.includes(key)) {
      out.push(`${PREFIX} jobs.${key} is not a job name, so nothing reads it (the job names: ${OWN_JOBS.join(', ')}).`); // [config-advisor BR-73]
      continue;
    }
    if (key === 'research') {
      if (typeof v === 'string') {
        if (!exactFamily(v)) out.push(valueLine(key, v));
      } else if (!isObject(v) || Object.keys(v).some((t) => !RESEARCH_TIERS.includes(t))) {
        out.push(`${PREFIX} jobs.research takes a family name or an object with ${RESEARCH_TIERS.join(' and ')} — the spawn reads it as unset.`);
      } else {
        for (const [tier, tv] of Object.entries(v)) if (!exactFamily(tv)) out.push(valueLine(`research.${tier}`, tv));
      }
      continue;
    }
    if ((HELPER_JOBS.includes(key) || key === 'doneCheck') && (isCodex(v) || isObject(v))) {
      const problems = isObject(v) ? checkCodexJob(key, v) : [];
      out.push(...problems);
      if (key === 'doneCheck' && developer.engine === 'codex' && (isCodex(v) || ce.codexEntry(v)?.textModel)) {
        const model = resolveCodex(ce.modelName(v.codexModel));
        if (model && model.toLowerCase() === developer.model?.toLowerCase()) {
          out.push(`${PREFIX} jobs.doneCheck resolves to ${model}, the developer's Codex model — the done check would grade work from its own model. Your setting stands.`);
        }
      }
      continue;
    }
    if (MINER_JOBS.includes(key) && isCodex(v)) {
      out.push(`${PREFIX} jobs.${key} is ${show(v)} — Codex already leads the mining jobs that only read, by nightcrew-miner's ` +
        `mining job table (tools/stage-models.json); a miner key names a Claude family (${FAMILIES.join(', ')}) ` +
        `for the Claude jobs and fallbacks, so the spawn reads it as unset.`);
      continue;
    }
    const f = exactFamily(v);
    if (!f) { out.push(valueLine(key, v)); continue; }
    if (NOT_A_CHECKER.includes(f) && CHECKER_JOBS.includes(key)) {
      out.push(`${PREFIX} jobs.${key} is ${f}, which is not a checker — the spawn reads it as unset.`);
    } else if (key === 'doneCheck' && developer.engine !== 'codex'
      && family(developer.model) === f && f !== presetDoneCheckFamily(preset)) {
      out.push(`${PREFIX} jobs.doneCheck is ${f}, the developer's family — the done check would grade work from its own family; your setting stands.`);
    }
  }
  const judge = exactFamily(jobs.minerJudge);
  const generator = exactFamily(jobs.minerGenerator);
  if (judge && generator && judge === generator) {
    out.push(`${PREFIX} jobs.minerJudge (${judge}) equals jobs.minerGenerator (${generator}) — a mining judge ` +
      `on its producer's model is no independent check (the key sets the judge fallbacks where Codex leads, and ` +
      `the judge itself in mine-from-spec); your setting stands.`);
  }
  return out;
}

function checkCodex(codex) {
  const out = [];
  if ('timeLimitMinutes' in codex) {
    const v = codex.timeLimitMinutes;
    // JSON.parse turns an overflowing literal such as 1e309 into Infinity.
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
      out.push(`${PREFIX} codex.timeLimitMinutes is ${show(v)}, not a positive number of minutes.`);
    }
  }
  if ('effort' in codex && !ce.effortLevel(codex.effort)) {
    out.push(`${PREFIX} codex.effort is ${show(codex.effort)}, outside the Codex levels (${levelsText()}).`);
  }
  return out;
}

// An empty array is a deliberate "none", so it counts as a list.
const isPatternList = (v) => Array.isArray(v) && v.every((p) => typeof p === 'string' && /\S/.test(p));

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    if (!presets || !ce) return process.exit(0);
    const data = JSON.parse(input || '{}');
    if (!/^(Write|Edit)$/.test(data.tool_name || '')) return process.exit(0);

    const ti = data.tool_input || {};
    const fp = String(ti.file_path || ti.path || '').replace(/\\/g, '/');
    if (!/(^|\/)\.claude\/nightcrew-agents\.json$/.test(fp)) return process.exit(0);

    const root = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
    const abs = path.isAbsolute(fp) ? fp : path.join(root, fp);
    const cfg = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const resolved = presets.resolvePreset({ config: cfg, env: process.env });
    const preset = { name: resolved.preset, seats: resolved.seats };
    let account;
    const resolveCodex = (name) => {
      account ??= presets.codexAccount();
      if (!name || name === 'codex') return account.codexDefault || '';
      return presets.resolveCodexModel(name, account.codexModels);
    };
    const developer = resolveSeat('developer', cfg, preset, resolveCodex);
    const NEVER_SUGGESTED = presets.neverSuggested(preset.name);
    const neverText = NEVER_SUGGESTED.join(', ');
    const notCheckerText = NOT_A_CHECKER.join(', ');

    const ranking = Array.isArray(cfg.modelRanking) && cfg.modelRanking.length
      ? cfg.modelRanking.map((r) => String(r).trim().toLowerCase())
      : DEFAULT_RANKING;

    const out = [];
    for (const [producer, checker] of PAIRS) {
      const ps = producer === 'developer' ? developer : resolveSeat(producer, cfg, preset, resolveCodex);
      const cs = resolveSeat(checker, cfg, preset, resolveCodex);
      const codex = ps.engine === 'codex' || cs.engine === 'codex';
      const pf = collisionModel(ps, codex);
      if (!pf || pf !== collisionModel(cs, codex)) continue;
      if (ps.from === 'preset' && cs.from === 'preset') continue;
      // The LAST eligible entry — the cheapest. A suggestion only: the reader-pair list picks every
      // checker at spawn and never reads the ranking (`agents-workflow.md` § Critic rounds).
      const eligible = ranking.filter((r) => {
        const f = family(r);
        if (!f || f === pf || NEVER_SUGGESTED.includes(f) || NOT_A_CHECKER.includes(f)) return false;
        if (r !== 'codex' && presets.resolveCodexModel(r) !== null) return true;
        const model = resolveCodex(r);
        return Boolean(model && model.toLowerCase() !== pf);
      });
      const alternate = eligible.length ? eligible[eligible.length - 1] : '';
      out.push(alternate
        ? `nightcrew-agents.json: ${checker} and ${producer} both resolve to ${pf} — at spawn time the ` +
          `reader-pair list puts a main reader from another family in the seat. Suggested from modelRanking ` +
          `(${ranking.join(' > ')} order): to make it explicit set ${checker} to ${alternate}; or keep it — ` +
          `your setting stands and the seat substitutes.`
        // The ranking is advisory. The spawn-time pairing rule still runs without a suggestion.
        : `nightcrew-agents.json: ${checker} and ${producer} both resolve to ${pf}, and the ` +
          `${ranking.join(' > ')} order leaves no eligible alternate once ${pf}, ${neverText} and ` +
          `${notCheckerText} are removed (${neverText} is never suggested — it stays the user's ` +
          `choice — and ${notCheckerText} is not a checker). The seat still pairs: at spawn time the ` +
          `reader-pair list puts a main reader from another family in the seat. For a suggestion here, ` +
          `add another family to modelRanking.`
      );
    }
    for (const i of resolved.ignored) {
      if (i.key.startsWith('lists.')) out.push(`${PREFIX} ${show(i.key)} is ${show(i.value)} — ${i.why}.`);
      else if (i.why) out.push(`${PREFIX} ${i.key} is a Codex entry, but ${i.why} — the ${i.key} runs on the model it has without it.`);
    }
    if (isObject(cfg.jobs)) out.push(...checkJobs(cfg.jobs, developer, preset, resolveCodex));
    if (isObject(cfg.codex)) out.push(...checkCodex(cfg.codex));
    // `in` throws on a scalar config, which would silence the collision lines already gathered.
    if (isObject(cfg) && 'fullChecks' in cfg && !isPatternList(cfg.fullChecks)) {
      out.push(`${PREFIX} fullChecks is ${show(cfg.fullChecks)}, not a list of path patterns — the architect reads it as unset.`);
    }
    const perAgentEffort = Object.entries(cfg)
      .some(([key, v]) => !['jobs', 'codex', 'fullChecks'].includes(key) && isObject(v) && 'effort' in v && !ce.readsCodex(v.model));
    if (perAgentEffort) {
      out.push(`${PREFIX} a per-agent effort value is a line in the dispatch prompt only — it is never ` +
        `passed as the Agent tool's per-spawn effort; an agent's baseline effort is its agent file's ` +
        `effort, or at the critic and reviewer seats the effort-by-model table's value; an explicit ` +
        `per-spawn effort takes precedence.`);
    }
    if (out.length) process.stdout.write(JSON.stringify({ systemMessage: out.join('\n') }));
  } catch { /* fail silent — advice must never wedge a config edit */ }
  process.exit(0);
});
