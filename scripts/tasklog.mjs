#!/usr/bin/env node
/**
 * Task log generator. One data file, two generated views that always match:
 *
 *   docs/tasklog/tasklog.json  →  TASKLOG.md  +  docs/tasklog.html
 *
 *   node scripts/tasklog.mjs                 write both views
 *   node scripts/tasklog.mjs --check         exit 1 if either view is stale
 *   node scripts/tasklog.mjs set W1.1 done --version "customer 0.64.0" [--note "…"]
 *   node scripts/tasklog.mjs set W1.2 doing
 *
 * Statuses: todo · doing · done · blocked.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "docs/tasklog/tasklog.json");
const OUT_MD = path.join(ROOT, "TASKLOG.md");
const OUT_HTML = path.join(ROOT, "docs/tasklog.html");

const STATUS = {
  done: { label: "Done", mark: "✅" },
  doing: { label: "In progress", mark: "🔄" },
  todo: { label: "To do", mark: "⏳" },
  blocked: { label: "Waiting on the owner", mark: "⛔" },
};
const ORDER = ["done", "doing", "blocked", "todo"];

const load = () => JSON.parse(fs.readFileSync(SRC, "utf8"));
const save = (data) => fs.writeFileSync(SRC, JSON.stringify(data, null, 2) + "\n");
const today = () => new Date().toISOString().slice(0, 10);

function validate(data) {
  const ids = new Set();
  for (const ws of data.workstreams) {
    for (const t of ws.tasks) {
      if (ids.has(t.id)) throw new Error(`duplicate task id ${t.id}`);
      ids.add(t.id);
      if (!STATUS[t.status]) throw new Error(`${t.id}: unknown status "${t.status}"`);
      if (!t.id.startsWith(ws.id + ".")) throw new Error(`${t.id} is filed under ${ws.id}`);
      for (const r of t.repos) if (!data.repos[r]) throw new Error(`${t.id}: unknown repo "${r}"`);
      if (t.status === "done" && !t.done) throw new Error(`${t.id}: done without a date/version`);
    }
  }
  for (const n of data.ownerNeeds) for (const u of n.unblocks) if (!ids.has(u)) throw new Error(`owner need unblocks unknown task ${u}`);
}

function tally(tasks) {
  const c = { done: 0, doing: 0, todo: 0, blocked: 0, total: tasks.length };
  for (const t of tasks) c[t.status]++;
  return c;
}
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
const allTasks = (data) => data.workstreams.flatMap((ws) => ws.tasks.map((t) => ({ ...t, ws: ws.id })));

/** What to work on: everything in progress, then the next few to do, in list order. */
function upNext(data) {
  const tasks = allTasks(data);
  return [...tasks.filter((t) => t.status === "doing"), ...tasks.filter((t) => t.status === "todo").slice(0, 5)];
}

