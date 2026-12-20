'use strict';
/**
 * The model presets: which model and effort every agent and job a session starts runs on.
 *
 * ONE HOME. `model-presets.json` beside this file holds every model choice the core makes; every hook and
 * script reads it through this module, and `rules/on-demand/pipeline-guardrails.md` § Model presets shows it
 * to readers, held equal by a test. A model family name written anywhere else in the core's shipped text or
 * code fails the name lint.
 *
 * THE PRESET IN FORCE is the repo's `modelPreset` (`.claude/nightcrew-agents.json`), else the profile's
 * (`{CLAUDE_CONFIG_DIR, else ~/.claude}/nightcrew/profile.json`), else unset, which runs `speed`. A repo
 * may always lower to `standard`; a repo value that would spend a family only a consenting preset uses —
 * a `modelPreset`, a `jobs` or `lists` entry, or a per-agent `model` — applies only where the profile's own preset uses
 * that family, because a committed setting is no consent of another account. Each ignored value is reported.
 *
 * A ROLE'S CODEX ENTRY (`"developer": { "model": "codex", … }`) is never a Claude model: it is kept out of
 * `agents` whole, so every reader of `agents` sees the role as it is without it and its Claude spawn takes the
 * model and effort it would have had. Where the role's row in the seat table allows a Codex seat and the entry
 * has the Codex entry's shape (lib/codex-entry.js), it comes back in `seats` as the role's seat setting; any
 * other joins `ignored` with its reason.
 *
 * CODEX FAMILIES. Resolve them when a caller uses a model, against the account's list at that point.
 * The preset itself retains the names as configured.
 *
 * LOCKED WRITES. Every script writer of the profile file and of `.claude/nightcrew-agents.json` goes through
 * `writeProfile` or `updateRepoConfig`: a lock file beside the target, a re-read, only the change applied,
 * a temp file renamed into place. The lock (lib/file-lock.js) is each write's own, and a writer removes only its
 * own. A lock whose writer has died is taken over (one naming no writer, once older than STALE_MS); a lock held past WAIT_MS refuses the write
 * rather than waiting on.
 *
 * FAIL SOFT ON READ. A missing, unreadable or malformed profile or repo file, or an unknown preset name,
 * reads as unset.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const codexEntry = require('./codex-entry');
const fileLock = require('./file-lock');
const { commandBase, commandPrefix, isPluginAgent } = require('./plugin-names');

const TABLE = JSON.parse(fs.readFileSync(path.join(__dirname, 'model-presets.json'), 'utf8'));
const DEFAULT_PRESET = 'speed';
const CONSENT_BASELINE = 'standard';
const AS_TODAY = 'as today';
const SENTINELS = new Set(['as today', 'ask me']);
const HELPER_JOBS = ['discovery', 'audit', 'general'];
const REPO_JOBS = ['secondReader', 'discovery', 'audit', 'general', 'doneCheck'];
const CONFIG_REL = path.join('.claude', 'nightcrew-agents.json');
const PROFILE_REL = path.join('nightcrew', 'profile.json');
const STALE_MS = 10_000;
const WAIT_MS = 8_000;
const POLL_MS = 25;

const presetOf = (name) => TABLE.presets[name] || TABLE.presets[DEFAULT_PRESET];
const objectOr = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function table() { return TABLE; }
function families() { return TABLE.families.map((f) => ({ ...f })); }
function presetNames() { return Object.keys(TABLE.presets); }

let familyRe = null;
/** The pattern of a family named as a whole word, built from the table's families. */
function familyPattern() {
  if (!familyRe) familyRe = new RegExp(`\\b(${TABLE.families.map((f) => f.name).join('|')})\\b`);
  return familyRe;
}

/** The family a model value names as a whole word — a full model id, or an alias with a suffix — else null. */
function familyOf(value) {
  if (typeof value !== 'string') return null;
  const m = value.trim().toLowerCase().match(familyPattern());
  return m ? m[1] : null;
}

/** A preset name as written, or null where it is not one the table knows. */
function presetName(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  return Object.hasOwn(TABLE.presets, v) ? v : null;
}

