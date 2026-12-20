import { Channel, invoke } from "@tauri-apps/api/core";
import { ask, open as pickFolder } from "@tauri-apps/plugin-dialog";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";

type Project = { id: string; name: string; path: string; tag: string; commands: string[]; selected: string[] };
type Config = { projects: Project[]; running: string[] };
type Worktree = { path: string; branch: string; target: string | null };
type GitInfo = { root: string; worktrees: Worktree[]; branches: string[] };
type Tile = {
  key: number;
  project: Project;
  command: string;
  el: HTMLElement;
  term: Terminal;
  fit: FitAddon;
  session: number | null; // backend PTY id while the process runs
  startedAt: number;
  exitCode: number | null;
  stopped: boolean; // the user stopped it, so a non-zero exit is not a failure
  pending: string[] | null; // input typed (or auto-replied by xterm) before the session id is known
};

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const icon = (d: string) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

let config: Config = { projects: [], running: [] };
let filter: string | null = null; // group name, or null for all
let selectedId: string | null = null;
let focused: Tile | null = null;
let tileKey = 0;
const tiles: Tile[] = [];
const branchOf = new Map<string, string>(); // project id -> checked-out branch, for git projects

const list = $<HTMLElement>("#projects");
const wall = $<HTMLElement>("#wall");
const statusLine = $<HTMLElement>("#status");
const editor = $<HTMLDialogElement>("#editor");
const runner = $<HTMLDialogElement>("#runner");
const filterBar = $<HTMLElement>("#filter");
const palette = $<HTMLDialogElement>("#palette");
const toast = $<HTMLElement>("#toast");

function notify(message: string) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout((notify as any).t);
  (notify as any).t = setTimeout(() => (toast.hidden = true), 5000);
}

async function save() {
  config.running = tiles.filter((t) => t.session !== null).map((t) => `${t.project.id}\t${t.command}`);
  try {
    await invoke("save_config", { config });
  } catch (e) {
    notify(`Could not save projects: ${e}`);
  }
}

// ---------- project list ----------

const failed = (t: Tile) => t.exitCode !== null && t.exitCode !== 0 && !t.stopped;

function lampOf(p: Project) {
  const own = tiles.filter((t) => t.project.id === p.id);
  if (own.some(failed)) return "fail";
  if (own.some((t) => t.session !== null && Date.now() - t.startedAt < 5000)) return "boot";
  if (own.some((t) => t.session !== null)) return "run";
  return "idle";
}

const groupNames = () => [...new Set(config.projects.map((p) => p.tag))].sort((a, b) => a.localeCompare(b));

function renderFilter() {
  const names = groupNames();
  if (filter !== null && !names.includes(filter)) filter = null;
  filterBar.hidden = names.length < 2;
  filterBar.innerHTML = [null, ...names]
    .map((g) => `<button ${g === null ? "" : `data-tag="${esc(g)}"`} aria-pressed="${g === filter}">${g === null ? "All" : esc(g)}</button>`)
    .join("");
  $("#groups").innerHTML = names.map((g) => `<option value="${esc(g)}"></option>`).join("");
}

const trunk = new Set(["main", "master", "develop", "dev"]);

/** Branch link shown before the path. Off-trunk branches are tinted so they stand out. */
function branchMeta(p: Project) {
  const b = branchOf.get(p.id);
  if (b === undefined) return "";
  return `<button class="branch${trunk.has(b) ? "" : " off"}" data-act="branch" title="On ${esc(b)}. Switch branch">${esc(b)}</button><span aria-hidden="true">·</span>`;
}

