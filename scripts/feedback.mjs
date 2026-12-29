#!/usr/bin/env node
// Loupe — read, wait for, and acknowledge user feedback from the live gallery / Antigravity sidecar.
//
//   node scripts/feedback.mjs read <run-dir> [--json]
//   node scripts/feedback.mjs wait <run-dir> [--timeout 1800] [--poll 600] [--json]
//   node scripts/feedback.mjs ack  <run-dir>
//
// Works identically in Claude Code, GitHub Copilot, and Antigravity:
//   - `read` prints a concise summary of verdicts (approved/denied + notes),
//     user marks (U1..Un), general note, and submission/applied timestamps.
//   - `wait` watches <run>/feedback.json until the user clicks "Send feedback
//     to Loupe" in the gallery / Antigravity side pane (which updates
//     `submittedAt` past any prior `appliedAt` / initial `submittedAt`), then
//     prints the feedback and exits 0. Exit 124 on timeout.
//   - `ack` records `appliedAt` in <run>/feedback.json so the gallery / side
//     pane immediately shows that Loupe received and applied the feedback.
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { WAITING } from './lib/app-data.mjs';
import { rememberSession } from './lib/orca.mjs';
const args = process.argv.slice(2);
const usage = 'usage: feedback.mjs <read|wait|ack> <run-dir> [--timeout 1800] [--poll 600] [--json]';
if (!args.length || args.includes('--help')) {
    console.log(usage);
    process.exit(0);
}
const cmd = args[0];
if (!['read', 'wait', 'ack'].includes(cmd)) {
    console.error(`unknown command ${cmd}\n${usage}`);
    process.exit(2);
}
const opt = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : fallback;
};
const asJson = args.includes('--json');
const runArg = args
    .slice(1)
    .find((a, i, arr) => !a.startsWith('--') && !['--timeout', '--poll'].includes(arr[i - 1]));
if (!runArg) {
    console.error(`missing <run-dir>\n${usage}`);
    process.exit(2);
}
const runDir = resolve(runArg);
const file = join(runDir, 'feedback.json');
const readFeedback = () => {
    if (!existsSync(file))
        return null;
    try {
        return JSON.parse(readFileSync(file, 'utf8'));
    }
    catch {
        return null;
    }
};
const formatSummary = (fb) => {
    if (!fb)
        return 'no feedback.json yet';
    const verdicts = fb.verdicts && typeof fb.verdicts === 'object' ? fb.verdicts : {};
    const marks = Array.isArray(fb.marks) ? fb.marks : [];
    const approved = Object.entries(verdicts).filter(([, v]) => v?.decision === 'approve');
    const denied = Object.entries(verdicts).filter(([, v]) => v?.decision === 'deny');
    const lines = [
        `feedback: ${approved.length} approved · ${denied.length} denied · ${marks.length} mark${marks.length === 1 ? '' : 's'}${fb.submittedAt ? ` · submitted ${fb.submittedAt}` : ''}${fb.appliedAt ? ` · applied ${fb.appliedAt}` : ''}`,
    ];
    if (fb.note)
        lines.push(`note: ${fb.note}`);
    if (approved.length) {
        lines.push('approved: ' + approved.map(([id, v]) => (v.note ? `${id} (${v.note})` : id)).join(', '));
    }
    if (denied.length) {
        lines.push('denied: ' + denied.map(([id, v]) => (v.note ? `${id} (${v.note})` : id)).join(', '));
    }
    for (const m of marks) {
        lines.push(`${m.id} · ${m.kind} · ${m.screen || 'screen'}${m.viewport ? ` (${m.viewport})` : ''} [${m.image}] — ${m.note}`);
    }
    return lines.join('\n');
};
const printFeedback = (fb) => {
    if (asJson) {
        console.log(JSON.stringify(fb ?? { updated: null, marks: [], verdicts: {} }, null, 2));
    }
    else {
        console.log(formatSummary(fb));
    }
};
if (cmd === 'read') {
    printFeedback(readFeedback());
    process.exit(0);
}
if (cmd === 'ack') {
    const fb = readFeedback() ?? { updated: new Date().toISOString(), marks: [], verdicts: {} };
    const now = new Date().toISOString();
    fb.appliedAt = now;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(fb, null, 2));
    renameSync(tmp, file);
    if (asJson)
        console.log(JSON.stringify({ ok: true, appliedAt: now }));
    else
        console.log(`acknowledged feedback at ${now}`);
    process.exit(0);
}
// cmd === 'wait'
const timeoutSec = Number(opt('timeout', 1800));
const pollMs = Math.max(200, Number(opt('poll', 600)));
if (!Number.isFinite(timeoutSec) || timeoutSec <= 0) {
    console.error('--timeout must be a positive number of seconds');
    process.exit(2);
}
const initial = readFeedback();
const baseline = initial?.submittedAt ?? initial?.appliedAt ?? null;
const hasPendingSubmission = (fb) => {
    if (!fb?.submittedAt)
        return false;
    if (fb.appliedAt && Date.parse(fb.submittedAt) <= Date.parse(fb.appliedAt))
        return false;
    return true;
};
// If the user already clicked "Send feedback to Loupe" before `wait` started
// (and it hasn't been acknowledged yet), return immediately.
if (hasPendingSubmission(initial)) {
    printFeedback(initial);
    process.exit(0);
}
// While this waits, a heartbeat in the run folder tells Orca's panel that
// submitting will wake the agent by itself, so it doesn't also send a message.
const beat = join(runDir, WAITING);
let lastBeat = 0;
const heartbeat = () => {
    if (Date.now() - lastBeat < 3000 || !existsSync(runDir))
        return;
    lastBeat = Date.now();
    try {
        writeFileSync(beat, String(process.pid));
    }
    catch { }
};
process.on('exit', () => rmSync(beat, { force: true }));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(sig, () => process.exit(130));
}
rememberSession(dirname(dirname(runDir)));
const deadline = Date.now() + timeoutSec * 1000;
const tick = () => {
    heartbeat();
    const fb = readFeedback();
    if (fb?.submittedAt && fb.submittedAt !== baseline && hasPendingSubmission(fb)) {
        printFeedback(fb);
        process.exit(0);
    }
    if (Date.now() >= deadline) {
        console.error(`timed out after ${timeoutSec}s waiting for submitted feedback in ${file}`);
        process.exit(124);
    }
    setTimeout(tick, pollMs);
};
tick();
