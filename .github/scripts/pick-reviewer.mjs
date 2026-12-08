// Picks a technical-writer reviewer for a PR.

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
    const empty = { team: new Map(), rules: [], neverAssign: [], todo: [] };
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

    const neverAssign = (Array.isArray(doc.neverAssign) ? doc.neverAssign : [])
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
        + (neverAssign.length ? `, ${neverAssign.length} never-assign` : ''));
    return { team, rules, neverAssign, todo };
}

function ownersOf(rules, path) {
    for (let i = rules.length - 1; i >= 0; i--) {
        if (rules[i].re.test(path)) return rules[i];
    }
    return null;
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

// Never touch a PR that is closed or merged, however the run was triggered.
if (pr.state !== 'open') {
    say(`**Skipped:** PR is ${pr.merged_at ? 'merged' : pr.state}.`);
    await finish();
}

const files = await paginate(`/repos/${SLUG}/pulls/${PR}/files`);
const paths = files.map((f) => f.filename);
const author = pr.user.login;
const authorKey = norm(author);

const { team, rules: ownerRules, neverAssign, todo } = await loadOwners();
const never = new Set(neverAssign);

if (team.size === 0) {
    say(`**Skipped:** no \`team\` members configured in \`${OWNERS_FILE}\`.`);
    await finish();
}

// ---- a re-roll will not pick whoever is on the PR now ----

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
const blocked = [...never].filter((l) => team.has(l)).map((l) => team.get(l));
const eligible = [...team.keys()].filter((key) =>
    key !== authorKey && !EXCLUDED.has(key) && !never.has(key));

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

// An owner who has left the team, or who is the author, cannot be assigned.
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

const pickKey = pool[Math.floor(Math.random() * pool.length)];
const pick = team.get(pickKey);

// ---- report ----
if (FORCE && currentTwr.length) {
    say(`Re-roll: dropping ${currentTwr.map((l) => '@' + l).join(', ')}.`);
}
say(`### Reviewer: @${pick}`);
say(`Chosen as: **${basis}**${pool.length > 1 ? ` — at random from ${pool.length}` : ''}`);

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
if (blocked.length) {
    say(`\nNever auto-assigned (\`neverAssign\`): ${blocked.map((l) => '@' + l).join(', ')}`);
}

say(`\n<sub>Read ${team.size} team member(s) (${eligible.length} eligible here), `
    + `${ownerRules.length} rule(s), and ${neverAssign.length} \`neverAssign\` entr`
    + `${neverAssign.length === 1 ? 'y' : 'ies'} from \`${OWNERS_FILE}\`.`
    + (todo.length ? ` **${todo.length} rule(s) still need a GitHub login.**` : '')
    + `</sub>`);

if (DRY_RUN) {
    say('\n_Dry run — nobody was assigned._');
    await finish();
}

// ---- act: remove the old pick only now that there is a new one ----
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