const display = (family) => family.charAt(0).toUpperCase() + family.slice(1);

function pairsFor(preset) { return presetOf(preset).pairs.map((p) => [...p]); }

/** The preset's Claude family a pair lacks, or null where none is left. Codex is never added. */
function thirdReaderFor(preset, pair) {
  const have = new Set(pair.map((r) => String(r).toLowerCase()));
  return presetOf(preset).claudeFamilies.find((f) => !have.has(f)) || null;
}

/**
 * A row-3 reader token read under a preset: each family the preset does not use is substituted in place;
 * a reader that would repeat a family takes the preset's Claude family the pair still lacks, and is dropped
 * where none is left. The sentinels, and text that is no pair, pass through unchanged.
 */
function pairToken(preset, token) {
  if (typeof token !== 'string' || SENTINELS.has(token.trim())) return token;
  const readers = token.split('+').map((r) => r.trim().toLowerCase());
  if (readers.some((r) => !r)) return token;
  const sub = presetOf(preset).substitute;
  const out = [];
  for (const r of readers) {
    const want = Object.hasOwn(sub, r) ? sub[r] : r;
    if (!out.includes(want)) { out.push(want); continue; }
    const lacking = presetOf(preset).claudeFamilies.find((f) => !out.includes(f));
    if (lacking) out.push(lacking);
  }
  return out.map(display).join(' + ');
}

const seatValue = (v) => (v && typeof v === 'object' && typeof v.model === 'string' && v.model !== AS_TODAY ? { model: v.model, effort: v.effort ?? null } : null);

/** The table's role for an agent type: a core agent's name, a helper type, another nightcrew plugin's agent. */
function roleOf(preset, agentType) {
  if (typeof agentType !== 'string' || !agentType) return null;
  const p = presetOf(preset);
  const bare = agentType.startsWith(commandPrefix) ? agentType.slice(commandPrefix.length) : agentType;
  if (Object.hasOwn(p.authors, bare)) return { kind: 'authors', key: bare };
  if (Object.hasOwn(p.readers, bare)) return { kind: 'readers', key: bare };
  if (Object.hasOwn(p.types, agentType)) return { kind: 'types', key: agentType };
  if (isPluginAgent(agentType)) return { kind: 'otherAgents' };
  return null;
}

/**
 * The model and effort a seat runs on under a preset, or null where today's rule decides (the agent file,
 * the spawn, the architect's resolved model for the done check). `job` names a helper job, `secondReader`
 * (with `primary`, the main reader's model) or `doneCheck`; else `role` or `seat`, else `agentType`.
 */
function seatFor(preset, { agentType, role, seat, job, primary } = {}) {
  const p = presetOf(preset);
  if (job) {
    if (job === 'secondReader') {
      const model = p.secondReader.besidePrimary[familyOf(primary) || String(primary || '').toLowerCase()] || p.secondReader.default;
      return { model, effort: effortFor(preset, model, { seat: true }) };
    }
    if (HELPER_JOBS.includes(job) || job === 'doneCheck') return seatValue(p.jobs[job]);
    return null;
  }
  const named = role || seat;
  const r = named ? roleOf(preset, named) : roleOf(preset, agentType);
  if (!r) return null;
  return seatValue(r.kind === 'otherAgents' ? p.otherAgents : p[r.kind][r.key]);
}

/** The Claude fallback a helper job on Codex falls back to. */
function codexFallbackFor(preset, job) {
  const j = presetOf(preset).jobs[job];
  return j && j.codexFallback ? { ...j.codexFallback } : null;
}

/** The effort for a model family under a preset; Standard's applies at the reader seats only. */
function effortFor(preset, family, { seat = false } = {}) {
  const e = presetOf(preset).effort;
  if (e.scope === 'reader seats' && !seat) return null;
  return Object.hasOwn(e.byFamily, family) ? e.byFamily[family] : null;
}

/** How the presets know an agent type — `authors`, `readers`, `types` or `otherAgents` — or null for a type they do not cover. */
function agentRole(agentType) {
  const r = roleOf(DEFAULT_PRESET, agentType);
  return r ? r.kind : null;
}

