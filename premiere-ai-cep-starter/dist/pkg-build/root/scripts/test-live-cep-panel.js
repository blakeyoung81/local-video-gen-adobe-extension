#!/usr/bin/env node
/* Live-test the installed CEP panel through Premiere's remote debugging endpoint. */
const DEVTOOLS = process.env.CEP_DEVTOOLS || "http://127.0.0.1:8088/json/list";
const RUN_MUTATING = process.env.RUN_MUTATING === "1";
const OFFLINE_WORKFLOWS = process.env.OFFLINE_WORKFLOWS === "1";
const WORKFLOW_TIMEOUT_MS = Number(process.env.WORKFLOW_TIMEOUT_MS || 45000);

const workflowFeatures = [
  "captions",
  "chapter",
  "viral",
  "profanity",
  "podcast",
  "resize",
  "brolls",
  "silences",
  "repeat",
  "autozoom"
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connect() {
  const targets = await fetch(DEVTOOLS).then((res) => {
    if (!res.ok) throw new Error(`CEP DevTools returned HTTP ${res.status}`);
    return res.json();
  });
  const target = targets.find((item) => String(item.title || "").includes("Local Video Gen")) || targets[0];
  if (!target || !target.webSocketDebuggerUrl) {
    throw new Error("No Local Video Gen CEP panel found. Open the extension in Premiere first.");
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let nextId = 0;
  const pending = new Map();

  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const handlers = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handlers.reject(new Error(JSON.stringify(message.error)));
    else handlers.resolve(message.result);
  };

  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("Could not connect to CEP DevTools websocket."));
  });

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails;
      const exception = detail.exception || {};
      const pieces = [
        detail.text,
        exception.description,
        exception.value,
        detail.url ? `${detail.url}:${detail.lineNumber || 0}:${detail.columnNumber || 0}` : ""
      ].filter(Boolean);
      throw new Error(pieces.join(" | ") || JSON.stringify(detail));
    }
    return result.result ? result.result.value : undefined;
  }

  async function reload() {
    await send("Page.reload", { ignoreCache: true });
    await sleep(1600);
    await waitForRuntime(() => evaluate(`typeof window.LocalVideoGenPanel === "object"`), 8000);
  }

  return { target, ws, evaluate, reload };
}

async function waitForRuntime(fn, timeoutMs) {
  const started = Date.now();
  for (;;) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (_) {}
    if (Date.now() - started > timeoutMs) throw new Error("Timed out waiting for CEP runtime.");
    await sleep(250);
  }
}

function pass(name, detail) {
  console.log(`PASS ${name}${detail ? ` - ${detail}` : ""}`);
}

function fail(name, err) {
  const message = err && err.message ? err.message : String(err);
  console.error(`FAIL ${name} - ${message}`);
}

async function waitFor(page, expression, timeoutMs = WORKFLOW_TIMEOUT_MS) {
  const started = Date.now();
  for (;;) {
    const value = await page.evaluate(expression);
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error(`Timed out waiting for: ${expression}`);
    await sleep(500);
  }
}

async function setSafeDefaults(page) {
  await page.evaluate(`(() => {
    localStorage.removeItem("localVideoGen.settings");
    const endpoint = document.getElementById("endpoint");
    const prompt = document.getElementById("prompt");
    const destination = document.getElementById("destination");
    const uploadSource = document.getElementById("uploadSource");
    if (endpoint) endpoint.value = ${JSON.stringify(OFFLINE_WORKFLOWS ? "http://127.0.0.1:9/generate" : "http://127.0.0.1:8787/generate")};
    if (prompt) prompt.value = "live CEP button test from Premiere";
    if (destination) destination.value = ${JSON.stringify(RUN_MUTATING ? "insert" : "projectBin")};
    if (uploadSource) uploadSource.checked = false;
    return window.LocalVideoGenPanel && window.LocalVideoGenPanel.debugState ? window.LocalVideoGenPanel.debugState() : null;
  })()`);
}

async function assertNoRuntimeErrors(page, name) {
  const errors = await page.evaluate(`(window.__lvgErrors || []).slice()`);
  if (errors && errors.length) throw new Error(`${name} produced runtime errors: ${errors.join(" | ")}`);
}

async function testWorkflow(page, feature) {
  const safeFeature = JSON.stringify(feature);
  await page.evaluate(`window.LocalVideoGenPanel.openFeature(${safeFeature})`);
  const title = await waitFor(page, `document.getElementById("workflowTitle").textContent`);
  if (!title) throw new Error("Workflow title did not render.");

  if (feature === "silences" || feature === "repeat") {
    await page.evaluate(`(() => {
      const edit = document.getElementById("applyTimelineEdits");
      const markers = document.getElementById("addReviewMarkers");
      if (edit) edit.checked = ${RUN_MUTATING ? "true" : "false"};
      if (markers) markers.checked = true;
    })()`);
  }

  await page.evaluate(`document.getElementById("workflowRunBtn").click()`);
  const state = await waitFor(page, `(() => {
    const status = document.getElementById("workflowInlineStatus");
    const text = status ? status.textContent : "";
    if (/Complete\\./i.test(text) || /^Error:/i.test(text)) {
      return {
        text,
        className: status.className,
        debug: window.LocalVideoGenPanel.debugState ? window.LocalVideoGenPanel.debugState() : null
      };
    }
    return null;
  })()`);

  if (/^Error:/i.test(state.text)) throw new Error(state.text);
  await assertNoRuntimeErrors(page, feature);
  pass(`workflow:${feature}`, state.text);
}