function renderList() {
  renderFilter();
  const shown = config.projects.filter((p) => filter === null || p.tag === filter);
  const groups: [string, Project[]][] = groupNames()
    .map((tag) => [tag, shown.filter((p) => p.tag === tag)] as [string, Project[]])
    .filter(([, ps]) => ps.length);
  list.innerHTML = groups.length
    ? groups
        .map(
          ([tag, ps]) => `<li class="group">${esc(tag)} · ${ps.length}</li>` +
            ps
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => {
                const live = tiles.some((t) => t.project.id === p.id && t.session !== null);
                const more = p.commands.some((c) => !isRunning(p, c)); // something left to start
                return `<li class="project${p.id === selectedId ? " selected" : ""}" data-id="${p.id}">
                  <span class="lamp ${lampOf(p)}" aria-hidden="true"></span>
                  <span class="info">
                    <button class="name" data-act="edit" title="Edit project">${esc(p.name)}</button>
                    <span class="meta">${branchMeta(p)}<button class="path" data-act="edit" tabindex="-1" title="${esc(p.path)}">${esc(p.path)}</button></span>
                  </span>
                  <span class="actions">
                    <button data-act="code" title="Open in VS Code">Code</button>
                    ${!live || more ? `<button data-act="start" class="${live ? "" : "primary"}">Start</button>` : ""}
                    ${live ? `<button data-act="stop">Stop</button>` : ""}
                  </span>
                </li>`;
              })
              .join("")
        )
        .join("")
    : `<li class="empty">${config.projects.length ? "No projects in this filter." : "No projects yet. Add your first one."}</li>`;
}

list.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest("button");
  const id = (e.target as HTMLElement).closest<HTMLElement>(".project")?.dataset.id;
  const project = config.projects.find((p) => p.id === id);
  if (!btn || !project) return;
  selectedId = project.id;
  const act = btn.dataset.act;
  if (act === "start") startProject(project);
  if (act === "stop") tiles.filter((t) => t.project.id === project.id).forEach(stopTile);
  if (act === "code") openInCode(project);
  if (act === "edit") openEditor(project);
  if (act === "branch") openBranches(project);
  renderList();
});

filterBar.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest("button");
  if (!b) return;
  filter = b.dataset.tag ?? null;
  renderList();
});

async function openInCode(p: Project) {
  try {
    await invoke("open_in_code", { path: p.path });
  } catch (e) {
    notify(String(e));
  }
}

// ---------- branches ----------

const branchDialog = $<HTMLDialogElement>("#branches");
const branchList = $<HTMLElement>("#branches-list");
let branchInfo: { project: Project; info: GitInfo } | null = null;

async function refreshBranches() {
  const before = JSON.stringify([...branchOf]);
  await Promise.all(
    config.projects.map(async (p) => {
      try {
        const b = await invoke<string>("git_branch", { path: p.path });
        branchOf.set(p.id, b === "HEAD" ? "detached" : b);
      } catch {
        branchOf.delete(p.id); // not a git folder
      }
    })
  );
  // Re-rendering replaces the list's buttons, which would eat a click made while focusing the window.
  if (JSON.stringify([...branchOf]) !== before) renderList();
}
window.addEventListener("focus", refreshBranches); // the branch may change outside the app

async function openBranches(p: Project) {
  let info: GitInfo;
  try {
    info = await invoke<GitInfo>("git_info", { path: p.path });
  } catch (e) {
    return notify(`Could not read branches: ${e}`);
  }
  branchInfo = { project: p, info };
  $("#branches-title").textContent = `${p.name}: branch`;
  const norm = (s: string) => s.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const here = (w: Worktree) => w.target !== null && norm(w.target) === norm(p.path);
  branchList.innerHTML =
    `<h3>Folders</h3>` +
    info.worktrees
      .map(
        (w, i) => `<button type="button" data-wt="${i}" ${here(w) ? "disabled" : ""}>
          <strong>${esc(w.branch)}${here(w) ? " · current" : ""}</strong><small title="${esc(w.path)}">${esc(w.path.split(/[\\/]/).pop()!)}</small></button>`
      )
      .join("") +
    `<h3>Branches without a folder</h3>` +
    (info.branches.length
      ? info.branches
          .map((b) => `<button type="button" data-branch="${esc(b)}"><strong>${esc(b)}</strong><small>Create a folder for it next to the repo</small></button>`)
          .join("")
      : `<p>None.</p>`);
  branchDialog.showModal();
}

/** Points the project at its folder inside worktree `w`, restarting its running terminals there. */
async function switchTo(p: Project, w: Worktree, restart: boolean) {
  let path = w.target;
  if (!path) {
    const dir = await pickFolder({ directory: true, defaultPath: w.path, title: `Pick ${p.name}'s folder on ${w.branch}` });
    if (typeof dir !== "string") return;
    path = dir;
  }
  p.path = path;
  renderList();
  branchDialog.close();
  if (restart) tiles.filter((t) => t.project.id === p.id && t.session !== null).forEach(restartTile);
  save();
  refreshBranches();
}

