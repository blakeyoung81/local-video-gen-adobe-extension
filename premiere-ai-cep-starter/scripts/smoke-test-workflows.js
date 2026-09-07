#!/usr/bin/env node
/* Smoke-test the Local Video Gen backend workflow contract. */
const endpoint = process.env.ENDPOINT || "http://127.0.0.1:8787/generate";
const tasks = [
  "silences",
  "captions",
  "autozoom",
  "repeat",
  "profanity",
  "chapter",
  "brolls",
  "resize",
  "podcast",
  "viral"
];

function baseUrl() {
  return endpoint.replace(/\/generate\/?$/i, "").replace(/\/$/, "");
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`POST ${url} returned HTTP ${response.status}`);
  return response.json();
}

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} returned HTTP ${response.status}`);
  return response.json();
}

async function poll(statusUrl) {
  const started = Date.now();
  for (;;) {
    const json = await getJson(statusUrl);
    const status = String(json.status || "").toLowerCase();
    if (status === "succeeded" || status === "completed" || json.markers || json.segments) return json;
    if (status === "failed" || status === "error" || status === "cancelled") {
      throw new Error(json.error || `Workflow failed at ${statusUrl}`);
    }
    if (Date.now() - started > 15000) throw new Error(`Timed out polling ${statusUrl}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

async function runTask(task) {
  const queued = await postJson(endpoint, {
    prompt: `smoke test ${task}`,
    task,
    task_label: task,
    duration_seconds: 60,
    workflow_options: {
      resizePreset: "9:16",
      audioLanguage: "English"
    },
    source: "smoke-test"
  });
  const statusUrl = queued.status_url || (queued.job_id ? `${baseUrl()}/jobs/${encodeURIComponent(queued.job_id)}` : "");
  const result = statusUrl ? await poll(statusUrl) : queued;
  const markers = result.markers || result.segments || [];
  if (!markers.length) throw new Error(`${task} returned no markers or segments`);
  if ((task === "silences" || task === "repeat") && (!result.actions || !result.actions.length)) {
    throw new Error(`${task} returned no cut actions`);
  }
  if (task === "brolls") {
    if (!result.brolls || result.brolls.length < 2) throw new Error("brolls returned no placeable B-roll assets");
    for (const asset of result.brolls) {
      if (!asset.url && !asset.path) throw new Error("broll asset missing url/path");
      if (asset.url) {
        const assetResponse = await fetch(asset.url);
        if (!assetResponse.ok) throw new Error(`broll asset URL returned HTTP ${assetResponse.status}`);
        const type = assetResponse.headers.get("content-type") || "";
        if (!/image|video/i.test(type)) throw new Error(`broll asset URL returned unexpected content type ${type}`);
      }
    }
  }
  console.log(`OK ${task}: ${markers.length} marker(s)`);
}

(async () => {
  await getJson(`${baseUrl()}/health`);
  for (const task of tasks) {
    await runTask(task);
  }
  console.log("Workflow smoke tests passed.");
})().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