async function testLocalGenButtons(page) {
  await page.evaluate(`window.LocalVideoGenPanel.openLocalGen()`);
  await waitFor(page, `!document.getElementById("dropStage").classList.contains("hidden")`);

  await page.evaluate(`document.getElementById("healthBtn").click()`);
  const health = await waitFor(page, `(() => {
    const text = document.getElementById("backendStatus").textContent;
    return /mock backend|ready/i.test(text) ? text : "";
  })()`, 8000);
  pass("localgen:check-backend", health);

  await page.evaluate(`document.getElementById("timelineSourceBtn").click()`);
  const sourceState = await waitFor(page, `(() => {
    const state = window.LocalVideoGenPanel.debugState ? window.LocalVideoGenPanel.debugState() : { jobState: document.getElementById("jobState").textContent, logTail: document.getElementById("log").textContent };
    if (state.jobState === "Error") return state;
    return state.source ? state : null;
  })()`, 8000).catch((err) => ({ error: err.message }));
  if (sourceState.error || sourceState.jobState === "Error") {
    console.log(`WARN localgen:use-timeline-clip - ${sourceState.error || sourceState.logTail || "No selected/playhead clip"}`);
  } else {
    pass("localgen:use-timeline-clip", sourceState.source.name || sourceState.source.path || "source attached");
  }

  await page.evaluate(`document.getElementById("autoZoomBtn").click()`);
  const zoomState = await waitFor(page, `(() => {
    const state = window.LocalVideoGenPanel.debugState ? window.LocalVideoGenPanel.debugState() : { jobState: document.getElementById("jobState").textContent, logTail: document.getElementById("log").textContent };
    if (state.jobState === "Done" || state.jobState === "Error") return state;
    return null;
  })()`, 8000).catch((err) => ({ error: err.message }));
  if (zoomState.error || zoomState.jobState === "Error") {
    console.log(`WARN localgen:auto-zoom - ${zoomState.error || zoomState.logTail || "No selected/playhead clip"}`);
  } else {
    pass("localgen:auto-zoom", "Motion scale call completed");
  }

  await page.evaluate(`(() => {
    document.getElementById("prompt").value = "mock generated Premiere import test";
    document.getElementById("destination").value = ${JSON.stringify(RUN_MUTATING ? "insert" : "projectBin")};
    document.getElementById("generateBtn").click();
  })()`);
  const generated = await waitFor(page, `(() => {
    const state = window.LocalVideoGenPanel.debugState ? window.LocalVideoGenPanel.debugState() : { jobState: document.getElementById("jobState").textContent, logTail: document.getElementById("log").textContent };
    if (state.jobState === "Done" || state.jobState === "Error") return state;
    return null;
  })()`, 18000);
  if (generated.jobState === "Error") throw new Error(generated.logTail || "Generate failed.");
  pass("localgen:generate", RUN_MUTATING ? "generated and inserted/imported" : "generated and imported to bin");

  await page.evaluate(`document.getElementById("viewBtn").click()`);
  const historyVisible = await page.evaluate(`!document.getElementById("historyPanel").classList.contains("hidden")`);
  if (!historyVisible) throw new Error("History panel did not open.");
  pass("localgen:view-history", "history panel opened");

  await page.evaluate(`document.getElementById("modelBtn").click()`);
  const modelVisible = await page.evaluate(`!document.getElementById("modelModal").classList.contains("hidden")`);
  if (!modelVisible) throw new Error("Model modal did not open.");
  pass("localgen:model-modal", "model selector opened");

  await assertNoRuntimeErrors(page, "localgen");
}

(async () => {
  const page = await connect();
  console.log(`Connected to ${page.target.title}: ${page.target.url}`);
  await page.reload();
  await setSafeDefaults(page);

  for (const feature of workflowFeatures) {
    try {
      await testWorkflow(page, feature);
    } catch (err) {
      fail(`workflow:${feature}`, err);
      process.exitCode = 1;
    }
  }

  if (OFFLINE_WORKFLOWS) {
    console.log("Skipping Local Video Gen composer checks in offline workflow mode.");
  } else {
    try {
      await testLocalGenButtons(page);
    } catch (err) {
      fail("localgen", err);
      process.exitCode = 1;
    }
  }

  page.ws.close();
})().catch((err) => {
  fail("live-cep", err);
  process.exit(1);
});