// ---------------------------------------------------------------- Markdown
function renderMd(data) {
  const all = tally(allTasks(data));
  const L = [];
  L.push(`# ${data.title}`, "");
  L.push(`> **Generated file — do not edit.** Change \`docs/tasklog/tasklog.json\` and run \`pnpm tasklog\`.`);
  L.push(`> The same content, filterable, is in [\`docs/tasklog.html\`](docs/tasklog.html).`, "");
  L.push(data.intro, "");
  L.push(`**Updated ${data.updated}** · **${all.done} of ${all.total} tasks done (${pct(all.done, all.total)}%)** · ${all.doing} in progress · ${all.todo} to do · ${all.blocked} waiting on the owner`, "");
  L.push(`Status: ${ORDER.map((s) => `${STATUS[s].mark} ${STATUS[s].label}`).join(" · ")}`, "");

  L.push("## Now", "");
  const next = upNext(data);
  if (!next.length) L.push("Nothing queued.", "");
  for (const t of next) L.push(`- ${STATUS[t.status].mark} **${t.id}** ${t.title}`);
  L.push("");

  L.push("## Waiting on the owner", "");
  L.push("| Needed | Why | Unblocks |", "|---|---|---|");
  for (const n of data.ownerNeeds) L.push(`| ${n.need} | ${n.why} | ${n.unblocks.join(", ")} |`);
  L.push("");

  L.push("## Workstreams", "");
  L.push("| # | Workstream | Done | Progress |", "|---|---|---|---|");
  for (const ws of data.workstreams) {
    const c = tally(ws.tasks);
    L.push(`| ${ws.id} | [${ws.title}](#${anchor(ws)}) | ${c.done}/${c.total} | ${pct(c.done, c.total)}% |`);
  }
  L.push("");

  for (const ws of data.workstreams) {
    const c = tally(ws.tasks);
    L.push(`## ${ws.id} — ${ws.title}`, "");
    L.push(`**Goal.** ${ws.goal}`, "");
    L.push(`**Finished when.** ${ws.doneWhen}`, "");
    L.push(`**Progress.** ${c.done} of ${c.total} done · ${c.doing} in progress · ${c.todo} to do · ${c.blocked} waiting on the owner`, "");
    L.push("| ID | Task | Repositories | Status | Done when |", "|---|---|---|---|---|");
    for (const t of ws.tasks) {
      const extra = [t.notes ? `_${t.notes}_` : "", t.done ? `Done ${t.done.date} — ${t.done.version}` : ""].filter(Boolean).join(" ");
      L.push(`| ${t.id} | ${t.title} | ${t.repos.join(", ")} | ${STATUS[t.status].mark} ${STATUS[t.status].label} | ${t.doneWhen}${extra ? ` ${extra}` : ""} |`);
    }
    L.push("");
  }

  L.push("## Repositories", "");
  for (const [k, v] of Object.entries(data.repos)) L.push(`- **${k}** — ${v}`);
  L.push("");
  return L.join("\n");
}
const anchor = (ws) => `${ws.id} — ${ws.title}`.toLowerCase().replace(/[^a-z0-9 \-—]/g, "").replace(/\s+/g, "-").replace(/—/g, "");

// -------------------------------------------------------------------- HTML
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function bar(c) {
  const seg = (s) => (c[s] ? `<span class="seg seg-${s}" style="flex:${c[s]}" title="${STATUS[s].label}: ${c[s]}"></span>` : "");
  return `<div class="bar" role="img" aria-label="${c.done} of ${c.total} done, ${c.doing} in progress, ${c.blocked} waiting on the owner, ${c.todo} to do">${ORDER.map(seg).join("")}</div>`;
}
const pill = (s) => `<span class="pill pill-${s}"><span class="glyph" aria-hidden="true"></span>${STATUS[s].label}</span>`;

