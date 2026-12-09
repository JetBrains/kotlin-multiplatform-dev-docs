// Picks a technical-writer reviewer for a PR

import { readFile, appendFile } from 'node:fs/promises';

const API = 'https://api.github.com';
const SLUG = process.env.GITHUB_REPOSITORY;   // set by Actions; same script in every repo
const PR = Number(process.env.PR_NUMBER);
const DRY_RUN = process.env.DRY_RUN === '1';
const FORCE = process.env.FORCE === '1';

const OWNERS_FILE = '.github/twr-owners.json';

const norm = (s) => String(s ?? '').trim().replace(/^@/, '').toLowerCase();

const EXCLUDED = new Set(
    (process.env.EXCLUDE ?? '').split(',').map(norm).filter(Boolean));

const out = [];
const say = (line) => { console.log(line); out.push(line); };

async function finish() {
    if (process.env.GITHUB_STEP_SUMMARY) {
        await appendFile(process.env.GITHUB_STEP_SUMMARY, out.join('\n') + '\n');
    }
    process.exit(0);
}

// ------------------------------------------------------------------ GitHub

const authHeaders = () => ({
    Authorization: `Bearer ${process.env.GH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
});

async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(API + path, {
        method,
        headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${await res.text()}`);
    return res.status === 204 ? null : await res.json();
}

