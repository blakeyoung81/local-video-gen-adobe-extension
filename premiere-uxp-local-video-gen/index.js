const entrypoints = require("uxp").entrypoints;
const { storage } = require("uxp");
const { applyZoomPunchInToSelectedClip } = require("./auto-zoom.js");

const TICKS_PER_SECOND = 254016000000;

const features = {
  silences: {
    title: "AutoCut Silences",
    copy: "Remove silences from the timeline",
    run: "Validate sections",
    steps: ["Define sections", "Silence rules", "Validate cuts"],
    kind: "silences"
  },
  podcast: {
    title: "AutoCut Podcast",
    copy: "Instantly edit podcasts",
    run: "Start podcast editing",
    steps: ["Speakers", "Cameras", "Edit podcast"],
    kind: "podcast"
  },
  captions: {
    title: "AutoCaptions",
    copy: "Add animated captions using AI",
    run: "Launch transcription",
    steps: ["Select Audio Language", "Customize Settings", "Launch"],
    kind: "language"
  },
  autozoom: {
    title: "AutoZoom",
    copy: "Automatically add zoom effects",
    run: "Apply Zoom",
    steps: ["Zoom Rhythm", "Triggers", "Apply"],
    kind: "autozoom"
  },
  repeat: {
    title: "AutoCut Repeat",
    copy: "Remove repetitive takes with AI",
    run: "Launch transcription",
    steps: ["Select Language", "Validate Repetitions", "Review"],
    kind: "language"
  },
  profanity: {
    title: "AutoProfanity Filter",
    copy: "Censor unwanted language automatically",
    run: "Scan language",
    steps: ["Select Language", "Filter Rules", "Apply"],
    kind: "language"
  },
  resize: {
    title: "AutoResize",
    copy: "Resize sequences for different platforms",
    run: "Resize sequence",
    steps: ["Preset", "Follow Subject", "Resize"],
    kind: "resize"
  },
  brolls: {
    title: "AutoB-Rolls",
    copy: "Automatically adds B-Roll with AI",
    run: "Detect B-Rolls",
    steps: ["Select Language", "B-Rolls sections", "Place B-Rolls"],
    kind: "brolls"
  },
  chapter: {
    title: "AutoChapters",
    copy: "Detect and add chapter markers automatically",
    run: "Detect Chapters",
    steps: ["Select Language", "Edit Chapters", "Add Markers"],
    kind: "language"
  },
  viral: {
    title: "AutoViral",
    copy: "Identify viral potential clips in long videos",
    run: "Detect viral clips",
    steps: ["Select Language", "Detection methods", "Export clips"],
    kind: "viral"
  }
};

let currentFeature = "silences";
let selectedRange = "entire";

function el(id) {
  return document.getElementById(id);
}