branchList.addEventListener("click", async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!btn || !branchInfo) return;
  const { project, info } = branchInfo;
  if (btn.dataset.wt) return switchTo(project, info.worktrees[Number(btn.dataset.wt)], true);
  const branch = btn.dataset.branch!;
  const folder = `${info.root.split(/[\\/]/).pop()}-${branch.replace(/[\\/]/g, "-")}`;
  if (!(await ask(`Create the folder ${folder} next to the repo, with ${branch} checked out?`, { title: "New worktree" }))) return;
  btn.disabled = true;
  $("small", btn).textContent = "Creating folder…";
  try {
    const dir = await invoke<string>("git_add_worktree", { root: info.root, branch });
    const fresh = await invoke<GitInfo>("git_info", { path: dir });
    const w = fresh.worktrees.find((x) => x.branch === branch);
    // A new folder has no dependencies yet, so don't restart running terminals into it.
    if (w) await switchTo(project, w, false);
    notify(`Created ${dir}. Install its dependencies (e.g. pnpm install) before starting.`);
  } catch (e) {
    btn.disabled = false;
    $("small", btn).textContent = String(e);
  }
});

// ---------- tiles ----------

function renderWall() {
  const n = tiles.length;
  wall.style.setProperty("--cols", String(Math.max(1, Math.ceil(Math.sqrt(n)))));
  wall.classList.toggle("has-focus", focused !== null);
  $<HTMLElement>("#wall-empty").hidden = n > 0;
  const running = tiles.filter((t) => t.session !== null).length;
  const failures = tiles.filter(failed).length;
  statusLine.textContent = n
    ? `${n} terminal${n === 1 ? "" : "s"} · ${running} running${failures ? ` · ${failures} failed` : ""}`
    : "No terminals";
  $<HTMLButtonElement>("#stop-all").disabled = running === 0;
  tiles.forEach((t, i) => {
    t.el.classList.toggle("focused", t === focused);
    t.el.dataset.state = t.session !== null ? (Date.now() - t.startedAt < 5000 ? "boot" : "run") : failed(t) ? "fail" : "idle";
    $<HTMLElement>(".slot", t.el).textContent = i < 9 ? String(i + 1) : "";
  });
  updateClocks();
}

function clock(ms: number) {
  const s = Math.floor(ms / 1000);
  return [s / 3600, (s % 3600) / 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, "0")).join(":");
}

function updateClocks() {
  for (const t of tiles) {
    $<HTMLElement>(".uptime", t.el).textContent =
      t.session !== null ? clock(Date.now() - t.startedAt) : t.exitCode === null ? "" : t.stopped ? "STOPPED" : `EXIT ${t.exitCode}`;
  }
}
setInterval(() => {
  updateClocks();
  // Boot -> run lamp after 5s needs a repaint.
  if (tiles.some((t) => t.session !== null && Date.now() - t.startedAt < 6000)) {
    renderWall();
    renderList();
  }
}, 1000);

function fitTile(t: Tile) {
  if (!t.el.offsetParent) return; // hidden while another tile is focused
  t.fit.fit();
  if (t.session !== null) invoke("resize_session", { id: t.session, cols: t.term.cols, rows: t.term.rows });
}

const isRunning = (p: Project, command: string) =>
  tiles.some((t) => t.project.id === p.id && t.command === command && t.session !== null);

function startProject(p: Project) {
  if (!p.commands.length) return notify(`${p.name} has no start command. Edit it to add one.`);
  if (p.commands.every((c) => isRunning(p, c))) return focusTile(tiles.find((t) => t.project.id === p.id)!);
  if (p.commands.length === 1) return runCommands(p, p.commands);
  openRunner(p);
}

/** Runs each command in its existing tile if it has one, otherwise in a new tile. */
function runCommands(p: Project, commands: string[]) {
  if (focused) unfocus(); // new tiles appear on the wall
  for (const command of commands) {
    const t = tiles.find((t) => t.project.id === p.id && t.command === command);
    if (!t) createTile(p, command);
    else if (t.session === null) restartTile(t);
  }
}

// ---------- start picker ----------

const runnerForm = $<HTMLFormElement>("#runner-form");
const runnerList = $<HTMLElement>("#runner-list");
let runnerFor: Project | null = null;