async function paginate(path) {
    const all = [];
    let url = `${API}${path}${path.includes('?') ? '&' : '?'}per_page=100`;
    while (url) {
        const res = await fetch(url, { headers: authHeaders(), signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
        all.push(...(await res.json()));
        url = (res.headers.get('link') ?? '').match(/<([^>]+)>;\s*rel="next"/)?.[1] ?? null;
    }
    return all;
}

// ------------------------------------------------------------------ owners

function patternToRegExp(pattern) {
    let p = pattern;
    const anchored = p.startsWith('/');
    if (anchored) p = p.slice(1);
    if (p.endsWith('/')) p = p.slice(0, -1);

    const body = p
        .split('/')
        .map((seg) => seg === '**'
            ? '\u0000'                                  // placeholder, resolved below
            : seg.replace(/[.+^${}()|[\]\\]/g, '\\$&')  // escape regex metacharacters
                .replace(/\*/g, '[^/]*')
                .replace(/\?/g, '[^/]'))
        .join('/')
        .replace(/\u0000\//g, '(?:.*/)?')
        .replace(/\/?\u0000/g, '(?:/.*)?');

    return new RegExp((anchored ? '^' : '(?:^|.*/)') + body + '(?:/.*)?$', 'i');
}

async function loadOwners() {
    const empty = { team: new Map(), rules: [], deprioritize: [], todo: [], ranking: resolveRanking(undefined) };
    let raw;
    try {
        raw = await readFile(OWNERS_FILE, 'utf8');
    } catch {
        say(`⚠️ \`${OWNERS_FILE}\` not found — cannot determine team members.`);
        return empty;
    }

    let doc;
    try {
        doc = JSON.parse(raw);
    } catch (err) {
        say(`⚠️ \`${OWNERS_FILE}\` is not valid JSON (${err.message}) — cannot determine team members.`);
        return empty;
    }

    const team = new Map();
    if (Array.isArray(doc.team)) {
        for (const entry of doc.team) {
            if (typeof entry !== 'string') continue;
            const login = entry.trim().replace(/^@/, '');
            if (!login) continue;
            const key = norm(login);
            if (!team.has(key)) team.set(key, login);
        }
    } else {
        say(`⚠️ \`${OWNERS_FILE}\` has no \`team\` array.`);
    }

    const deprioritize = (Array.isArray(doc.deprioritize) ? doc.deprioritize
        : Array.isArray(doc.neverAssign) ? doc.neverAssign : [])
        .filter((l) => typeof l === 'string' && l.trim())
        .map(norm);

    const rules = [];
    const todo = [];
    if (!Array.isArray(doc.rules)) {
        say(`⚠️ \`${OWNERS_FILE}\` has no \`rules\` array — falling back to random from \`team\`.`);
    } else {
        doc.rules.forEach((rule, i) => {
            const where = `${OWNERS_FILE} rules[${i}]`;
            if (typeof rule?.path !== 'string' || !rule.path.trim()) {
                say(`⚠️ ${where}: missing \`path\` — skipped.`);
                return;
            }
            if (!Array.isArray(rule.owners)) {
                say(`⚠️ ${where} (\`${rule.path}\`): \`owners\` is not a list — skipped.`);
                return;
            }
            const all = rule.owners
                .filter((l) => typeof l === 'string' && l.trim())
                .map(norm);
            const teams = all.filter((l) => l.includes('/'));
            const logins = all.filter((l) => !l.includes('/'));
            if (!logins.length && !teams.length) {
                if (rule.todo) todo.push(rule.path);
                console.log(`owners: ${rule.path} has no owners yet — skipped`
                    + (rule.todo ? ` (todo: ${rule.todo})` : ''));
                return;
            }
            try {
                rules.push({ pattern: rule.path, re: patternToRegExp(rule.path), logins, teams });
            } catch (err) {
                say(`⚠️ ${where}: \`${rule.path}\` is not a usable pattern (${err.message}) — skipped.`);
            }
        });
    }

    console.log(`owners: ${team.size} team member(s), ${rules.length} rule(s) from ${OWNERS_FILE}`
        + (deprioritize.length ? `, ${deprioritize.length} deprioritized` : ''));
    return { team, rules, deprioritize, todo, ranking: resolveRanking(doc.ranking) };
}

function ownersOf(rules, path) {
    for (let i = rules.length - 1; i >= 0; i--) {
        if (rules[i].re.test(path)) return rules[i];
    }
    return null;
}

// ----------------------------------------------------------------- ranking

const RANKING_DEFAULTS = {
    workload: { recentWeeks: 4 },
    history: { discount: 0.5, scanPullRequests: 30 },
    // Deliberately far above a realistic load, so these people come last — but they do
    // come, rather than being struck off.
    deprioritize: { penalty: 5 },
};

const num = (v, fallback, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
};

function resolveRanking(raw) {
    if (raw === false) return { workload: null, history: null, deprioritize: null };
    const r = (raw && typeof raw === 'object') ? raw : {};
    const w = r.workload === false ? null : { ...RANKING_DEFAULTS.workload, ...(r.workload ?? {}) };
    const h = r.history === false ? null : { ...RANKING_DEFAULTS.history, ...(r.history ?? {}) };
    const d = r.deprioritize === false ? null
        : { ...RANKING_DEFAULTS.deprioritize, ...(r.deprioritize ?? {}) };
    return {
        deprioritize: d && {
            penalty: num(d.penalty, RANKING_DEFAULTS.deprioritize.penalty, 0, 10000),
        },
        workload: w && {
            recentWeeks: num(w.recentWeeks, RANKING_DEFAULTS.workload.recentWeeks, 1, 52),
        },
        history: h && {
            discount: num(h.discount, RANKING_DEFAULTS.history.discount, 0, 100),
            scanPullRequests: num(h.scanPullRequests, RANKING_DEFAULTS.history.scanPullRequests, 1, 100),
        },
    };
}

async function openQueue(keys) {
    const counts = new Map([...keys].map((k) => [k, 0]));
    for (const p of await paginate(`/repos/${SLUG}/pulls?state=open`)) {
        if (p.number === PR) continue;
        const waiting = new Set([
            ...p.requested_reviewers.map((r) => norm(r.login)),
            ...p.assignees.map((a) => norm(a.login)),
        ]);
        for (const key of waiting) if (counts.has(key)) counts.set(key, counts.get(key) + 1);
    }
    return counts;
}

async function recentReviews(people, weeks) {
    const since = new Date(Date.now() - weeks * 7 * 86400000).toISOString().slice(0, 10);
    const counts = new Map();
    for (const [key, login] of people) {
        const q = encodeURIComponent(
            `repo:${SLUG} type:pr reviewed-by:${login} updated:>=${since}`);
        // advanced_search=true is the search API's current mode; older hosts ignore it.
        const res = await api(`/search/issues?q=${q}&per_page=1&advanced_search=true`);
        counts.set(key, res.total_count ?? 0);
    }
    return counts;
}

async function reviewedBefore(paths, scan) {
    const wanted = new Set(paths);
    const hits = new Map();
    const closed = await api(
        `/repos/${SLUG}/pulls?state=closed&sort=updated&direction=desc&per_page=${scan}`);
    for (const p of closed) {
        if (p.number === PR) continue;
        const touched = await api(`/repos/${SLUG}/pulls/${p.number}/files?per_page=100`);
        if (!touched.some((f) => wanted.has(f.filename))) continue;
        const reviews = await api(`/repos/${SLUG}/pulls/${p.number}/reviews?per_page=100`);
        for (const key of new Set(reviews.map((r) => norm(r.user?.login)).filter(Boolean))) {
            hits.set(key, (hits.get(key) ?? 0) + 1);
        }
    }
    return hits;
}

function lowestLoad(rows) {
    const best = Math.min(...rows.map((r) => r.score));
    return rows.filter((r) => r.score <= best + 1e-9);
}

// -------------------------------------------------------------------- main

if (!process.env.GH_TOKEN || !SLUG || !Number.isInteger(PR) || PR <= 0) {
    throw new Error('Missing or invalid required env vars: GH_TOKEN, GITHUB_REPOSITORY, PR_NUMBER.');
}

// ---- "/reassign @someone": parse the comment before making any API calls ----

if (process.env.EVENT_NAME === 'issue_comment') {
    const firstLine = (process.env.COMMENT_BODY ?? '').split(/\r?\n/)[0].trim();
    const m = /^\/reassign(?:\s+(.*))?$/.exec(firstLine);
    if (!m) {
        say(`**Skipped:** not a \`/reassign\` command.`);
        await finish();
    }
    for (const [, login] of (m[1] ?? '')
        .matchAll(/@([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\b/g)) {
        EXCLUDED.add(norm(login));
    }
}

const pr = await api(`/repos/${SLUG}/pulls/${PR}`);

if (pr.state !== 'open') {
    say(`**Skipped:** PR is ${pr.merged_at ? 'merged' : pr.state}.`);
    await finish();
}

const files = await paginate(`/repos/${SLUG}/pulls/${PR}/files`);
const paths = files.map((f) => f.filename);
const author = pr.user.login;
const authorKey = norm(author);

const { team, rules: ownerRules, deprioritize, todo, ranking } = await loadOwners();
const lowPriority = new Set(deprioritize);

if (team.size === 0) {
    say(`**Skipped:** no \`team\` members configured in \`${OWNERS_FILE}\`.`);
    await finish();
}


const dropReviewers = FORCE
    ? pr.requested_reviewers.map((r) => r.login)
        .filter((l) => team.has(norm(l)) && norm(l) !== authorKey)
    : [];
const dropAssignees = FORCE
    ? pr.assignees.map((a) => a.login)
        .filter((l) => team.has(norm(l)) && norm(l) !== authorKey)
    : [];
const currentTwr = [...new Set([...dropReviewers, ...dropAssignees])];

if (FORCE) {
    for (const l of currentTwr) EXCLUDED.add(norm(l));
}

// ---- should we touch this PR at all? ----
if (!FORCE) {
    const labels = pr.labels.map((l) => l.name.toLowerCase());
    const changed = files.reduce((n, f) => n + f.additions + f.deletions, 0);
    const docsOnly = files.every((f) => /\.(md|topic|txt)$/i.test(f.filename));

    let reason =
        pr.draft ? 'PR is a draft'
            : pr.user.type === 'Bot' ? 'bot-authored PR'
                : !team.has(authorKey) ? `author @${author} is not on the TWr team`
                    : labels.includes('no-auto-review') ? 'label no-auto-review'
                        : labels.includes('release') ? 'label release'
                            : /^(release|rc|hotfix)\//.test(pr.head.ref) ? `release branch ${pr.head.ref}`
                                : /^(release\b|\[release\])/i.test(pr.title) ? `release-looking title: ${pr.title}`
                                    : pr.requested_reviewers.length
                                        ? `already assigned to ${pr.requested_reviewers.map((r) => '@' + r.login).join(', ')}`
                                        : (changed <= 3 && docsOnly) ? `one-liner (${changed} changed lines, docs only)`
                                            : null;

    if (!reason) {
        const reviews = await paginate(`/repos/${SLUG}/pulls/${PR}/reviews`);
        const reviewers = [...new Set(reviews
            .map((r) => r.user?.login)
            .filter((l) => l && norm(l) !== authorKey))];
        if (reviewers.length) {
            reason = `already reviewed by ${reviewers.map((l) => '@' + l).join(', ')}`;
        }
    }

    if (reason) { say(`**Skipped:** ${reason}`); await finish(); }
}

// ---- who could review ----
const demoted = [...lowPriority].filter((l) => team.has(l)).map((l) => team.get(l));
const eligible = [...team.keys()].filter((key) =>
    key !== authorKey && !EXCLUDED.has(key));

// ---- who owns the changed files ----
const ownerHits = new Map();        // lowercased login -> the paths in this PR they own
let teamOwned = false;              // a winning rule said "anyone on the team"
for (const path of paths) {
    const rule = ownersOf(ownerRules, path);
    if (!rule) continue;
    if (rule.teams.length) teamOwned = true;
    for (const key of rule.logins) {
        if (!ownerHits.has(key)) ownerHits.set(key, []);
        ownerHits.get(key).push(path);
    }
}

const eligibleOwners = [...ownerHits.keys()].filter((key) => eligible.includes(key));
const unknownOwners = [...ownerHits.keys()].filter((key) => !team.has(key));

const pool = eligibleOwners.length ? eligibleOwners : eligible;
const basis = eligibleOwners.length ? 'owner of the changed files'
    : teamOwned ? 'random (these files belong to the whole team)'
        : 'random (no owner available)';

if (pool.length === 0) {
    say('**No reviewer available.** Nobody on the team is eligible for this PR.');
    if (FORCE) say('Nobody was removed — the PR is unchanged.');
    if (!DRY_RUN) {
        await api(`/repos/${SLUG}/issues/${PR}/labels`,
            { method: 'POST', body: { labels: ['needs-reviewer'] } });
    }
    await finish();
}

const rows = pool.map((key) => ({
    key, open: 0, reviews: 0, hits: 0, low: lowPriority.has(key), score: 0,
}));
const notes = [];

if (rows.length > 1 && (ranking.workload || ranking.history || ranking.deprioritize)) {
    const keys = new Set(pool);
    const people = pool.map((key) => [key, team.get(key)]);

    if (ranking.workload) {
        try {
            const queue = await openQueue(keys);
            for (const row of rows) row.open = queue.get(row.key) ?? 0;
        } catch (err) {
            notes.push(`open review queue could not be read (${err.message})`);
        }
        try {
            const recent = await recentReviews(people, ranking.workload.recentWeeks);
            for (const row of rows) row.reviews = recent.get(row.key) ?? 0;
        } catch (err) {
            notes.push(`recent reviews could not be counted (${err.message})`);
        }
    }

    if (ranking.history && paths.length) {
        try {
            const hits = await reviewedBefore(paths, ranking.history.scanPullRequests);
            for (const row of rows) row.hits = hits.get(row.key) ?? 0;
        } catch (err) {
            notes.push(`review history could not be read (${err.message})`);
        }
    }

    for (const row of rows) {
        row.score = row.open + row.reviews
            - (ranking.history && row.hits ? ranking.history.discount : 0)
            + (ranking.deprioritize && row.low ? ranking.deprioritize.penalty : 0);
    }
}

rows.sort((a, b) => a.score - b.score);
const tied = lowestLoad(rows);
const pickKey = tied[Math.floor(Math.random() * tied.length)].key;
const pick = team.get(pickKey);

// ---- report ----
if (FORCE && currentTwr.length) {
    say(`Re-roll: dropping ${currentTwr.map((l) => '@' + l).join(', ')}.`);
}
say(`### Reviewer: @${pick}`);
say(`Chosen as: **${basis}**`
    + (pool.length > 1
        ? tied.length > 1
            ? ` — least loaded, tied with ${tied.length - 1} other(s), decided by coin toss`
            : ` — least loaded of ${pool.length}`
        : ''));

if (ownerHits.has(pickKey)) {
    const owned = ownerHits.get(pickKey);
    const shown = owned.slice(0, 5).map((p) => `\`${p}\``).join(', ');
    say(`\nOwns ${owned.length} of ${paths.length} changed file(s): ${shown}${owned.length > 5 ? ', …' : ''}`);
} else if (ownerHits.size) {
    say(`\nOwners of these files could not be assigned: ${[...ownerHits.keys()].map((l) => '@' + (team.get(l) ?? l)).join(', ')}`);
} else if (teamOwned) {
    say(`\nThese files are owned by the team rather than one person.`);
} else if (ownerRules.length) {
    say(`\nNo owner is listed for the changed files.`);
}
if (unknownOwners.length) {
    say(`\n⚠️ Listed in ${OWNERS_FILE} but not on the team: ${unknownOwners.map((l) => '@' + l).join(', ')}`);
}
if (demoted.length) {
    say(`\nLast in line (\`deprioritize\`, +${ranking.deprioritize?.penalty ?? 0} load):`
        + ` ${demoted.map((l) => '@' + l).join(', ')}`);
}

if (rows.length > 1) {
    const weeks = ranking.workload?.recentWeeks ?? 0;
    say(`\n| Writer | Open queue | Reviewed${weeks ? ` (${weeks}w)` : ''} | Knows these files | Load |`);
    say(`| --- | ---: | ---: | :---: | ---: |`);
    for (const row of rows) {
        const name = (row.key === pickKey
                ? `**@${team.get(row.key)}**` : `@${team.get(row.key)}`)
            + (row.low ? ' *(last in line)*' : '');
        say(`| ${name} | ${row.open} | ${row.reviews}`
            + ` | ${row.hits ? `yes (${row.hits})` : '—'}`
            + ` | ${Number(row.score.toFixed(2))} |`);
    }
    say(`\n<sub>Lowest load is assigned. Knowing the files counts as`
        + ` ${ranking.history?.discount ?? 0} less load, so it only separates people who are`
        + ` otherwise level.`
        + (demoted.length
            ? ` Anyone marked "last in line" carries +${ranking.deprioritize?.penalty ?? 0}.`
            : '')
        + `</sub>`);
}
if (notes.length) {
    say(`\n⚠️ Treated as equal load, because: ${notes.join('; ')}.`);
}

say(`\n<sub>Read ${team.size} team member(s) (${eligible.length} eligible here), `
    + `${ownerRules.length} rule(s), and ${deprioritize.length} \`deprioritize\` entr`
    + `${deprioritize.length === 1 ? 'y' : 'ies'} from \`${OWNERS_FILE}\`.`
    + (todo.length ? ` **${todo.length} rule(s) still need a GitHub login.**` : '')
    + `</sub>`);

if (DRY_RUN) {
    say('\n_Dry run — nobody was assigned._');
    await finish();
}

if (dropReviewers.length) {
    await api(`/repos/${SLUG}/pulls/${PR}/requested_reviewers`,
        { method: 'DELETE', body: { reviewers: dropReviewers } });
}
for (const login of dropAssignees) {
    await api(`/repos/${SLUG}/issues/${PR}/assignees`,
        { method: 'DELETE', body: { assignees: [login] } });
}

await api(`/repos/${SLUG}/pulls/${PR}/requested_reviewers`,
    { method: 'POST', body: { reviewers: [pick] } });

try {
    const res = await api(`/repos/${SLUG}/issues/${PR}/assignees`,
        { method: 'POST', body: { assignees: [pick] } });
    if (!res?.assignees?.some((a) => norm(a.login) === pickKey)) {
        say(`\n⚠️ @${pick} was asked to review but could not be set as assignee `
            + `(probably no write access to this repository).`);
    }
} catch (err) {
    say(`\n⚠️ @${pick} was asked to review, but setting the assignee failed: ${err.message}`);
}

await finish();