function setStatus(message) {
  const status = el("status");
  if (status) status.textContent = message;
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function languageSelect() {
  return `<label class="workflow-field"><span>Audio Language</span><select id="audioLanguage"><option>English</option><option>Auto detect</option><option>Spanish</option><option>French</option></select></label>`;
}

function choice(id, title, copy, checked = false) {
  return `<label class="workflow-choice${checked ? " selected" : ""}"><input id="${id}" type="checkbox"${checked ? " checked" : ""} /><strong>${escapeHtml(title)}</strong><span>${escapeHtml(copy)}</span></label>`;
}

function preset(id, value, title, copy, checked = false) {
  return `<label class="workflow-preset${checked ? " selected" : ""}"><input id="${id}" name="resizePreset" type="radio" value="${escapeHtml(value)}"${checked ? " checked" : ""} /><strong>${escapeHtml(title)}</strong><span>${escapeHtml(copy)}</span></label>`;
}

function renderOptions(featureId) {
  const feature = features[featureId];
  if (!feature) return "";
  if (feature.kind === "autozoom") {
    return [
      `<label class="workflow-field"><span>Zoom Rhythm</span><input id="zoomRhythm" type="range" min="1" max="5" value="3" /></label>`,
      `<div class="workflow-card-grid">${choice("zoomOnCut", "Cut", "Zoom on every timeline cut", true)}${choice("zoomOnSpeaking", "Speaking", "Zoom when speech resumes", false)}${choice("zoomOnEmotion", "Emotion (AI)", "Zoom at emotional moments", false)}${choice("zoomOnHighlight", "Highlight Meaning (AI)", "Zoom on key points", true)}</div>`,
      `<label class="workflow-field"><span>Max zoom</span><input id="workflowZoomScale" type="number" min="100" max="300" value="${escapeHtml(el("zoomScale")?.value || "130")}" /></label>`
    ].join("");
  }
  if (feature.kind === "resize") {
    return `<div class="preset-grid">${preset("presetVertical", "9:16", "TikTok, Shorts & Reels", "1080x1920", true)}${preset("presetYoutube", "16:9", "Youtube FHD", "1920x1080")}${preset("presetSquare", "1:1", "Twitter Square", "1920x1920")}</div><label class="workflow-field"><span>Follow Subject Speed</span><select id="followSpeed"><option>Fast</option><option>Normal</option><option>Slow</option><option>None</option></select></label>`;
  }
  if (feature.kind === "brolls") {
    return [
      languageSelect(),
      `<div class="workflow-card-grid">${choice("brollStock", "Stock Videos", "Search from stock or local bins", true)}${choice("brollGenerated", "AI Generated", "Generate inserts locally", true)}</div>`,
      `<div class="workflow-card-grid">${choice("placeBrolls", "Place B-Rolls", "Import and overlay inserts in Premiere", true)}${choice("reviewMarkers", "Review markers", "Add visible placement notes", true)}</div>`,
      `<label class="workflow-field"><span>Density</span><select id="brollDensity"><option>Balanced</option><option>Light</option><option>Heavy</option></select></label>`,
      `<label class="workflow-field"><span>Placement track</span><select id="brollVideoTrack"><option value="2">V2</option><option value="3">V3</option><option value="4">V4</option></select></label>`,
      `<label class="workflow-field"><span>Insert duration</span><select id="brollDuration"><option value="3">3s</option><option value="2">2s</option><option value="4">4s</option><option value="5">5s</option></select></label>`
    ].join("");
  }
  if (feature.kind === "podcast") {
    return `<label class="workflow-field"><span>Speaker A1</span><input id="speakerName1" value="Lina" /></label><label class="workflow-field"><span>Speaker A2</span><input id="speakerName2" value="James" /></label><label class="workflow-field"><span>Camera V1</span><input id="cameraSpeakers1" value="Lina" /></label><label class="workflow-field"><span>Camera V2</span><input id="cameraSpeakers2" value="James" /></label>`;
  }
  if (feature.kind === "viral") {
    return `${languageSelect()}<div class="workflow-card-grid">${choice("viralTranscript", "Transcript AI", "Find transcript hooks", true)}${choice("viralEmotion", "Emotion AI (beta)", "Find emotion spikes", true)}</div><label class="workflow-field"><span>Clip length</span><select id="clipLength"><option>30-60s</option><option>15-30s</option><option>60-90s</option></select></label>`;
  }
  if (feature.kind === "language") {
    const editChoice = featureId === "repeat" ? choice("applyTimelineEdits", "Apply timeline edits", "CEP path removes repeated ranges", true) : "";
    return `${languageSelect()}<div class="workflow-card-grid">${choice("aiPrimary", "Transcript AI", "Use local transcription context", true)}${choice("reviewMarkers", "Review markers", "Add visible timeline markers", true)}${editChoice}</div>`;
  }
  return `<div class="workflow-card-grid">${choice("silenceAnalyzed", "Analyzed sections", "Use detected quiet sections", true)}${choice("silenceIgnoreMusic", "Ignore music beds", "Avoid music-only dips", false)}${choice("applyTimelineEdits", "Apply timeline edits", "CEP path rebuilds selected clip ranges", true)}${choice("reviewMarkers", "Review markers", "Add visible timeline notes", true)}</div><label class="workflow-field"><span>Threshold</span><select id="silenceThreshold"><option>Balanced</option><option>Conservative</option><option>Aggressive</option></select></label>`;
}

function renderHome() {
  const grid = el("featureGrid");
  if (!grid) return;
  grid.innerHTML = Object.keys(features).map((id) => {
    const feature = features[id];
    return `<button class="feature-card" data-feature="${id}"><span class="feature-shot"></span><strong>${feature.title}</strong><em>${feature.copy}</em></button>`;
  }).join("");
}

function setRange(range) {
  selectedRange = range;
  el("entireBtn")?.classList.toggle("active", range === "entire");
  el("inOutBtn")?.classList.toggle("active", range === "inout");
}

function openHome() {
  el("homeView")?.classList.remove("hidden");
  el("workflowView")?.classList.add("hidden");
}

function openWorkflow(featureId) {
  const feature = features[featureId];
  if (!feature) return;
  currentFeature = featureId;
  el("homeView")?.classList.add("hidden");
  el("workflowView")?.classList.remove("hidden");
  el("workflowTitle").textContent = feature.title;
  el("workflowDescription").textContent = feature.copy;
  el("runBtn").textContent = feature.run;
  el("workflowSteps").innerHTML = feature.steps.map((step, index) => `<span class="${index === 0 ? "active" : ""}">${escapeHtml(step)}</span>`).join("");
  el("workflowOptions").innerHTML = renderOptions(featureId);
  setRange(selectedRange);
}

function readOptions() {
  const out = {};
  for (const input of Array.from(el("workflowOptions").querySelectorAll("input, select"))) {
    const key = input.id || input.name;
    if (!key) continue;
    if (input.type === "checkbox") out[key] = input.checked;
    else if (input.type === "radio") {
      if (input.checked) out[input.name] = input.value;
    } else out[key] = input.value;
  }
  return out;
}

function backendBase() {
  return String(el("endpoint")?.value || "").replace(/\/generate\/?$/i, "").replace(/\/$/, "");
}

async function requestWorkflow(payload) {
  const endpoint = el("endpoint")?.value || "http://localhost:8787/generate";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}`);
  const json = await response.json();
  if (json.status_url || json.job_id) return pollWorkflow(json.status_url || `${backendBase()}/jobs/${encodeURIComponent(json.job_id)}`);
  return json;
}

async function pollWorkflow(url) {
  for (;;) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Job returned HTTP ${response.status}`);
    const json = await response.json();
    const status = String(json.status || "").toLowerCase();
    setStatus(`${status || "processing"} ${Math.round(Number(json.progress || 0) * 100)}%`);
    if (status === "succeeded" || status === "completed" || json.markers || json.segments) return json;
    if (status === "failed" || status === "error" || status === "cancelled") throw new Error(json.error || "Workflow failed.");
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