function openRunner(p: Project) {
  runnerFor = p;
  $("#runner-title").textContent = `Start ${p.name}`;
  const ticked = p.selected.filter((c) => p.commands.includes(c));
  if (!ticked.length) ticked.push(p.commands[0]);
  runnerList.innerHTML = p.commands
    .map((c) => {
      const live = isRunning(p, c);
      return `<label><input type="checkbox" value="${esc(c)}" ${live || ticked.includes(c) ? "checked" : ""} ${live ? "disabled" : ""} />
        <code>${esc(c)}</code>${live ? "<small>running</small>" : ""}</label>`;
    })
    .join("");
  runner.showModal();
  $<HTMLInputElement>("input:not(:disabled)", runnerList)?.focus();
}

runnerForm.addEventListener("keydown", (e) => {
  // Checkboxes don't submit on Enter by themselves.
  if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") (e.preventDefault(), runnerForm.requestSubmit());
});
runnerForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const p = runnerFor!;
  const boxes = [...runnerList.querySelectorAll<HTMLInputElement>("input")];
  const picked = boxes.filter((b) => b.checked && !b.disabled).map((b) => b.value);
  // Only remember a choice made from a cold start; adding to a running project is a one-off.
  if (picked.length && !boxes.some((b) => b.disabled)) p.selected = picked;
  runner.close();
  runCommands(p, picked);
  save();
});
$("#cancel-run").addEventListener("click", () => runner.close());

function createTile(project: Project, command: string) {
  const el = document.createElement("article");
  el.className = "tile";
  el.innerHTML = `
    <header class="placard">
      <span class="lamp" aria-hidden="true"></span>
      <span class="slot" title="Alt + number focuses this tile"></span>
      <strong>${esc(project.name)}</strong><code>${esc(command)}</code>
      <span class="uptime"></span>
      <span class="tile-actions">
        <button data-act="restart" title="Restart" aria-label="Restart">${icon("M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5")}</button>
        <button data-act="stop" title="Stop" aria-label="Stop">${icon("M6 6h12v12H6z")}</button>
        <button data-act="focus" title="Focus / back to wall (Esc)" aria-label="Focus">${icon("M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7")}</button>
        <button data-act="close" title="Close tile" aria-label="Close tile">${icon("M18 6 6 18M6 6l12 12")}</button>
      </span>
    </header>
    <div class="screen"></div>`;
  wall.append(el);

  const term = new Terminal({
    fontFamily: getComputedStyle(document.documentElement).getPropertyValue("--mono"),
    fontSize: 12,
    lineHeight: 1.25,
    scrollback: 5000,
    theme: termTheme(),
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open($(".screen", el));
  const tile: Tile = { key: tileKey++, project, command, el, term, fit, session: null, startedAt: 0, exitCode: null, stopped: false, pending: null };
  tiles.push(tile);

  term.onData((data) => {
    if (tile.pending) tile.pending.push(data);
    else if (tile.session !== null) invoke("write_session", { id: tile.session, data });
  });
  term.attachCustomKeyEventHandler((e) => !isAppShortcut(e));
  new ResizeObserver(() => requestAnimationFrame(() => fitTile(tile))).observe($(".screen", el));
  el.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest("button")?.dataset.act;
    if (act === "restart") restartTile(tile);
    if (act === "stop") stopTile(tile);
    if (act === "focus") focused === tile ? unfocus() : focusTile(tile);
    if (act === "close") closeTile(tile);
  });
  el.addEventListener("dblclick", (e) => {
    if ((e.target as HTMLElement).closest(".placard") && !(e.target as HTMLElement).closest("button")) focusTile(tile);
  });
  spawn(tile);
}

async function spawn(t: Tile) {
  fitTile(t);
  const onData = new Channel<ArrayBuffer | number[]>();
  onData.onmessage = (chunk) => t.term.write(chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : Uint8Array.from(chunk));
  const onExit = new Channel<number>();
  let exited = false; // a fast command can exit before spawn_session returns
  onExit.onmessage = (code) => {
    exited = true;
    if (code === 130 || code === 0xc000013a) t.stopped = true; // Ctrl+C exit (Unix shells / Windows)
    t.session = null;
    t.exitCode = code;
    const why = t.stopped ? "stopped" : `process exited with code ${code}`;
    t.term.write(`\r\n\x1b[2m— ${why} · Restart to run again —\x1b[0m\r\n`);
    renderWall();
    renderList();
    save();
  };
  t.exitCode = null;
  t.stopped = false;
  t.startedAt = Date.now();
  // Windows ConPTY asks for the cursor position before printing anything; xterm's reply must reach it.
  t.pending = [];
  try {
    const id = await invoke<number>("spawn_session", {
      cwd: t.project.path,
      command: t.command,
      cols: t.term.cols,
      rows: t.term.rows,
      onData,
      onExit,
    });
    if (!exited) {
      t.session = id;
      for (const data of t.pending) invoke("write_session", { id, data });
    }
  } catch (e) {
    t.exitCode = -1;
    t.term.write(`\x1b[31mCould not start: ${e}\x1b[0m\r\n`);
  }
  t.pending = null;
  renderWall();
  renderList();
  save();
}