/** The family whose reader-seat effort a gear's reader-effort setting replaces under a preset, or null. */
function gearEffortFamily(preset) { return presetOf(preset).gearEffortFamily || null; }

function neverSuggested(preset) { return [...presetOf(preset).neverSuggested]; }
/** The author whose row answers a caller that names no role: the planners' row. */
const NO_ROLE_AUTHOR = 'architect';

/**
 * The model and effort an author role runs on under a gear's `preset` token (rows 8 and 9): the role's own
 * row, else the preset's top-level `authorModel` for an `as today` row, else null. A role that is no author
 * is null. With no role it answers for the planners, never null: a campaign plugin published apart from
 * this core may still call it so and read the one model off the answer.
 */
function authorModel(preset, role) {
  const p = presetOf(preset);
  const r = role === undefined || role === null ? NO_ROLE_AUTHOR : role;
  if (!Object.hasOwn(p.authors, r)) return null;
  const own = seatValue(p.authors[r]);
  if (own) return own;
  return p.authorModel ? { ...p.authorModel } : null;
}

/** The family a code review's first reader takes where the preset's reader family is refused and Codex is absent, or null. */
function refusedReaderFor(preset) { return presetOf(preset).refusedReader || null; }
function consentPresets() { return presetNames().filter((n) => presetOf(n).claudeFamilies.some((f) => !presetOf(CONSENT_BASELINE).claudeFamilies.includes(f))); }

const CODEX = 'codex';
const CODEX_FAMILIES = new Set(TABLE.codexFamilies);
const VERSIONED_CODEX = /^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/i;
const codexFamilyName = (model) => typeof model === 'string' && CODEX_FAMILIES.has(model.toLowerCase());
const codexModelKey = (model) => model?.toLowerCase() ?? null;
const readerFamily = (model) => familyOf(model) || CODEX;
const readerSlot = ({ model, effort }) => {
  const family = readerFamily(model);
  return { engine: family === CODEX ? CODEX : 'claude', model, effort, family };
};