async function getActiveSequence(app) {
  const project = await app.Project.getActiveProject();
  if (!project) throw new Error("No active project.");
  const sequence = await project.getActiveSequence();
  if (!sequence) throw new Error("No active sequence.");
  return sequence;
}

async function getActiveProjectAndSequence(app) {
  const project = await app.Project.getActiveProject();
  if (!project) throw new Error("No active project.");
  const sequence = await project.getActiveSequence();
  if (!sequence) throw new Error("No active sequence.");
  return { project, sequence };
}

function tickTimeFromSeconds(app, seconds) {
  const clean = Number(seconds) || 0;
  if (app.TickTime?.createWithSeconds) return app.TickTime.createWithSeconds(clean);
  return app.TickTime.createWithTicks(String(Math.round(clean * TICKS_PER_SECOND)));
}

function extFromUrl(url) {
  const clean = String(url || "").split("?")[0].split("#")[0];
  const match = clean.match(/\.(mp4|mov|m4v|webm|png|jpg|jpeg)$/i);
  return match ? match[1].toLowerCase() : "png";
}

function safeFileName(value, fallback) {
  const stem = String(value || fallback || "broll")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 46) || "broll";
  return stem;
}

async function addMarkerWithAvailableApi(sequence, marker) {
  const app = require("premierepro");
  const seconds = Number(marker.seconds ?? marker.start_seconds ?? marker.start ?? 0) || 0;
  const name = marker.name || marker.title || "LocalCut";
  const comment = marker.comment || marker.description || marker.text || "";

  if (app.Markers?.getMarkers && app.TickTime?.createWithSeconds) {
    const project = await app.Project.getActiveProject();
    const markers = app.Markers.getMarkers(sequence);
    const action = markers.createAddMarkerAction(
      name,
      "Comment",
      tickTimeFromSeconds(app, seconds),
      tickTimeFromSeconds(app, 0),
      comment
    );
    await project.executeTransaction((compoundAction) => {
      compoundAction.addAction(action);
    }, `Add ${name}`);
    return true;
  }

  if (typeof sequence.createMarker === "function") {
    const created = await sequence.createMarker(seconds);
    if (created?.setName) await created.setName(name);
    if (created?.setComments) await created.setComments(comment);
    return true;
  }

  if (sequence.markers?.createMarker) {
    const created = await sequence.markers.createMarker(seconds);
    if (created) {
      created.name = name;
      created.comments = comment;
    }
    return true;
  }

  throw new Error("Sequence marker API is unavailable in this Premiere UXP build.");
}