function renderHtml(data) {
  const tasks = allTasks(data);
  const all = tally(tasks);
  const firstOpen = data.workstreams.find((ws) => ws.tasks.some((t) => t.status !== "done"))?.id;
  const next = upNext(data);

  const wsHtml = data.workstreams
    .map((ws) => {
      const c = tally(ws.tasks);
      const rows = ws.tasks
        .map(
          (t) => `
        <li class="task" data-status="${t.status}" data-repos="${t.repos.join(" ")}" data-text="${esc(`${t.id} ${t.title} ${t.doneWhen} ${t.notes ?? ""}`.toLowerCase())}">
          <div class="task-head">
            <span class="task-id">${t.id}</span>
            <span class="task-title">${esc(t.title)}</span>
            ${pill(t.status)}
          </div>
          <p class="task-done"><span class="k">Done when</span> ${esc(t.doneWhen)}</p>
          ${t.notes ? `<p class="task-note">${esc(t.notes)}</p>` : ""}
          ${t.done ? `<p class="task-shipped">Done ${esc(t.done.date)} · ${esc(t.done.version)}</p>` : ""}
          <div class="chips">${t.repos.map((r) => `<span class="chip" title="${esc(data.repos[r])}">${r}</span>`).join("")}</div>
        </li>`,
        )
        .join("");
      return `
    <details class="ws" id="${ws.id}" ${ws.id === firstOpen ? "open" : ""}>
      <summary>
        <span class="ws-id">${ws.id}</span>
        <span class="ws-main">
          <span class="ws-title">${esc(ws.title)}</span>
          <span class="ws-count"><span class="js-count">${c.done} of ${c.total} done</span>${c.doing ? ` · ${c.doing} in progress` : ""}${c.blocked ? ` · ${c.blocked} waiting` : ""}</span>
        </span>
        <span class="ws-pct">${pct(c.done, c.total)}%</span>
      </summary>
      ${bar(c)}
      <p class="ws-goal">${esc(ws.goal)}</p>
      <p class="ws-when"><span class="k">Finished when</span> ${esc(ws.doneWhen)}</p>
      <ul class="tasks">${rows}</ul>
      <p class="none" hidden>No task in this workstream matches the filter.</p>
    </details>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(data.title)}</title>
<!-- Generated by scripts/tasklog.mjs from docs/tasklog/tasklog.json. Do not edit. -->
<style>
  :root {
    --bg: #F4F5F7; --card: #FFFFFF; --ink: #16161A; --muted: #6E7079; --line: #E6E7EC;
    --brand: #4F46E5; --brand-soft: #ECEAFE; --plum: #5C1A46;
    --done: #1E8A5F; --done-soft: #D8F1E3; --doing: #4F46E5; --doing-soft: #ECEAFE;
    --blocked: #A8540C; --blocked-soft: #FCE9D2; --todo: #6E7079; --todo-soft: #ECEDF1;
    --radius: 16px;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0F0F14; --card: #191922; --ink: #F2F2F6; --muted: #A3A5B3; --line: #2B2C3A;
      --brand: #8C86FF; --brand-soft: #25234A; --plum: #E6A7CF;
      --done: #56D39C; --done-soft: #12372A; --doing: #A9A4FF; --doing-soft: #25234A;
      --blocked: #F2A65A; --blocked-soft: #3E2A12; --todo: #A3A5B3; --todo-soft: #26273330;
    }
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  .wrap { max-width: 1040px; margin: 0 auto; padding: 28px 16px 64px; }
  h1 { font-size: clamp(24px, 4vw, 34px); line-height: 1.15; margin: 0 0 8px; font-weight: 800; letter-spacing: -0.02em; text-wrap: balance; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin: 32px 0 12px; font-weight: 700; }
  p { margin: 0; }
  .intro { color: var(--muted); max-width: 70ch; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 20px; }
  .hero { margin-top: 20px; display: grid; gap: 14px; }
  .hero-top { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 16px; }
  .hero-num { font-size: 40px; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
  .hero-sub { color: var(--muted); }
  .legend { display: flex; flex-wrap: wrap; gap: 8px 18px; color: var(--muted); font-size: 13px; }
  .legend b { color: var(--ink); font-variant-numeric: tabular-nums; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
  .bar { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: var(--todo-soft); gap: 2px; }
  .seg-done, .dot-done { background: var(--done); } .seg-doing, .dot-doing { background: var(--doing); }
  .seg-blocked, .dot-blocked { background: var(--blocked); } .seg-todo, .dot-todo { background: color-mix(in srgb, var(--todo) 35%, transparent); }
  .grid2 { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .list li { display: grid; grid-template-columns: auto 1fr; gap: 10px; align-items: start; }
  .list .id { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--brand); white-space: nowrap; }
  .need b { display: block; color: var(--ink); font-size: 15px; } .need span { color: var(--muted); font-size: 13.5px; }
  .need em { font-style: normal; color: var(--blocked); font-size: 12.5px; font-weight: 600; }
  .tools { position: sticky; top: 0; z-index: 5; background: color-mix(in srgb, var(--bg) 92%, transparent); backdrop-filter: blur(8px); padding: 12px 0; margin-top: 28px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; border-bottom: 1px solid var(--line); }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; }
  .filters button, .tools select, .tools input, .linkbtn { font: inherit; color: var(--ink); background: var(--card); border: 1px solid var(--line); border-radius: 999px; padding: 7px 14px; min-height: 38px; }
  .filters button { cursor: pointer; } .filters button[aria-pressed="true"] { background: var(--brand); border-color: var(--brand); color: #fff; font-weight: 600; }
  @media (prefers-color-scheme: dark) { .filters button[aria-pressed="true"] { color: #0F0F14; } }
  .tools input { flex: 1; min-width: 160px; border-radius: 12px; }
  .linkbtn { cursor: pointer; background: none; border: none; color: var(--brand); padding: 7px 4px; font-weight: 600; }
  :focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
  .ws { background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); margin-top: 14px; padding: 0 20px; }
  .ws[open] { padding-bottom: 20px; }
  .ws > summary { list-style: none; cursor: pointer; display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: center; padding: 18px 0; }
  .ws > summary::-webkit-details-marker { display: none; }
  .ws-id { font-weight: 800; color: var(--brand); background: var(--brand-soft); border-radius: 10px; padding: 6px 10px; min-width: 46px; text-align: center; font-variant-numeric: tabular-nums; }
  .ws-main { display: grid; min-width: 0; }
  .ws-title { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
  .ws-count { color: var(--muted); font-size: 13px; }
  .ws-pct { font-weight: 800; font-size: 18px; font-variant-numeric: tabular-nums; }
  .ws-goal { margin-top: 14px; max-width: 78ch; }
  .ws-when { margin-top: 6px; color: var(--muted); max-width: 78ch; }
  .k { font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; color: var(--muted); margin-right: 6px; }
  .tasks { list-style: none; padding: 0; margin: 16px 0 0; display: grid; gap: 0; }
  .task { border-top: 1px solid var(--line); padding: 14px 0; display: grid; gap: 6px; }
  .task-head { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: start; }
  .task-id { font-weight: 700; color: var(--muted); font-variant-numeric: tabular-nums; min-width: 52px; }
  .task-title { font-weight: 600; overflow-wrap: anywhere; }
  .task-done, .task-note, .task-shipped, .chips { margin-left: 62px; }
  .task-done { color: var(--muted); max-width: 80ch; }
  .task-note { color: var(--blocked); font-size: 13.5px; max-width: 80ch; }
  .task-shipped { color: var(--done); font-size: 13.5px; font-weight: 600; overflow-wrap: anywhere; }
  .task[data-status="done"] .task-title { color: var(--muted); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { font-size: 12px; border: 1px solid var(--line); border-radius: 999px; padding: 2px 9px; color: var(--muted); }
  .pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; border-radius: 999px; padding: 4px 10px; white-space: nowrap; }
  .glyph { width: 9px; height: 9px; display: inline-block; }
  .pill-done { color: var(--done); background: var(--done-soft); } .pill-done .glyph { border-radius: 50%; background: var(--done); }
  .pill-doing { color: var(--doing); background: var(--doing-soft); } .pill-doing .glyph { border-radius: 50%; border: 2px solid var(--doing); border-right-color: transparent; }
  .pill-blocked { color: var(--blocked); background: var(--blocked-soft); } .pill-blocked .glyph { background: var(--blocked); border-radius: 2px; }
  .pill-todo { color: var(--todo); background: var(--todo-soft); } .pill-todo .glyph { border-radius: 50%; border: 2px solid var(--todo); }
  .none { color: var(--muted); margin-top: 14px; }
  footer { margin-top: 36px; color: var(--muted); font-size: 13px; }
  @media (max-width: 560px) {
    .task-head { grid-template-columns: auto 1fr; } .task-head .pill { grid-column: 2; justify-self: start; }
    .task-done, .task-note, .task-shipped, .chips { margin-left: 0; }
    .ws { padding: 0 14px; } .hero-num { font-size: 32px; }
  }
  @media print { .tools { display: none; } .ws { break-inside: avoid; } details:not([open]) > *:not(summary) { display: block; } }
</style>
</head>
<body>
<div class="wrap">
  <h1>${esc(data.title)}</h1>
  <p class="intro">${esc(data.intro)}</p>

  <section class="card hero" aria-label="Overall progress">
    <div class="hero-top">
      <span class="hero-num">${all.done}<span style="color:var(--muted);font-weight:700"> / ${all.total}</span></span>
      <span class="hero-sub">tasks done · ${pct(all.done, all.total)}% · updated ${esc(data.updated)}</span>
    </div>
    ${bar(all)}
    <div class="legend">
      ${ORDER.map((s) => `<span><span class="dot dot-${s}"></span>${STATUS[s].label} <b>${all[s]}</b></span>`).join("")}
    </div>
  </section>

  <div class="grid2" style="margin-top:16px">
    <section class="card" aria-labelledby="h-now">
      <h2 id="h-now" style="margin-top:0">Now</h2>
      <ul class="list">
        ${next.map((t) => `<li><span class="id">${t.id}</span><span>${esc(t.title)} ${t.status === "doing" ? pill("doing") : ""}</span></li>`).join("") || "<li>Nothing queued.</li>"}
      </ul>
    </section>
    <section class="card" aria-labelledby="h-owner">
      <h2 id="h-owner" style="margin-top:0">Waiting on the owner</h2>
      <ul class="list">
        ${data.ownerNeeds.map((n) => `<li class="need" style="grid-template-columns:1fr"><span><b>${esc(n.need)}</b><span>${esc(n.why)}</span> <em>Unblocks ${n.unblocks.join(", ")}</em></span></li>`).join("")}
      </ul>
    </section>
  </div>

  <div class="tools" role="search">
    <div class="filters" role="group" aria-label="Filter by status">
      <button type="button" data-filter="all" aria-pressed="true">All</button>
      ${ORDER.map((s) => `<button type="button" data-filter="${s}" aria-pressed="false">${STATUS[s].label}</button>`).join("")}
    </div>
    <label class="sr" for="repo" style="position:absolute;left:-9999px">Repository</label>
    <select id="repo" aria-label="Filter by repository">
      <option value="">Every repository</option>
      ${Object.keys(data.repos).map((r) => `<option value="${r}">${r}</option>`).join("")}
    </select>
    <input id="q" type="search" placeholder="Search tasks" aria-label="Search tasks">
    <button type="button" class="linkbtn" id="toggle">Expand all</button>
  </div>

  ${wsHtml}

  <footer>
    Generated from <code>docs/tasklog/tasklog.json</code> by <code>pnpm tasklog</code>. The Markdown view is <code>TASKLOG.md</code>.
  </footer>
</div>
<script>
(function () {
  var status = "all", repo = "", q = "";
  var buttons = document.querySelectorAll("[data-filter]");
  var sections = document.querySelectorAll(".ws");
  function apply() {
    var filtering = status !== "all" || repo || q;
    sections.forEach(function (ws) {
      var shown = 0;
      ws.querySelectorAll(".task").forEach(function (t) {
        var ok = (status === "all" || t.dataset.status === status) &&
                 (!repo || t.dataset.repos.split(" ").indexOf(repo) !== -1) &&
                 (!q || t.dataset.text.indexOf(q) !== -1);
        t.hidden = !ok; if (ok) shown++;
      });
      ws.querySelector(".none").hidden = shown > 0;
      ws.hidden = filtering && shown === 0;
      if (filtering && shown > 0) ws.open = true;
    });
  }
  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      status = b.dataset.filter;
      buttons.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      apply();
    });
  });
  document.getElementById("repo").addEventListener("change", function (e) { repo = e.target.value; apply(); });
  document.getElementById("q").addEventListener("input", function (e) { q = e.target.value.trim().toLowerCase(); apply(); });
  var toggle = document.getElementById("toggle");
  toggle.addEventListener("click", function () {
    var open = toggle.textContent === "Expand all";
    sections.forEach(function (ws) { ws.open = open; });
    toggle.textContent = open ? "Collapse all" : "Expand all";
  });
  if (location.hash) { var el = document.getElementById(location.hash.slice(1)); if (el && el.tagName === "DETAILS") el.open = true; }
})();
</script>
</body>
</html>
`;
}

// --------------------------------------------------------------------- CLI
const [cmd, ...rest] = process.argv.slice(2);
const data = load();

if (cmd === "set") {
  const [id, status] = rest;
  const flag = (name) => { const i = rest.indexOf(`--${name}`); return i === -1 ? undefined : rest[i + 1]; };
  if (!STATUS[status]) throw new Error(`status must be one of ${Object.keys(STATUS).join(", ")}`);
  const task = data.workstreams.flatMap((ws) => ws.tasks).find((t) => t.id === id);
  if (!task) throw new Error(`no task ${id}`);
  task.status = status;
  const note = flag("note");
  if (note !== undefined) { if (note) task.notes = note; else delete task.notes; }
  if (status === "done") {
    const version = flag("version");
    if (!version) throw new Error(`"done" needs --version "<repo> <version>"`);
    task.done = { date: today(), version };
  } else delete task.done;
  data.updated = today();
  save(data);
  console.log(`${id} → ${STATUS[status].label}`);
}

validate(data);
const md = renderMd(data);
const html = renderHtml(data);

if (cmd === "--check") {
  const stale = [[OUT_MD, md], [OUT_HTML, html]].filter(([f, want]) => !fs.existsSync(f) || fs.readFileSync(f, "utf8") !== want);
  if (stale.length) {
    console.error(`Stale: ${stale.map(([f]) => path.relative(ROOT, f)).join(", ")} — run \`pnpm tasklog\`.`);
    process.exit(1);
  }
  console.log("Task log views are up to date.");
} else {
  fs.writeFileSync(OUT_MD, md);
  fs.writeFileSync(OUT_HTML, html);
  const c = tally(allTasks(data));
  console.log(`TASKLOG.md + docs/tasklog.html written — ${c.done}/${c.total} done, ${c.doing} in progress, ${c.todo} to do, ${c.blocked} waiting on the owner.`);
}
