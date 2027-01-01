// Demo Showcase — the project_overview_section surface: the acceptance overview card.
//
// A project_overview_section contributes a card to a page the host already
// renders — the project overview, below its resources section. No issue in
// context and no route of its own, so this card summarizes the acceptance
// state of the workspace: the host-managed checklist and the per-issue
// discussion counters. Same bridge, same theme tokens, same styling
// vocabulary — one plugin, one surface contract.

document.head.insertAdjacentHTML("beforeend", `<style>
.overview { padding: 12px 14px; display: grid; gap: 10px; }
.card { border: 1px solid var(--border); border-radius: var(--radius-card, 8px);
        background: var(--surface, var(--background)); padding: 12px; display: grid; gap: 8px; }
.card-title { font-weight: 600; }
.muted { color: var(--muted-foreground); font-size: var(--text-caption, 12px); }
.chip { justify-self: start; padding: 2px 8px; border: 1px solid var(--border);
        border-radius: var(--radius, 6px); font-size: var(--text-caption, 12px);
        color: var(--muted-foreground); }
.row { display: flex; gap: 8px; align-items: center; }
button { padding: 6px 10px; border: 1px solid var(--border); border-radius: var(--radius, 6px);
         background: var(--background); color: var(--foreground); font: inherit; cursor: pointer; }
button:hover { background: var(--surface-hover, var(--background)); }
</style>`);

const ENTITY = "checklist_item";

async function startOverview() {
  const root = document.getElementById("root");
  root.innerHTML = `
    <div class="overview">
      <div id="who" class="muted">Loading…</div>
      <div id="config" class="chip" hidden></div>
      <div class="card">
        <div class="card-title">Acceptance overview (project_overview_section)</div>
        <div id="checks" class="muted"></div>
        <div id="counters" class="muted"></div>
        <div class="row">
          <button id="refresh" type="button">Refresh</button>
        </div>
        <div class="muted">A section contributed to the project overview page, below its resources. The page is the host's; this card is the plugin's. Add checks on the console page; the counters move as comments arrive.</div>
      </div>
      <div id="status" class="muted" role="status"></div>
    </div>`;

  const status = (text) => { root.querySelector("#status").textContent = text; resizeToContent(); };

  async function load() {
    const checks = await multica.data.list(ENTITY);
    const required = checks.filter((item) => item.required_check === true).length;
    root.querySelector("#checks").textContent =
      `${checks.length} checklist item${checks.length === 1 ? "" : "s"} (${required} required before acceptance)`;
    const keys = (await multica.storage.workspace.list()).filter((entry) => entry.key.startsWith("discussion-"));
    let discussions = 0;
    for (const entry of keys) {
      const value = Number(await multica.storage.workspace.get(entry.key));
      if (Number.isFinite(value)) discussions += value;
    }
    root.querySelector("#counters").textContent =
      `${discussions} discussion${discussions === 1 ? "" : "s"} counted across ${keys.length} issue${keys.length === 1 ? "" : "s"}`;
    resizeToContent();
  }

  root.querySelector("#refresh").onclick = () => load().then(() => status("Refreshed."), (error) => status(statusOf(error)));

  try {
    const context = await multica.context.get();
    root.querySelector("#who").textContent = `${context.user.name} · ${context.workspace.name}`;
    const template = String(context.config.summary_template ?? "").split("\n")[0];
    const chip = root.querySelector("#config");
    chip.textContent = `config.summary_template = ${template ? `${template.slice(0, 60)}${template.length > 60 ? "…" : ""}` : "(unset)"}`;
    chip.hidden = false;
    await load();
    status("Ready.");
  } catch (error) {
    status(statusOf(error));
  }
  resizeToContent();
}

startOverview();