function stopTile(t: Tile) {
  if (t.session !== null) t.stopped = true;
  if (t.session !== null) invoke("kill_session", { id: t.session });
}

async function restartTile(t: Tile) {
  if (t.session !== null) {
    const id = t.session;
    // Wait for the exit message so the old process releases its ports first.
    await new Promise<void>((resolve) => {
      const poll = setInterval(() => t.session !== id && (clearInterval(poll), resolve()), 50);
      invoke("kill_session", { id });
    });
  }
  t.term.reset();
  spawn(t);
}

function closeTile(t: Tile) {
  stopTile(t);
  t.term.dispose();
  t.el.remove();
  tiles.splice(tiles.indexOf(t), 1);
  if (focused === t) focused = null;
  renderWall();
  renderList();
  save();
}

function focusTile(t: Tile) {
  focused = t;
  renderWall();
  requestAnimationFrame(() => {
    fitTile(t);
    t.term.focus();
  });
}

function unfocus() {
  focused = null;
  renderWall();
  requestAnimationFrame(() => tiles.forEach(fitTile));
}

$("#stop-all").addEventListener("click", () => tiles.forEach(stopTile));

// ---------- keyboard ----------

// shortcut: Ctrl+K, Ctrl+N and Alt+1-9 never reach the shell, and Esc never reaches programs in focus view; make them configurable if a terminal app needs them.
function isAppShortcut(e: KeyboardEvent) {
  if (e.type !== "keydown") return false;
  if (e.ctrlKey && /^[kn]$/i.test(e.key)) return true;
  if (e.altKey && /^[1-9]$/.test(e.key)) return true;
  // Esc belongs to the terminal on the wall; in focus view it returns to the wall.
  return e.key === "Escape" && focused !== null;
}

window.addEventListener("keydown", (e) => {
  if (!isAppShortcut(e) || editor.open || palette.open || runner.open || branchDialog.open) return;
  e.preventDefault();
  if (e.key === "Escape") return unfocus();
  if (e.altKey) {
    const t = tiles[Number(e.key) - 1];
    if (t) focusTile(t);
    return;
  }
  e.key.toLowerCase() === "n" ? openEditor(null) : openPalette();
});

// ---------- command palette ----------

const paletteInput = $<HTMLInputElement>("#palette-input");
const paletteList = $<HTMLElement>("#palette-list");
let paletteIndex = 0;

function paletteMatches() {
  const q = paletteInput.value.trim().toLowerCase();
  return config.projects
    .filter((p) => !q || `${p.name} ${p.path} ${p.tag}`.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function renderPalette() {
  const items = paletteMatches();
  paletteIndex = Math.min(paletteIndex, Math.max(0, items.length - 1));
  paletteList.innerHTML = items.length
    ? items
        .map(
          (p, i) => `<li role="option" aria-selected="${i === paletteIndex}" data-id="${p.id}">
            <span class="lamp ${lampOf(p)}"></span><strong>${esc(p.name)}</strong>
            <small>${esc(p.path)}</small><em>${p.tag}</em></li>`
        )
        .join("")
    : `<li class="empty">No project matches “${esc(paletteInput.value)}”.</li>`;
}

function openPalette() {
  paletteInput.value = "";
  paletteIndex = 0;
  renderPalette();
  palette.showModal();
  paletteInput.focus();
}

function runPalette(item: Project | undefined, inCode: boolean) {
  if (!item) return;
  palette.close();
  inCode ? openInCode(item) : startProject(item);
  selectedId = item.id;
  renderList();
}

paletteInput.addEventListener("input", () => ((paletteIndex = 0), renderPalette()));
paletteInput.addEventListener("keydown", (e) => {
  const items = paletteMatches();
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    paletteIndex = (paletteIndex + (e.key === "ArrowDown" ? 1 : -1) + items.length) % Math.max(1, items.length);
    renderPalette();
  }
  if (e.key === "Enter") runPalette(items[paletteIndex], e.ctrlKey);
});
paletteList.addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).closest<HTMLElement>("[data-id]")?.dataset.id;
  runPalette(config.projects.find((p) => p.id === id), false);
});
palette.addEventListener("click", (e) => e.target === palette && palette.close());
$("#open-palette").addEventListener("click", openPalette);

