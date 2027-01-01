// GENERATED FILE — do not edit. Source: ui/src/overview.js (+ shared ui/src/bridge.js).
// Rebuild with `node build/bundle.mjs`. A surface entry must be one classic
// script, so the bridge client is concatenated in front of the surface code.

// Demo Showcase — shared surface client.
//
// Every Multica surface runs as ONE classic script inside a sandboxed iframe
// with an opaque origin: no cookies, no localStorage, no direct network calls.
// The only capability the frame has is the private MessagePort the host hands
// it before this script runs; everything else — reading the issue, writing
// storage, invoking a hook — is a request over that port, which the host
// performs on the signed-in user's own session. The surface holds no credential
// and can never do more than the person looking at it.
//
// In a real plugin you would `import { multica } from "@multica/plugin-sdk"`.
// Like the other examples, this file inlines the SDK's shapes (context, issue +
// comments, storage.user, storage.workspace, data, hooks.invoke, ui.resize) so
// a surface needs nothing beyond `node build/bundle.mjs` concatenating this
// file with ui/src/panel.js or ui/src/page.js. The theme tokens the host pushes
// are applied to :root as CSS custom properties, which is what every rule below
// styles against.

const bridgePending = new Map();
const bridgePort = globalThis.__multicaPluginBridgePortV2;
let bridgeSequence = 0;

if (!(bridgePort instanceof MessagePort)) throw new Error("Multica surface bridge is unavailable");
delete globalThis.__multicaPluginBridgePortV2;
bridgePort.onmessage = (message) => {
  const payload = message.data;
  if (payload?.kind === "theme") return applyThemeTokens(payload.theme);
  const entry = bridgePending.get(payload?.id);
  if (!entry) return;
  bridgePending.delete(payload.id);
  clearTimeout(entry.timer);
  if (payload.ok) entry.resolve(payload.data);
  else entry.reject(Object.assign(new Error(payload.error), { status: payload.status }));
};
bridgePort.start();

function applyThemeTokens(theme) {
  for (const [name, value] of Object.entries(theme ?? {})) {
    document.documentElement.style.setProperty(name, value);
  }
}

// Same call shape and timeout as @multica/plugin-sdk's bridge.request.
function bridgeCall(method, path, body) {
  const id = `r${++bridgeSequence}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      bridgePending.delete(id);
      reject(Object.assign(new Error(`Multica did not answer ${method} ${path} in time`), { status: 408 }));
    }, 15000);
    bridgePending.set(id, { resolve, reject, timer });
    bridgePort.postMessage({ id, kind: "action", method, path, body });
  });
}

function resizeToContent() {
  // The host clamps this; asking for the content height is the normal case.
  bridgePort.postMessage({ id: `resize${Date.now()}`, kind: "ui.resize", height: document.body.scrollHeight + 16 });
}

function statusOf(error) {
  return error?.status ? `${error.message} (HTTP ${error.status})` : error?.message ?? String(error);
}

// Same call shapes as @multica/plugin-sdk + its extensions, inlined here.
function storageApi(scope) {
  return {
    list: async () => (await bridgeCall("GET", `/storage/${scope}`))?.keys ?? [],
    get: async (key) => {
      try {
        return (await bridgeCall("GET", `/storage/${scope}/${encodeURIComponent(key)}`))?.value ?? null;
      } catch (error) {
        if (error.status === 404) return null; // A missing key is an ordinary outcome.
        throw error;
      }
    },
    set: (key, value) => bridgeCall("PUT", `/storage/${scope}/${encodeURIComponent(key)}`, { value }),
    delete: (key) => bridgeCall("DELETE", `/storage/${scope}/${encodeURIComponent(key)}`),
  };
}

const multica = {
  context: { get: () => bridgeCall("GET", "/context") },
  issue: {
    get: (issueId) => bridgeCall("GET", `/issues/${encodeURIComponent(issueId)}`),
    comments: async (issueId) =>
      (await bridgeCall("GET", `/issues/${encodeURIComponent(issueId)}/comments`))?.comments ?? [],
    comment: (issueId, content) =>
      bridgeCall("POST", `/issues/${encodeURIComponent(issueId)}/comments`, { content }),
  },
  storage: { user: storageApi("user"), workspace: storageApi("workspace") },
  data: {
    list: async (entity) => (await bridgeCall("GET", `/data/${encodeURIComponent(entity)}`))?.items ?? [],
    get: (entity, id) => bridgeCall("GET", `/data/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`),
    create: (entity, fields) => bridgeCall("POST", `/data/${encodeURIComponent(entity)}`, fields),
    // PATCH, not PUT: the host applies only the fields present, and host-owned
    // columns (id, created_at) stay untouched.
    update: (entity, id, patch) =>
      bridgeCall("PATCH", `/data/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`, patch),
    delete: (entity, id) => bridgeCall("DELETE", `/data/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`),
  },
  hooks: {
    // The `ui` trigger: the surface asks the HOST to call the plugin's own
    // server, so the call is signed, rate limited, bounded to the granted
    // `net:` domains, and issued a short-lived callback token. A surface
    // fetching its own backend directly would have none of that.
    invoke: async (hookKey, input) => {
      const issue = (await multica.context.get()).issue;
      return bridgeCall("POST", `/hooks/${encodeURIComponent(hookKey)}`, {
        trigger: "ui",
        issue_id: issue?.id,
        input,
      });
    },
  },
  ui: { resize: resizeToContent },
};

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