async function addWorkflowMarkers(markers) {
  const app = require("premierepro");
  const sequence = await getActiveSequence(app);
  let count = 0;
  for (const marker of markers) {
    await addMarkerWithAvailableApi(sequence, marker);
    count += 1;
  }
  return count;
}

async function resizeSequenceIfAvailable(preset) {
  const app = require("premierepro");
  const sequence = await getActiveSequence(app);
  if (typeof sequence.getSettings !== "function" || typeof sequence.setSettings !== "function") return false;
  const dimensions = preset === "16:9" ? [1920, 1080] : preset === "1:1" ? [1920, 1920] : [1080, 1920];
  const settings = await sequence.getSettings();
  settings.videoFrameWidth = dimensions[0];
  settings.videoFrameHeight = dimensions[1];
  await sequence.setSettings(settings);
  return true;
}

function collectActionSummary(result) {
  const actions = result.actions || [];
  const removable = actions.filter((action) => {
    const type = String(action.type || action.action || "").toLowerCase();
    return type === "remove" || type === "cut" || type === "delete" || type === "mute";
  });
  return removable.length;
}

function collectBrollAssets(result, payload) {
  const source = result.brolls || result.assets || result.placements || [];
  const defaultDuration = Math.max(1, Number(payload.workflow_options?.brollDuration || 3) || 3);
  return source.map((item, index) => {
    const ref = item.path || item.local_path || item.media_path || item.url || item.output_url || "";
    const seconds = Number(item.seconds ?? item.start_seconds ?? item.start ?? 0) || 0;
    const duration = Math.max(1, Number(item.duration_seconds ?? item.duration ?? defaultDuration) || defaultDuration);
    return {
      ref,
      seconds,
      duration,
      title: item.title || item.name || `B-Roll ${index + 1}`
    };
  }).filter((item) => item.ref);
}