function codexAccount(env = process.env) {
  const home = codexEntry.testSeam('NIGHTCREW_CODEX_ACCOUNT_HOME', env) || env.CODEX_HOME || path.join(os.homedir(), '.codex');
  const cache = readJsonObject(path.join(home, 'models_cache.json'));
  const codexModels = Array.isArray(cache.models)
    ? cache.models.filter((m) => m?.visibility === 'list' && codexEntry.modelName(m.slug)).map((m) => m.slug)
    : [];
  let codexDefault = null;
  try {
    const text = fs.readFileSync(path.join(home, 'config.toml'), 'utf8');
    const root = text.split(/^[ \t]*\[/m)[0];
    const model = root.match(/^[ \t]*model[ \t]*=[ \t]*(["'])([^"'\r\n]+)\1[ \t]*(?:#.*)?\r?$/m);
    codexDefault = codexEntry.modelName(model?.[2]);
  } catch { /* account configuration is optional */ }
  return { codexModels: codexModels.length ? codexModels : undefined, codexDefault };
}

function compareVersions(left, right) {
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

function resolveCodexModel(model, codexModels) {
  if (!codexFamilyName(model)) return model;
  const family = model.toLowerCase();
  let newest = null;
  let version = [];
  for (const slug of codexModels || []) {
    const match = VERSIONED_CODEX.exec(slug);
    if (match?.[2].toLowerCase() !== family) continue;
    const candidate = match[1].split('.').map(Number);
    if (newest === null || compareVersions(candidate, version) > 0) {
      newest = slug;
      version = candidate;
    }
  }
  return newest;
}

function codexAuthorMatches(model, author, { codexModels, codexDefault } = {}) {
  if (codexEntry.readsCodex(author)) return true;
  const reader = codexEntry.readsCodex(model) ? codexDefault : model;
  const resolved = resolveCodexModel(reader, codexModels);
  if (!resolved || codexEntry.readsCodex(resolved)) return true;
  const namedAuthor = resolveCodexModel(author, codexModels);
  const identity = codexModelKey(resolved);
  return namedAuthor === null
    ? VERSIONED_CODEX.exec(identity)?.[2] === codexModelKey(author)
    : identity === codexModelKey(namedAuthor);
}

function codexListEntry(list, model, codexModels) {
  const resolvedMatch = list.find((entry) => resolveCodexModel(entry.model, codexModels) === model);
  if (resolvedMatch) return resolvedMatch;
  const family = VERSIONED_CODEX.exec(model)?.[2].toLowerCase();
  return CODEX_FAMILIES.has(family) ? list.find((entry) => entry.model.toLowerCase() === family) : undefined;
}

function eligibleCodex(entry, codexModels) {
  if (readerFamily(entry.model) !== CODEX) return false;
  const model = resolveCodexModel(entry.model, codexModels);
  return model !== null && (model === CODEX || !codexModels || codexModels.includes(model));
}

function readersFor(resolved, job, {
  authors = [], codex = 'available', codexModels, codexDefault, dropped = [], pick = [], count = 2, authorFill = true,
} = {}) {
  const { preset } = resolved;
  let list = resolved.lists?.[job];
  if (job === 'review' && codex === 'absent' && list?.length && list.every((entry) => readerFamily(entry.model) === CODEX)) {
    list = presetOf(preset).lists?.review;
  }
  const resolve = (model) => resolveCodexModel(model, codexModels);
  const authorFamilies = new Set(authors.map(readerFamily));
  const account = { codexModels, codexDefault };
  const codexAuthors = authors.filter((model) => readerFamily(model) === CODEX).map((model) => resolve(model) ?? model);
  const unresolvedAuthors = codexAuthors.filter(codexFamilyName);
  const matches = (slot, model) => codexAuthorMatches(slot.model, model, account);
  const authorMatch = (slot) => slot.family === CODEX
    ? codexAuthors.some((model) => matches(slot, model))
    : authorFamilies.has(slot.family);
  const unknownCodex = codexAuthors.some(codexEntry.readsCodex)
    || (!codexDefault && codexAuthors.some((model) => !codexFamilyName(model))
      && (!list || list.some((entry) => entry.model === CODEX)));
  const allowed = (slot) => !dropped.includes(slot.family)
    && (slot.family !== CODEX || (codex !== 'absent' && !unknownCodex
      && !unresolvedAuthors.some((model) => matches(slot, model))));
  const legacySlot = (model) => readerSlot({ model, effort: effortFor(preset, readerFamily(model), { seat: true }) });

  if (!resolved.lists) {
    const pair = (job === 'review' ? pairsFor(preset) : []).map((models) => models.map(legacySlot))
      .find((slots) => slots.every(allowed) && !authorMatch(slots[0]));
    return { slots: pair?.slice(0, count) || [], authorLeads: false };
  }

  const entries = list || [];
  const candidates = entries.map((entry) => ({ ...entry, model: resolve(entry.model) }))
    .filter((entry) => entry.model !== null).map(readerSlot).filter((slot) => allowed(slot)
    && (slot.family !== CODEX || eligibleCodex(slot, codexModels)));
  const independent = candidates.filter((slot) => !authorMatch(slot));
  const slots = [];
  const deferred = [];
  const canAdd = (slot) => slots.length < count && !slots.some((seated) => seated.family === slot.family);
  for (const [index, requested] of pick.entries()) {
    const model = resolve(requested);
    if (model === null) continue;
    const family = readerFamily(model);
    const entry = family === CODEX ? codexListEntry(entries, model, codexModels)
      : entries.find((item) => item.model === model || item.model === family);
    const slot = model === CODEX
      ? independent.find((entry) => entry.family === CODEX) || legacySlot(CODEX)
      : readerSlot({ model, effort: entry?.effort ?? null });
    if (!allowed(slot) || (slot.model === CODEX && !codexDefault && authorFamilies.has(CODEX)) || !canAdd(slot)) continue;
    if (slots.length === 0 && index > 0 && authorMatch(slot)) {
      deferred.push(slot);
      continue;
    }
    slots.push(slot);
  }
  for (const slot of independent) {
    if (canAdd(slot)) slots.push(slot);
  }
  const authorSlots = authorFill ? [...deferred, ...candidates.filter(authorMatch)] : deferred;
  const authorLeads = authorFill && slots.length === 0 && authorSlots.length > 0 && count > 0;
  if (slots.length || authorFill) {
    for (const slot of authorSlots) {
      if (canAdd(slot)) slots.push(slot);
    }
  }
  return { slots, authorLeads };
}

function frontmatterModel(file) {
  try {
    const m = fs.readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const fm = m ? m[1].match(/^model:\s*(\S+)\s*$/m) : null;
    return fm ? fm[1] : null;
  } catch { return null; }
}

/**
 * The default preset's model a refused start is retried on, named outright: a helper type's from the table,
 * a nightcrew agent's from its agent file. Null for any other type.
 */
function standardModelFor(agentType, { root = null, env = process.env } = {}) {
  if (typeof agentType !== 'string' || !agentType) return null;
  if (Object.hasOwn(TABLE.standardRetry, agentType)) return TABLE.standardRetry[agentType];
  const colon = agentType.indexOf(':');
  const plugin = colon >= 0 ? agentType.slice(0, colon) : commandBase;
  const agent = colon >= 0 ? agentType.slice(colon + 1) : agentType;
  if (!isPluginAgent(`${plugin}:${agent}`) || !agent) return null;
  const { findAgent } = require('./plugin-root');
  const found = findAgent(agent, { plugin, root, env });
  return found ? frontmatterModel(found.file) : null;
}

// ── plain words ──────────────────────────────────────────────────────────────
const listText = (items) => (items.length ? items.map(display).join(', ') : 'none');
function seatText(value, asToday) {
  const seat = seatValue(value);
  if (!seat) return asToday;
  return seat.effort ? `${display(seat.model)} at ${seat.effort}` : display(seat.model);
}

const GEAR_AUTHORS = ['po', 'architect', 'developer', 'team-lead'];
const ROLE_WORDS = { po: 'PO', 'team-lead': 'team lead' };
const roleWords = (role) => ROLE_WORDS[role] || role;
const andList = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** One text per distinct value, each naming the roles that share it, in first-seen order; one shared value stands alone. */
function perRoleText(roles, textOf) {
  const groups = new Map();
  for (const role of roles) {
    const text = textOf(role);
    if (!groups.has(text)) groups.set(text, []);
    groups.get(text).push(roleWords(role));
  }
  if (groups.size === 1) return [...groups.keys()][0];
  return [...groups].map(([text, names]) => `${text} for ${andList(names)}`).join('; ');
}

const AUTHOR_LABELS = { architect: 'Architect', po: 'PO', developer: 'Developer', solo: 'Solo', 'team-lead': 'Team lead', learner: 'Learner' };
const seatRow = (setting, value, row) => ({ setting, value, need: row.need, why: row.why });

/**
 * What a preset runs, one row per setting, in plain words built from the table: `{ setting, value }`, and
 * on a seat's row its `need` (1–10, how much a better model changes the result) and `why`. The command's
 * `show` prints these rows, and the rule section's table holds the same rows for each preset.
 */
function describeRows(preset) {
  const p = presetOf(preset);
  const lists = p.lists;
  const effortList = Object.entries(p.effort.byFamily).map(([f, e]) => `${display(f)} ${e}`).join(', ');
  const late = p.fallback.late;
  const heldBack = late.neverSpend.length ? ` (${listText(late.neverSpend)})` : '';
  const neverFresh = late.neverSpend.length ? `, never ${listText(late.neverSpend)}` : '';
  const authorGear = perRoleText(GEAR_AUTHORS, (role) => {
    const a = authorModel(preset, role);
    return a ? `${display(a.model)}, ${a.effort}` : "the agent file's model and effort";
  });
  const refused = refusedReaderFor(preset);
  return [
    ...Object.entries(p.authors).map(([role, row]) => {
      const seat = p.seats?.[role];
      const value = seat ? `Codex (${seat.codexModel}) at ${seat.effort} where its seat is open`
        : seatText(row, "the agent file's model and effort");
      return seatRow(AUTHOR_LABELS[role] || role, value, row);
    }),
    ...Object.entries(p.readers).map(([role, row]) => seatRow(`${display(role)}, where the spawn names no model`, seatText(row, "the agent file's model"), row)),
    seatRow('Second reader', lists ? 'the second resolved review slot' : `${display(p.secondReader.default)}, or ${Object.entries(p.secondReader.besidePrimary).map(([k, v]) => `${display(v)} beside a ${display(k)} primary`).join(', ')}`, p.secondReader),
    { setting: 'Refused-start reader: a code review\'s first reader when its reader family is refused and Codex is absent', value: refused ? display(refused) : 'none' },
    ...HELPER_JOBS.map((j) => seatRow(`Helper job ${j}`, lists ? `the first resolved ${j} slot` : seatText(p.jobs[j], 'today'), p.jobs[j])),
    { setting: 'Claude fallback of a helper job on Codex', value: HELPER_JOBS.map((j) => `${j} ${seatText(p.jobs[j].codexFallback, 'today')}`).join('; ') },
    ...Object.entries(p.types).map(([type, row]) => seatRow(`Helper type ${type}`, seatText(row, "Claude Code's own default"), row)),
    { setting: "Other nightcrew plugins' agents", value: seatText(p.otherAgents, "the agent file's model and effort") },
    seatRow('Done check', lists ? "Codex where the doneCheck list's first slot is Codex, else the architect's resolved model"
      : seatText(p.jobs.doneCheck, "the architect's resolved model"), p.jobs.doneCheck),
    { setting: 'Effort by model', value: `${effortList} (${p.effort.scope})` },
    { setting: 'Lowest effort on the light lane', value: p.lightLaneFloor },
    { setting: 'Reader pairs, in order', value: lists ? 'the resolved review list' : p.pairs.map((pair) => pair.map(display).join(' + ')).join('; ') },
    ...Object.keys(presetOf(DEFAULT_PRESET).lists).map((job) => ({
      setting: `Job list: ${job}`,
      value: lists?.[job]?.map(({ model, effort }) => `${familyOf(model) ? display(model) : model} at ${effort}`).join('; ') ?? '—',
    })),
    { setting: 'Third reader under a gear that adds one', value: lists ? 'the third resolved review slot' : `the family the pair lacks among ${listText(p.claudeFamilies)}; none where none is left` },
    { setting: 'Gear reader tokens', value: `${Object.entries(p.substitute).map(([from, to]) => `${display(from)} reads as ${display(to)}`).join(', ')}; a repeat takes the family the pair lacks, or is dropped` },
    { setting: 'After an early Codex drop', value: lists ? 'resolve the review again with Codex dropped' : `the next eligible pair from pair ${p.fallback.early.freshFrom} on` },
    { setting: 'After a late Codex drop', value: lists ? 'resolve the review again with Codex dropped' : `promote the second reader unless its model matches a writer${heldBack ? ` or its family is held back${heldBack}` : ''}; else a fresh main from pair ${late.freshFrom} on${neverFresh}` },
    { setting: 'Author model and effort under a gear (rows 8 and 9)', value: authorGear },
    { setting: 'Never suggested by the config advisor', value: listText(p.neverSuggested) },
  ];
}

// ── the profile and the repo ─────────────────────────────────────────────────
function profileDir(env = process.env) {
  return (env && env.CLAUDE_CONFIG_DIR) || path.join(os.homedir(), '.claude');
}
const profileFile = (env) => path.join(profileDir(env), PROFILE_REL);

function parseProfile(text) {
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function readJsonObject(file, parse = JSON.parse) {
  try { return objectOr(parse(fs.readFileSync(file, 'utf8'))) || {}; } catch { return {}; }
}

function readProfile(env = process.env) { return readJsonObject(profileFile(env), parseProfile); }

/**
 * The preset in force, its source, the repo values the consent guard ignored, the guarded repo jobs and
 * agents, and the roles' Codex seat settings. `config`, where given, is the repo's config already read (a campaign's, as committed at its pin).
 */
function resolvePreset({ root, env = process.env, config: given } = {}) {
  const profilePreset = presetName(readProfile(env).modelPreset);
  const config = given !== undefined ? objectOr(given) || {} : root ? readJsonObject(path.join(root, CONFIG_REL)) : {};
  const repoPreset = presetName(config.modelPreset);
  const consent = consentPresets();
  const ignored = [];
  let preset;
  let source;
  if (repoPreset && (!consent.includes(repoPreset) || repoPreset === profilePreset)) {
    preset = repoPreset; source = 'repo';
  } else {
    if (repoPreset) ignored.push({ key: 'modelPreset', value: config.modelPreset });
    preset = profilePreset || DEFAULT_PRESET;
    source = profilePreset ? 'profile' : 'unset';
  }
  const allowed = new Set(presetOf(profilePreset || CONSENT_BASELINE).claudeFamilies.concat(presetOf(CONSENT_BASELINE).claudeFamilies));
  const guarded = (family) => family !== null && !allowed.has(family) && TABLE.families.some((f) => f.name === family)
    && consent.some((n) => presetOf(n).claudeFamilies.includes(family));
  const jobs = {};
  for (const [job, value] of Object.entries(objectOr(config.jobs) || {})) {
    const model = typeof value === 'string' ? value : objectOr(value) && value.model;
    if (REPO_JOBS.includes(job) && guarded(familyOf(model))) { ignored.push({ key: `jobs.${job}`, value: model }); continue; }
    jobs[job] = value;
  }
  const agents = {};
  const seats = {};
  const roles = Object.keys(presetOf(DEFAULT_PRESET).authors).concat(Object.keys(presetOf(DEFAULT_PRESET).readers));
  for (const [role, value] of Object.entries(config)) {
    if (!roles.includes(role) || !objectOr(value)) continue;
    if (codexEntry.readsCodex(value.model)) {
      const seat = seatSetting(role, value);
      if (seat.why) ignored.push({ key: role, value, why: seat.why });
      else seats[role] = seat.setting;
      continue;
    }
    const entry = { ...value };
    if (guarded(familyOf(entry.model))) { ignored.push({ key: `${role}.model`, value: entry.model }); delete entry.model; }
    agents[role] = entry;
  }
  const active = presetOf(preset);
  for (const [role, value] of Object.entries(active.seats || {})) {
    if (Object.hasOwn(config, role)) continue;
    const seat = seatSetting(role, value);
    if (seat.setting) seats[role] = { ...seat.setting, source: preset };
  }
  const baseLists = active.lists;
  const lists = baseLists && Object.fromEntries(Object.entries(baseLists).map(([job, entries]) => [job, entries.map((entry) => ({ ...entry }))]));
  const repoLists = [];
  if (lists) {
    for (const [job, value] of Object.entries(objectOr(config.lists) || {})) {
      const key = `lists.${job}`;
      if (!Object.hasOwn(lists, job) || !Array.isArray(value) || value.length === 0) {
        ignored.push({ key, value, why: 'expected a non-empty list for a known job' });
        continue;
      }
      const valid = [];
      for (const [i, entry] of value.entries()) {
        const model = entry?.model;
        const family = familyOf(model);
        const wellFormed = objectOr(entry) && Object.keys(entry).length === 2 && codexEntry.modelName(model)
          && (!family || model === family) && codexEntry.effortLevel(entry.effort);
        if (!wellFormed || guarded(family)) {
          ignored.push({ key: `${key}[${i}]`, value: entry, why: wellFormed ? 'held by the profile consent guard' : 'expected a model and valid effort' });
        } else valid.push({ model, effort: entry.effort });
      }
      if (valid.length) {
        lists[job] = valid;
        repoLists.push(job);
      }
    }
  }
  return { preset, source, ignored, profilePreset, jobs, agents, seats, ...(lists && { lists, repoLists }) };
}

/** A role's Codex entry read as its seat setting, or why it is read as unset. */
function seatSetting(role, value) {
  const read = codexEntry.codexEntry(value);
  if (!codexEntry.seatAllowed(role)) {
    return { why: `the ${role}'s seat does not run on Codex (${codexEntry.seatAnswer(role)}), so the entry is read as unset` };
  }
  if (!read || !read.textModel) {
    return { why: `a Codex entry takes the keys model, effort and codexModel and no other, so the ${role}'s entry is read as unset` };
  }
  return { setting: { entry: { ...value }, effort: read.effort, codexModel: read.codexModel } };
}

// ── locked writes ────────────────────────────────────────────────────────────
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function withLock(target, fn) {
  const lock = `${target}.lock`;
  const token = fileLock.newToken();
  const start = Date.now();
  while (!fileLock.take(lock, { staleMs: STALE_MS, token })) {
    if (Date.now() - start > WAIT_MS) {
      const left = fileLock.stranded(lock);
      throw new Error(left ? `${lock} cannot be taken: ${left} was left by a writer that stopped while clearing it — remove it by hand` : `${lock} is held by another writer — try again in a moment`);
    }
    sleep(POLL_MS);
  }
  try { return fn(); } finally { fileLock.release(lock, token); }
}

function atomicWrite(target, text) {
  const tmp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.tmp`);
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* never mask the real error */ }
    throw e;
  }
}

function readTextOrNull(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return null; throw e; }
}

/** Merge a patch, or compute it from the locked profile. A callback returning null leaves the file alone; a null or undefined patch value removes its key. */
function writeProfile(patch, env = process.env) {
  const file = profileFile(env);
  return withLock(file, () => {
    const text = readTextOrNull(file);
    let current = {};
    if (text !== null) {
      try { current = parseProfile(text); } catch (e) { throw new Error(`${file} does not parse (${e.message}) — repair or delete it, then run this again`); }
      if (!objectOr(current)) throw new Error(`${file} is not a JSON object — repair or delete it, then run this again`);
    }
    if (typeof patch === 'function') {
      patch = patch(current);
      if (patch == null) return { path: file, profile: current, written: false };
    }
    const next = { ...current };
    for (const [k, v] of Object.entries(patch || {})) { if (v === null || v === undefined) delete next[k]; else next[k] = v; }
    atomicWrite(file, JSON.stringify(next, null, 2) + '\n');
    return { path: file, profile: next };
  });
}

/**
 * Change `.claude/nightcrew-agents.json` under its lock: `mutate` gets the file's current text (null where the
 * file is absent) and returns the new text; nothing is written where it returns null or the same text.
 */
function updateRepoConfig(root, mutate) {
  const file = path.join(root, CONFIG_REL);
  return withLock(file, () => {
    const text = readTextOrNull(file);
    const out = mutate(text);
    if (out === null || out === undefined || out === text) return { path: file, written: false };
    atomicWrite(file, out);
    return { path: file, written: true };
  });
}

/** Set one top-level key of `.claude/nightcrew-agents.json`, every other byte kept. */
function setRepoKey(root, key, value) {
  return updateRepoConfig(root, (text) => {
    const base = text === null ? '{}\n' : text;
    try { JSON.parse(base); } catch (e) { throw new Error(`${path.join(root, CONFIG_REL)} does not parse (${e.message}) — repair it, then run this again`); }
    const out = require('./gears').setTopLevelKey(base, key, value);
    if (out === null) throw new Error(`${path.join(root, CONFIG_REL)} is not a JSON object — repair it, then run this again`);
    return out;
  });
}

module.exports = {
  AS_TODAY, table, families, familyPattern, familyOf, presetNames, presetName, pairsFor, thirdReaderFor, pairToken,
  seatFor, codexFallbackFor, effortFor, agentRole, gearEffortFamily, neverSuggested, authorModel, refusedReaderFor, standardModelFor,
  describeRows, perRoleText, GEAR_AUTHORS, NO_ROLE_AUTHOR, readersFor, codexAccount, eligibleCodex, resolveCodexModel, codexListEntry, codexAuthorMatches, codexModelKey,
  profileDir, profileFile, readProfile, writeProfile, resolvePreset, updateRepoConfig, setRepoKey,
};