// ---------- project editor ----------

const form = $<HTMLFormElement>("#editor-form");
let editing: Project | null = null;

function openEditor(p: Project | null) {
  editing = p;
  $("#editor-title").textContent = p ? `Edit ${p.name}` : "Add project";
  (form.elements.namedItem("name") as HTMLInputElement).value = p?.name ?? "";
  (form.elements.namedItem("path") as HTMLInputElement).value = p?.path ?? "";
  (form.elements.namedItem("tag") as HTMLInputElement).value = p?.tag ?? filter ?? "";
  (form.elements.namedItem("commands") as HTMLTextAreaElement).value = p?.commands.join("\n") ?? "";
  $<HTMLButtonElement>("#delete-project").hidden = !p;
  editor.showModal();
}

$("#add-project").addEventListener("click", () => openEditor(null));
$("#browse").addEventListener("click", async () => {
  const dir = await pickFolder({ directory: true, title: "Choose the project folder" });
  if (typeof dir !== "string") return;
  (form.elements.namedItem("path") as HTMLInputElement).value = dir;
  const name = form.elements.namedItem("name") as HTMLInputElement;
  if (!name.value) name.value = dir.split(/[\\/]/).filter(Boolean).pop() ?? "";
});
$("#cancel-edit").addEventListener("click", () => editor.close());

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(form);
  const values = {
    name: String(data.get("name")).trim(),
    path: String(data.get("path")).trim(),
    tag: String(data.get("tag")).trim(),
    commands: String(data.get("commands"))
      .split("\n")
      .map((c) => c.trim())
      .filter(Boolean),
  };
  if (editing) Object.assign(editing, values);
  else config.projects.push({ id: crypto.randomUUID(), selected: [], ...values });
  editor.close();
  renderList();
  save();
  refreshBranches(); // the folder may have changed
});

$("#delete-project").addEventListener("click", async () => {
  if (!editing) return;
  const gone = editing;
  const sure = await ask(`Remove ${gone.name} from the launcher? Its folder is not touched.`, { title: "Remove project", kind: "warning" });
  if (!sure) return;
  tiles.filter((t) => t.project.id === gone.id).forEach(closeTile);
  config.projects = config.projects.filter((p) => p !== gone);
  editor.close();
  renderList();
  save();
});

// ---------- theme & boot ----------

function termTheme() {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    background: v("--term-bg"),
    foreground: v("--term-fg"),
    cursor: v("--term-fg"),
    selectionBackground: v("--term-selection"),
    red: v("--fail"),
    green: v("--run"),
    yellow: v("--boot"),
    blue: v("--accent"),
    brightRed: "#ff7b72",
    brightGreen: "#56d364",
    brightYellow: "#e3b341",
    brightBlue: "#79a1ff",
    scrollbarSliderBackground: "rgba(53, 58, 69, .7)",
    scrollbarSliderHoverBackground: "rgba(74, 80, 94, .8)",
    scrollbarSliderActiveBackground: "rgba(91, 140, 255, .5)",
  };
}

(async () => {
  await invoke("kill_all");
  try {
    config = await invoke<Config>("load_config");
  } catch (e) {
    notify(`Could not read projects.json: ${e}`);
  }
  // Older saves stored the two fixed groups in lowercase.
  for (const p of config.projects) p.tag = ({ work: "Work", personal: "Personal" } as Record<string, string>)[p.tag] ?? p.tag;
  renderList();
  renderWall();
  refreshBranches();
  // Restore what was running when the app last closed. Older saves hold a bare project id: run all its commands.
  for (const entry of config.running) {
    const [id, command] = entry.split("\t");
    const p = config.projects.find((x) => x.id === id);
    if (p) runCommands(p, command ? [command] : p.commands);
  }
})();