async function downloadAssetToTemp(asset, index) {
  if (!/^https?:\/\//i.test(asset.ref)) return asset.ref;
  const response = await fetch(asset.ref);
  if (!response.ok) throw new Error(`B-roll asset download returned HTTP ${response.status}`);
  const arrayBuffer = await response.arrayBuffer();
  const { localFileSystem, formats } = storage;
  const folder = await localFileSystem.getTemporaryFolder();
  const name = `${safeFileName(asset.title, `broll-${index + 1}`)}-${Date.now()}-${index + 1}.${extFromUrl(asset.ref)}`;
  const file = await folder.createFile(name, { overwrite: true });
  await file.write(arrayBuffer, { format: formats.binary });
  return file.nativePath;
}

async function findProjectItemByPath(app, mediaPath) {
  if (app.ClipProjectItem?.findItemsMatchingMediaPath) {
    const matches = await app.ClipProjectItem.findItemsMatchingMediaPath(mediaPath, false);
    if (matches && matches.length) return matches[0];
  }

  const project = await app.Project.getActiveProject();
  const root = await project.getRootItem();
  const stack = [root];
  while (stack.length) {
    const item = stack.pop();
    if (!item) continue;
    try {
      const clipItem = app.ClipProjectItem?.cast ? app.ClipProjectItem.cast(item) : item;
      if (clipItem?.getMediaFilePath) {
        const path = await clipItem.getMediaFilePath();
        if (String(path || "").toLowerCase() === String(mediaPath).toLowerCase()) return item;
      }
    } catch (_) {}
    try {
      const folder = app.FolderItem?.cast ? app.FolderItem.cast(item) : item;
      if (folder?.getItems) {
        const children = await folder.getItems();
        for (const child of children || []) stack.push(child);
      }
    } catch (_) {}
  }
  return null;
}

async function importProjectItem(app, mediaPath) {
  const { project } = await getActiveProjectAndSequence(app);
  const root = await project.getRootItem();
  const imported = await project.importFiles([mediaPath], true, root, false);
  if (imported === false) throw new Error(`Premiere rejected import for ${mediaPath}`);
  const item = await findProjectItemByPath(app, mediaPath);
  if (!item) throw new Error(`Imported B-roll was not found in the project panel: ${mediaPath}`);
  return item;
}

async function placeBrolls(result, payload) {
  const assets = collectBrollAssets(result, payload);
  if (!assets.length) return 0;

  const app = require("premierepro");
  const { project, sequence } = await getActiveProjectAndSequence(app);
  if (!app.SequenceEditor?.getEditor) throw new Error("SequenceEditor is unavailable in this Premiere UXP build.");
  const editor = await app.SequenceEditor.getEditor(sequence);
  const videoTrackIndex = Math.max(0, Number(payload.workflow_options?.brollVideoTrack || 2) - 1);
  let placed = 0;

  const imported = [];
  for (let i = 0; i < assets.length; i += 1) {
    const mediaPath = await downloadAssetToTemp(assets[i], i);
    const projectItem = await importProjectItem(app, mediaPath);
    imported.push({ projectItem, asset: assets[i] });
  }

  await project.executeTransaction((compoundAction) => {
    for (const item of imported) {
      const time = tickTimeFromSeconds(app, item.asset.seconds);
      let action = null;
      try {
        action = editor.createOverwriteItemAction(item.projectItem, time, videoTrackIndex, -1);
      } catch (_) {
        action = editor.createOverwriteItemAction(item.projectItem, time, videoTrackIndex, 0);
      }
      compoundAction.addAction(action);
      placed += 1;
    }
  }, "Place Local Video Gen B-Rolls");

  return placed;
}

async function runWorkflow() {
  const feature = features[currentFeature];
  if (!feature) return;
  if (currentFeature === "autozoom") {
    const scale = Math.max(100, Number(el("workflowZoomScale")?.value || el("zoomScale")?.value || 130));
    setStatus("Applying Auto Zoom...");
    const result = await applyZoomPunchInToSelectedClip(scale);
    setStatus(`Auto Zoom applied at ${result.scale}%`);
    return;
  }

  const payload = {
    task: currentFeature,
    task_label: feature.title,
    prompt: el("prompt")?.value || `${feature.title} ${selectedRange}`,
    range: selectedRange,
    workflow_options: readOptions(),
    source: "premiere-uxp"
  };

  setStatus(`Running ${feature.title}...`);
  const result = await requestWorkflow(payload);
  const actionCount = collectActionSummary(result);
  let placedBrolls = 0;
  if (currentFeature === "resize") {
    try {
      await resizeSequenceIfAvailable(payload.workflow_options.resizePreset || "9:16");
    } catch (err) {
      setStatus(`Resize API fallback: ${err.message}`);
    }
  }
  if (currentFeature === "brolls" && payload.workflow_options.placeBrolls !== false) {
    placedBrolls = await placeBrolls(result, payload);
  }

  const markers = result.markers || result.segments || [{ seconds: 0, name: feature.title, comment: result.summary || "Workflow completed." }];
  const shouldAddMarkers = payload.workflow_options.reviewMarkers !== false && payload.workflow_options.addReviewMarkers !== false;
  const count = shouldAddMarkers ? await addWorkflowMarkers(markers) : 0;
  const actionCopy = actionCount ? ` ${actionCount} edit action(s) returned for CEP edit execution.` : "";
  const brollCopy = placedBrolls ? ` Placed ${placedBrolls} B-roll insert(s).` : "";
  setStatus(`${feature.title} complete.${brollCopy} Added ${count} marker(s).${actionCopy}`);
}

function wirePanel() {
  renderHome();
  el("featureGrid")?.addEventListener("click", (event) => {
    const card = event.target.closest("[data-feature]");
    if (card) openWorkflow(card.getAttribute("data-feature"));
  });
  el("backBtn")?.addEventListener("click", openHome);
  el("entireBtn")?.addEventListener("click", () => setRange("entire"));
  el("inOutBtn")?.addEventListener("click", () => setRange("inout"));
  el("runBtn")?.addEventListener("click", async () => {
    try {
      await runWorkflow();
    } catch (err) {
      setStatus(err.message || String(err));
    }
  });
  el("workflowOptions")?.addEventListener("click", (event) => {
    const card = event.target.closest(".workflow-choice,.workflow-preset");
    if (!card) return;
    setTimeout(() => {
      for (const item of Array.from(el("workflowOptions").querySelectorAll(".workflow-choice,.workflow-preset"))) {
        const input = item.querySelector("input");
        item.classList.toggle("selected", !!input?.checked);
      }
    }, 0);
  });
}

entrypoints.setup({
  panels: {
    localVideoGenPanel: {
      create() {
        wirePanel();
      },
      show() {
        wirePanel();
      }
    }
  }
});
