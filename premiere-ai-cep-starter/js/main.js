(function () {
  var cs = new CSInterface();
  var activeAbort = null;
  var hostReady = false;
  var generationMode = "video";
  var currentFeature = "home";
  var selectedRange = "entire";
  var attachedSource = null;
  var storagePrefix = "localVideoGen.";
  var settingsKey = storagePrefix + "settings";
  var historyKey = storagePrefix + "history";
  var maxUploadBytes = 1900 * 1024 * 1024;

  var els = {
    hostStatus: document.getElementById("hostStatus"),
    sequenceStatus: document.getElementById("sequenceStatus"),
    backBtn: document.getElementById("backBtn"),
    homeView: document.getElementById("homeView"),
    workflowView: document.getElementById("workflowView"),
    workflowBackBtn: document.getElementById("workflowBackBtn"),
    workflowTitle: document.getElementById("workflowTitle"),
    workflowDescription: document.getElementById("workflowDescription"),
    workflowRangeCopy: document.getElementById("workflowRangeCopy"),
    workflowDurationLabel: document.getElementById("workflowDurationLabel"),
    workflowOptions: document.getElementById("workflowOptions"),
    workflowRunBtn: document.getElementById("workflowRunBtn"),
    workflowInlineStatus: document.getElementById("workflowInlineStatus"),
    workflowProgress: document.getElementById("workflowProgress"),
    processTitle: document.getElementById("processTitle"),
    processCopy: document.getElementById("processCopy"),
    processCount: document.getElementById("processCount"),
    processCancelBtn: document.getElementById("processCancelBtn"),
    entireTimelineBtn: document.getElementById("entireTimelineBtn"),
    inOutBtn: document.getElementById("inOutBtn"),
    backendStatus: document.getElementById("backendStatus"),
    composer: document.querySelector(".composer"),
    bottomStack: document.querySelector(".bottom-stack"),
    dropStage: document.getElementById("dropStage"),
    emptyState: document.getElementById("emptyState"),
    sourcePreview: document.getElementById("sourcePreview"),
    sourceThumb: document.getElementById("sourceThumb"),
    sourceIcon: document.getElementById("sourceIcon"),
    sourceTitle: document.getElementById("sourceTitle"),
    sourceMeta: document.getElementById("sourceMeta"),
    removeSourceBtn: document.getElementById("removeSourceBtn"),
    sourceFileInput: document.getElementById("sourceFileInput"),
    pickSourceBtn: document.getElementById("pickSourceBtn"),
    timelineSourceBtn: document.getElementById("timelineSourceBtn"),
    autoZoomBtn: document.getElementById("autoZoomBtn"),
    videoModeBtn: document.getElementById("videoModeBtn"),
    imageModeBtn: document.getElementById("imageModeBtn"),
    viewBtn: document.getElementById("viewBtn"),
    historyPanel: document.getElementById("historyPanel"),
    modelBtn: document.getElementById("modelBtn"),
    modelModal: document.getElementById("modelModal"),
    closeModelBtn: document.getElementById("closeModelBtn"),
    modelList: document.getElementById("modelList"),
    modelLabel: document.getElementById("modelLabel"),
    model: document.getElementById("model"),
    aspectRatio: document.getElementById("aspectRatio"),
    duration: document.getElementById("duration"),
    quality: document.getElementById("quality"),
    prompt: document.getElementById("prompt"),
    negativePrompt: document.getElementById("negativePrompt"),
    endpoint: document.getElementById("endpoint"),
    fps: document.getElementById("fps"),
    seed: document.getElementById("seed"),
    steps: document.getElementById("steps"),
    destination: document.getElementById("destination"),
    videoTrack: document.getElementById("videoTrack"),
    zoomScale: document.getElementById("zoomScale"),
    outputName: document.getElementById("outputName"),
    uploadSource: document.getElementById("uploadSource"),
    mediaInput: document.getElementById("mediaInput"),
    generateBtn: document.getElementById("generateBtn"),
    cancelBtn: document.getElementById("cancelBtn"),
    healthBtn: document.getElementById("healthBtn"),
    outputFolderBtn: document.getElementById("outputFolderBtn"),
    advancedSettings: document.getElementById("advancedSettings"),
    resetBtn: document.getElementById("resetBtn"),
    clearLogBtn: document.getElementById("clearLogBtn"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    historyList: document.getElementById("historyList"),
    jobState: document.getElementById("jobState"),
    jobPercent: document.getElementById("jobPercent"),
    progressFill: document.getElementById("progressFill"),
    log: document.getElementById("log")
  };

  var fieldIds = [
    "prompt",
    "negativePrompt",
    "endpoint",
    "model",
    "aspectRatio",
    "duration",
    "quality",
    "fps",
    "seed",
    "steps",
    "destination",
    "videoTrack",
    "zoomScale",
    "outputName",
    "uploadSource"
  ];

  var featureMap = {
    silences: {
      title: "AutoCut Silences",
      description: "Find low-energy sections and prepare silence removals from your selected range.",
      runLabel: "Validate sections",
      kind: "silences",
      steps: ["Define sections", "Silence rules", "Validate cuts"],
      processCopy: "Analyzing waveform and detecting removable silence...",
      options: [
        { id: "silenceThreshold", label: "Silence threshold", type: "select", values: ["Conservative", "Balanced", "Aggressive"] },
        { id: "minSilence", label: "Minimum silence", type: "select", values: ["0.3s", "0.5s", "1.0s"] },
        { id: "handleLength", label: "Handle length", type: "select", values: ["2 frames", "4 frames", "8 frames"] }
      ]
    },
    podcast: {
      title: "AutoCut Podcast",
      description: "Assign speaker audio and camera tracks, then prepare speaker-focused edits.",
      runLabel: "Start podcast editing",
      kind: "podcast",
      steps: ["Speakers", "Cameras", "Edit podcast"],
      processCopy: "Finding dead air, repeated sections, and pacing issues...",
      options: []
    },
    captions: {
      title: "AutoCaptions",
      description: "Prepare caption timing locally, or generate transcript captions when a local model runner is available.",
      runLabel: "Launch transcription",
      kind: "language",
      steps: ["Select Audio Language", "Customize Settings", "Launch"],
      processCopy: "Transcribing and timing captions...",
      options: []
    },
    autozoom: {
      title: "AutoZoom",
      description: "Apply a static zoom punch-in to the selected clip or the clip under the playhead.",
      runLabel: "Apply Zoom",
      kind: "autozoom",
      steps: ["Zoom Rhythm", "Triggers", "Apply"],
      processCopy: "Applying Motion scale keyframe to the target clip...",
      options: []
    },
    brolls: {
      title: "AutoB-Rolls",
      description: "Analyze the selected range and request B-roll ideas or generated inserts from your local runner.",
      runLabel: "Detect B-Rolls",
      kind: "brolls",
      steps: ["Select Language", "B-Rolls sections", "Place B-Rolls"],
      processCopy: "Reading transcript context and planning B-roll slots...",
      options: []
    },
    viral: {
      title: "AutoViral",
      description: "Find high-retention clips from a longer timeline and prepare short-form ranges.",
      runLabel: "Detect viral clips",
      kind: "viral",
      steps: ["Select Language", "Detection methods", "Export clips"],
      processCopy: "Scoring highlight moments and hook strength...",
      options: []
    },
    repeat: {
      title: "AutoCut Repeat",
      description: "Detect repetitive takes and identify the strongest version to keep.",
      runLabel: "Launch transcription",
      kind: "language",
      steps: ["Select Language", "Validate Repetitions", "Review"],
      processCopy: "Comparing repeated phrases and similar takes...",
      options: []
    },
    profanity: {
      title: "AutoProfanity Filter",
      description: "Detect unwanted language and prepare censor or cut actions.",
      runLabel: "Scan language",
      kind: "language",
      steps: ["Select Language", "Filter Rules", "Apply"],
      processCopy: "Transcribing and scanning for filtered terms...",
      options: [
        { id: "profanityAction", label: "Action", type: "select", values: ["Beep", "Mute", "Cut"] }
      ]
    },
    resize: {
      title: "AutoResize",
      description: "Create resized outputs for social platforms from the selected timeline range.",
      runLabel: "Resize sequence",
      kind: "resize",
      steps: ["Preset", "Follow Subject", "Resize"],
      processCopy: "Detecting focal points and building resize instructions...",
      options: []
    },
    chapter: {
      title: "AutoChapters",
      description: "Detect chapters from the selected range and add chapter markers to the active sequence.",
      runLabel: "Detect Chapters",
      kind: "language",
      steps: ["Select Language", "Edit Chapters", "Add Markers"],
      processCopy: "Finding chapter boundaries and preparing timeline markers...",
      options: []
    }
  };

  function log(message) {
    var time = new Date().toLocaleTimeString();
    els.log.textContent += "[" + time + "] " + message + "\n";
    els.log.scrollTop = els.log.scrollHeight;
  }

  function storageGet(key, fallback) {
    try {
      if (!window.localStorage) return fallback;
      var value = window.localStorage.getItem(key);
      return value === null || value === undefined ? fallback : value;
    } catch (_) {
      return fallback;
    }
  }

  function storageSet(key, value) {
    try {
      if (window.localStorage) window.localStorage.setItem(key, value);
    } catch (_) {}
  }

  function setHostStatus(label, state) {
    els.hostStatus.textContent = label;
    els.hostStatus.className = "host-chip " + (state || "warn");
  }

  function setBackendStatus(label, state) {
    els.backendStatus.textContent = label;
    els.backendStatus.className = "inline-status" + (state ? " " + state : "");
  }

  function setProgress(label, percent) {
    var clean = Math.max(0, Math.min(100, Number(percent) || 0));
    els.jobState.textContent = label || "Idle";
    els.jobPercent.textContent = Math.round(clean) + "%";
    els.progressFill.style.width = clean + "%";
    if (els.composer) {
      els.composer.classList.toggle("show-progress", label && label !== "Idle");
    }
  }

  function setWorkflowStatus(message, state) {
    if (!els.workflowInlineStatus) return;
    els.workflowInlineStatus.textContent = message || "Ready.";
    els.workflowInlineStatus.className = "workflow-inline-status" + (state ? " " + state : "");
  }

  function normalizeEndpoint(value) {
    return String(value || "")
      .trim()
      .replace(/^http:\/\/localhost(?=[:/]|$)/i, "http://127.0.0.1")
      .replace(/^https:\/\/localhost(?=[:/]|$)/i, "https://127.0.0.1");
  }

  function showHome() {
    currentFeature = "home";
    els.homeView.classList.remove("hidden");
    els.workflowView.classList.add("hidden");
    els.dropStage.classList.add("hidden");
    els.bottomStack.classList.add("hidden");
    els.historyPanel.classList.add("hidden");
    setProgress("Idle", 0);
  }

  function openLocalGen() {
    currentFeature = "localgen";
    els.homeView.classList.add("hidden");
    els.workflowView.classList.add("hidden");
    els.dropStage.classList.remove("hidden");
    els.bottomStack.classList.remove("hidden");
    els.historyPanel.classList.add("hidden");
    setProgress("Idle", 0);
  }

  function optionMarkup(option) {
    if (option.type === "number") {
      return '<label><span>' + escapeHtml(option.label) + '</span><input id="' + option.id + '" type="number" min="100" max="300" value="' + escapeHtml(option.value || "") + '" /></label>';
    }
    var options = option.values.map(function (value) {
      return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>';
    }).join("");
    return '<label><span>' + escapeHtml(option.label) + '</span><select id="' + option.id + '">' + options + '</select></label>';
  }

  function languageSelectMarkup() {
    return '' +
      '<label class="workflow-field workflow-field-wide">' +
        '<span>Audio Language</span>' +
        '<select id="audioLanguage">' +
          '<option value="English">🇬🇧 English</option>' +
          '<option value="Auto">Auto detect</option>' +
          '<option value="Spanish">Spanish</option>' +
          '<option value="French">French</option>' +
          '<option value="German">German</option>' +
        '</select>' +
      '</label>';
  }

  function optionCard(id, title, copy, checked) {
    return '' +
      '<label class="workflow-choice' + (checked ? " selected" : "") + '" data-choice-card>' +
        '<input id="' + id + '" type="checkbox"' + (checked ? " checked" : "") + ' />' +
        '<strong>' + escapeHtml(title) + '</strong>' +
        '<span>' + escapeHtml(copy) + '</span>' +
      '</label>';
  }

  function presetCard(id, value, title, copy, checked) {
    return '' +
      '<label class="workflow-preset' + (checked ? " selected" : "") + '" data-preset-card>' +
        '<input id="' + id + '" name="resizePreset" type="radio" value="' + escapeHtml(value) + '"' + (checked ? " checked" : "") + ' />' +
        '<strong>' + escapeHtml(title) + '</strong>' +
        '<span>' + escapeHtml(copy) + '</span>' +
      '</label>';
  }

  function renderLanguageWorkflow(featureId) {
    var extras = "";
    if (featureId === "profanity") {
      extras =
        '<div class="workflow-card-grid compact">' +
          optionCard("filterProfanity", "Profanity", "Mute or beep filtered language", true) +
          optionCard("filterSlurs", "Slurs", "Flag high-risk words for review", true) +
        '</div>' +
        '<label class="workflow-field workflow-field-wide"><span>Action</span><select id="profanityAction"><option>Beep</option><option>Mute</option><option>Cut</option></select></label>';
    }
    if (featureId === "captions") {
      extras =
        '<div class="workflow-card-grid compact">' +
          optionCard("captionKaraoke", "Animated", "Word-by-word social captions", true) +
          optionCard("captionGraphics", "Graphic layer", "Create editable caption markers", true) +
        '</div>';
    }
    if (featureId === "repeat") {
      extras =
        '<label class="workflow-field workflow-field-wide"><span>Repeat sensitivity</span><select id="repeatSensitivity"><option>Medium</option><option>High</option><option>Low</option></select></label>' +
        '<div class="workflow-card-grid compact">' +
          optionCard("applyTimelineEdits", "Apply timeline edits", "Remove repeat ranges from selected clip", false) +
          optionCard("addReviewMarkers", "Add review markers", "Leave visible timeline notes", true) +
        '</div>';
    }
    if (featureId === "chapter") {
      extras =
        '<label class="workflow-field workflow-field-wide"><span>Chapter density</span><select id="chapterDensity"><option>Balanced</option><option>Sparse</option><option>Detailed</option></select></label>';
    }
    return '<div class="workflow-mode language-mode">' + languageSelectMarkup() + extras + '</div>';
  }

  function renderAutoZoomWorkflow() {
    return '' +
      '<div class="workflow-mode zoom-mode">' +
        '<label class="rhythm-field workflow-field-wide">' +
          '<span>Zoom Rhythm</span>' +
          '<input id="zoomRhythm" type="range" min="1" max="5" step="1" value="3" />' +
        '</label>' +
        '<h3>Triggers</h3>' +
        '<p>Pick the events that fire a new zoom.</p>' +
        '<div class="workflow-card-grid">' +
          optionCard("zoomOnCut", "Cut", "Zoom on every timeline cut", true) +
          optionCard("zoomOnSpeaking", "Speaking", "Zoom when speech resumes or stops", false) +
          optionCard("zoomOnEmotion", "Emotion (AI)", "Zoom at emotional moments", false) +
          optionCard("zoomOnHighlight", "Highlight Meaning (AI)", "Zoom on key points identified by AI", true) +
        '</div>' +
        '<h3>Anchor point & Max Zoom</h3>' +
        '<p>Set the anchor point in the preview to change position.</p>' +
        '<div class="anchor-preview"><span></span><b></b></div>' +
        '<label class="workflow-field workflow-field-wide"><span>Max zoom</span><input id="workflowZoomScale" type="number" min="100" max="300" step="1" value="' + escapeHtml(els.zoomScale.value || "130") + '" /></label>' +
      '</div>';
  }

  function renderBrollWorkflow() {
    return '' +
      '<div class="workflow-mode broll-mode">' +
        languageSelectMarkup() +
        '<h3>B-Roll Sources</h3>' +
        '<p>Choose where to get B-Roll content.</p>' +
        '<div class="workflow-card-grid compact">' +
          optionCard("brollStock", "Stock Videos", "Search from local folders or stock libraries", true) +
          optionCard("brollGenerated", "AI Generated", "Generate inserts with the local model runner", true) +
        '</div>' +
        '<div class="workflow-card-grid compact">' +
          optionCard("placeBrolls", "Place B-Rolls", "Import and overlay detected inserts in Premiere", true) +
          optionCard("addReviewMarkers", "Add review markers", "Leave visible placement notes", true) +
        '</div>' +
        '<label class="workflow-field workflow-field-wide"><span>Density</span><select id="brollDensity"><option>Balanced</option><option>Light</option><option>Heavy</option></select></label>' +
        '<label class="workflow-field"><span>Placement track</span><select id="brollVideoTrack"><option value="2">V2</option><option value="3">V3</option><option value="4">V4</option></select></label>' +
        '<label class="workflow-field"><span>Insert duration</span><select id="brollDuration"><option value="3">3s</option><option value="2">2s</option><option value="4">4s</option><option value="5">5s</option></select></label>' +
      '</div>';
  }

  function renderResizeWorkflow() {
    return '' +
      '<div class="workflow-mode resize-mode">' +
        '<div class="preset-grid">' +
          presetCard("presetVertical", "9:16", "TikTok, Shorts & Reels", "1080x1920", true) +
          presetCard("presetYoutube", "16:9", "Youtube FHD", "1920x1080", false) +
          presetCard("presetSquare", "1:1", "Twitter Square", "1920x1920", false) +
        '</div>' +
        '<button type="button" class="add-preset" aria-label="Add custom preset">＋</button>' +
        '<h3>Follow Subject Speed</h3>' +
        '<p>You can choose the speed at which the camera follows the subject.</p>' +
        '<div class="radio-row">' +
          '<label><input type="radio" name="followSpeed" value="slow" /> Slow</label>' +
          '<label><input type="radio" name="followSpeed" value="normal" /> Normal</label>' +
          '<label><input type="radio" name="followSpeed" value="fast" checked /> Fast</label>' +
          '<label><input type="radio" name="followSpeed" value="none" /> None</label>' +
        '</div>' +
      '</div>';
  }

  function renderPodcastWorkflow() {
    return '' +
      '<div class="workflow-mode podcast-mode">' +
        '<h3>Speakers</h3>' +
        '<p>Assign each speaker an audio track and name them.</p>' +
        '<div class="assignment-list">' +
          '<label><select id="speakerTrack1"><option>Track A1</option><option>Track A2</option><option>Track A3</option></select><input id="speakerName1" value="Lina" /></label>' +
          '<label><select id="speakerTrack2"><option>Track A2</option><option>Track A1</option><option>Track A3</option></select><input id="speakerName2" value="James" /></label>' +
          '<label><select id="speakerTrack3"><option>Track A3</option><option>Track A1</option><option>Track A2</option></select><input id="speakerName3" value="Johnny" /></label>' +
        '</div>' +
        '<button type="button" class="ghost-add">+ Add Speaker</button>' +
        '<h3>Cameras</h3>' +
        '<p>Assign each camera a video track and select visible speakers.</p>' +
        '<div class="assignment-list">' +
          '<label><select id="cameraTrack1"><option>Track V1</option><option>Track V2</option><option>Track V3</option></select><input id="cameraSpeakers1" value="Lina" /></label>' +
          '<label><select id="cameraTrack2"><option>Track V2</option><option>Track V1</option><option>Track V3</option></select><input id="cameraSpeakers2" value="James" /></label>' +
          '<label><select id="cameraTrack3"><option>Track V3</option><option>Track V1</option><option>Track V2</option></select><input id="cameraSpeakers3" value="Johnny" /></label>' +
        '</div>' +
        '<button type="button" class="ghost-add">+ Add Camera</button>' +
      '</div>';
  }

  function renderSilenceWorkflow() {
    return '' +
      '<div class="workflow-mode silence-mode">' +
        '<div class="workflow-card-grid compact">' +
          optionCard("silenceAnalyzed", "Analyzed sections", "Use detected quiet sections", true) +
          optionCard("silenceIgnoreMusic", "Ignore music beds", "Avoid cutting low music sections", false) +
          optionCard("applyTimelineEdits", "Apply timeline edits", "Rebuild selected clip without removed ranges", false) +
          optionCard("addReviewMarkers", "Add review markers", "Keep a visible audit trail", true) +
        '</div>' +
        '<label class="workflow-field"><span>Silence threshold</span><select id="silenceThreshold"><option>Balanced</option><option>Conservative</option><option>Aggressive</option></select></label>' +
        '<label class="workflow-field"><span>Minimum silence</span><select id="minSilence"><option>0.5s</option><option>0.3s</option><option>1.0s</option></select></label>' +
      '</div>';
  }

  function renderViralWorkflow() {
    return '' +
      '<div class="workflow-mode viral-mode">' +
        languageSelectMarkup() +
        '<h3>Detection methods</h3>' +
        '<p>Choose the AI models you want to use.</p>' +
        '<div class="workflow-card-grid compact">' +
          optionCard("viralTranscript", "Transcript AI", "Find clips based on transcript hooks", true) +
          optionCard("viralEmotion", "Emotion AI (beta)", "Find clips based on emotion changes", true) +
        '</div>' +
        '<label class="workflow-field workflow-field-wide"><span>Clip length</span><select id="clipLength"><option>30-60s</option><option>15-30s</option><option>60-90s</option></select></label>' +
      '</div>';
  }

  function renderWorkflowOptions(featureId) {
    var feature = featureMap[featureId];
    if (!feature) return "";
    if (feature.kind === "autozoom") return renderAutoZoomWorkflow();
    if (feature.kind === "brolls") return renderBrollWorkflow();
    if (feature.kind === "resize") return renderResizeWorkflow();
    if (feature.kind === "podcast") return renderPodcastWorkflow();
    if (feature.kind === "silences") return renderSilenceWorkflow();
    if (feature.kind === "viral") return renderViralWorkflow();
    if (feature.kind === "language") return renderLanguageWorkflow(featureId);
    return (feature.options || []).map(optionMarkup).join("");
  }

  function setWorkflowSteps(feature) {
    var spans = document.querySelectorAll(".workflow-steps span");
    var steps = feature.steps || ["Define sections", "Parameters", "Review"];
    for (var i = 0; i < spans.length; i++) {
      spans[i].textContent = steps[i] || "";
      spans[i].classList.toggle("active", i === 0);
    }
  }

  function openWorkflow(featureId) {
    var feature = featureMap[featureId];
    if (!feature) return;
    currentFeature = featureId;
    els.homeView.classList.add("hidden");
    els.dropStage.classList.add("hidden");
    els.bottomStack.classList.add("hidden");
    els.historyPanel.classList.add("hidden");
    els.workflowView.classList.remove("hidden");
    els.workflowTitle.textContent = feature.title;
    els.workflowDescription.textContent = feature.description;
    els.workflowRangeCopy.textContent = "Update the timeline sections to be processed by " + feature.title + ".";
    els.workflowRunBtn.textContent = feature.runLabel;
    els.workflowOptions.className = "workflow-options workflow-options-" + (feature.kind || featureId);
    els.workflowOptions.innerHTML = renderWorkflowOptions(featureId);
    setWorkflowStatus("Ready. Click " + feature.runLabel + " to run " + feature.title + ".", "");
    setWorkflowSteps(feature);
    setWorkflowRange(selectedRange);
    syncSequenceSummary();
  }

  function openFeature(featureId) {
    if (featureId === "localgen") {
      openLocalGen();
      return;
    }
    openWorkflow(featureId);
  }

  function debugState() {
    return {
      currentFeature: currentFeature,
      hostReady: hostReady,
      generationMode: generationMode,
      selectedRange: selectedRange,
      endpoint: els.endpoint ? normalizeEndpoint(els.endpoint.value) : "",
      backendStatus: els.backendStatus ? els.backendStatus.textContent : "",
      workflowStatus: els.workflowInlineStatus ? els.workflowInlineStatus.textContent : "",
      jobState: els.jobState ? els.jobState.textContent : "",
      jobPercent: els.jobPercent ? els.jobPercent.textContent : "",
      source: attachedSource,
      errors: window.__lvgErrors || [],
      logTail: els.log ? els.log.textContent.split("\n").slice(-12).join("\n") : ""
    };
  }

  window.LocalVideoGenPanel = window.LocalVideoGenPanel || {};
  window.LocalVideoGenPanel.openFeature = openFeature;
  window.LocalVideoGenPanel.showHome = showHome;
  window.LocalVideoGenPanel.openLocalGen = openLocalGen;
  window.LocalVideoGenPanel.debugState = debugState;

  function setWorkflowRange(range) {
    selectedRange = range;
    els.entireTimelineBtn.classList.toggle("active", range === "entire");
    els.inOutBtn.classList.toggle("active", range === "inout");
  }

  function readWorkflowOptions() {
    var out = {};
    var inputs = els.workflowOptions.querySelectorAll("input, select");
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i];
      var key = input.id || input.name;
      if (!key) continue;
      if (input.type === "checkbox") {
        out[key] = !!input.checked;
      } else if (input.type === "radio") {
        if (input.checked) out[input.name || key] = input.value;
      } else {
        out[key] = input.value;
      }
    }
    return out;
  }

  function workflowResultIsComplete(json) {
    var status = String(json.status || json.state || "").toLowerCase();
    return status === "succeeded" ||
      status === "success" ||
      status === "completed" ||
      status === "complete" ||
      !!json.markers ||
      !!json.segments ||
      !!json.actions;
  }

  function durationTextToSeconds(value) {
    var parts = String(value || "").split(":").map(function (part) { return Number(part); });
    if (parts.length === 3) return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
    if (parts.length === 2) return (parts[0] * 60) + parts[1];
    return Number(value) || 60;
  }

  function currentWorkflowDurationSeconds() {
    var label = els.workflowDurationLabel ? els.workflowDurationLabel.textContent : "";
    return Math.max(20, durationTextToSeconds(label || "00:01:00"));
  }

  function secondsAt(duration, fraction, offset) {
    return Math.max(0, Math.min(duration - 1, Math.round((duration * fraction) + (offset || 0))));
  }

  function localWorkflowMarkers(task, payload, duration) {
    var title = payload.task_label || task || "Local workflow";
    if (task === "captions") {
      return [
        { seconds: 0, name: "Caption pass starts here", comment: "Premiere-only mode: add transcript/caption text here, or connect the local AI runner for automatic transcription." },
        { seconds: secondsAt(duration, 0.33), name: "Caption timing checkpoint", comment: "Review caption timing and graphic style." },
        { seconds: secondsAt(duration, 0.66), name: "Caption emphasis checkpoint", comment: "Mark important words or phrases." }
      ];
    }
    if (task === "chapter") {
      return [
        { seconds: 0, name: "Chapter 1: Opening", comment: "Premiere-only chapter scaffold." },
        { seconds: secondsAt(duration, 0.25), name: "Chapter 2: Main section", comment: "Rename after reviewing the timeline." },
        { seconds: secondsAt(duration, 0.5), name: "Chapter 3: Detail section", comment: "Rename after reviewing the timeline." },
        { seconds: secondsAt(duration, 0.75), name: "Chapter 4: Close", comment: "Rename after reviewing the timeline." }
      ];
    }
    if (task === "brolls") {
      return [
        { seconds: secondsAt(duration, 0.18), name: "B-Roll slot: context", comment: "Premiere-only marker. Drop stock/local B-roll here, or connect the runner for generated B-roll." },
        { seconds: secondsAt(duration, 0.45), name: "B-Roll slot: detail", comment: "Add a cutaway or supporting visual." },
        { seconds: secondsAt(duration, 0.72), name: "B-Roll slot: proof", comment: "Add a screen recording, close-up, or visual example." }
      ];
    }
    if (task === "resize") {
      var preset = payload.workflow_options && payload.workflow_options.resizePreset ? payload.workflow_options.resizePreset : "9:16";
      return [
        { seconds: 0, name: "AutoResize " + preset, comment: "Sequence resized locally in Premiere." },
        { seconds: secondsAt(duration, 0.5), name: "Reframe checkpoint", comment: "Review subject framing after resize." }
      ];
    }
    if (task === "podcast") {
      return [
        { seconds: 0, name: "Podcast edit map", comment: "Premiere-only setup marker from speaker/camera assignments." },
        { seconds: secondsAt(duration, 0.33), name: "Active speaker cut checkpoint", comment: "Review camera switch here." },
        { seconds: secondsAt(duration, 0.66), name: "Pacing checkpoint", comment: "Review pause/dead-air handling here." }
      ];
    }
    if (task === "viral") {
      return [
        { seconds: secondsAt(duration, 0.08), name: "Short-form candidate", comment: "Premiere-only marker. Connect the runner for transcript/emotion scoring." },
        { seconds: secondsAt(duration, 0.42), name: "Hook checkpoint", comment: "Review whether this section can become a short clip." },
        { seconds: secondsAt(duration, 0.7), name: "Highlight checkpoint", comment: "Review pacing and payoff." }
      ];
    }
    if (task === "profanity") {
      return [
        { seconds: secondsAt(duration, 0.35), name: "Language review checkpoint", comment: "Premiere-only marker. Connect the runner for automatic word detection." }
      ];
    }
    if (task === "repeat") {
      return [
        { seconds: secondsAt(duration, 0.22), name: "Repeat review candidate", comment: "Premiere-only candidate range. Enable Apply timeline edits only after reviewing." },
        { seconds: secondsAt(duration, 0.52), name: "Repeat review candidate", comment: "Possible alternate take or repeated idea." }
      ];
    }
    if (task === "silences") {
      return [
        { seconds: secondsAt(duration, 0.16), name: "Silence review candidate", comment: "Premiere-only candidate range. Connect the runner for audio analysis." },
        { seconds: secondsAt(duration, 0.44), name: "Silence review candidate", comment: "Possible dead-air cut with handles." },
        { seconds: secondsAt(duration, 0.7), name: "Silence review candidate", comment: "Possible low-energy section." }
      ];
    }
    return [{ seconds: 0, name: title, comment: "Premiere-only workflow marker." }];
  }

  function localWorkflowActions(task, duration) {
    if (task === "silences") {
      return [
        { type: "remove", start_seconds: secondsAt(duration, 0.16), end_seconds: secondsAt(duration, 0.16, 1), reason: "Premiere-only silence candidate" },
        { type: "remove", start_seconds: secondsAt(duration, 0.44), end_seconds: secondsAt(duration, 0.44, 1), reason: "Premiere-only dead-air candidate" },
        { type: "remove", start_seconds: secondsAt(duration, 0.7), end_seconds: secondsAt(duration, 0.7, 1), reason: "Premiere-only low-energy candidate" }
      ];
    }
    if (task === "repeat") {
      return [
        { type: "remove", start_seconds: secondsAt(duration, 0.22), end_seconds: secondsAt(duration, 0.22, 2), reason: "Premiere-only repeated-take candidate" },
        { type: "remove", start_seconds: secondsAt(duration, 0.52), end_seconds: secondsAt(duration, 0.52, 2), reason: "Premiere-only repeated-phrase candidate" }
      ];
    }
    return [];
  }

  function buildLocalWorkflowResult(payload, reason) {
    var task = payload.task || currentFeature;
    var duration = currentWorkflowDurationSeconds();
    var markers = localWorkflowMarkers(task, payload, duration);
    var actions = localWorkflowActions(task, duration);
    return {
      status: "succeeded",
      source: "premiere-native",
      task: task,
      summary: reason || "Completed with Premiere-native fallback.",
      markers: markers,
      actions: actions,
      segments: markers.map(function (marker) {
        return {
          start_seconds: marker.seconds,
          title: marker.name,
          description: marker.comment
        };
      })
    };
  }

  function prefersNativeWorkflow(task) {
    return task === "resize";
  }

  async function pollWorkflowJob(statusUrl) {
    if (!statusUrl) throw new Error("Backend started a workflow job but did not provide a status URL or job ID.");
    log("Polling workflow job: " + statusUrl);
    setWorkflowStatus("Backend accepted the job. Waiting for local runner results...", "busy");

    for (;;) {
      var json = await requestJson(statusUrl);
      var status = String(json.status || json.state || "").toLowerCase();
      var progress = normalizeProgress(json);
      if (progress) {
        setProgress(status || "Processing", Math.min(96, progress));
        setWorkflowStatus("Processing " + Math.round(Math.min(96, progress)) + "%...", "busy");
      }

      if (workflowResultIsComplete(json)) return json;

      if (status === "failed" || status === "error" || status === "cancelled" || status === "canceled") {
        throw new Error(json.error || json.message || "Workflow job failed.");
      }

      await delay(1200);
    }
  }

  function collectWorkflowMarkers(result, payload) {
    var markers = [];
    var candidates = [];
    if (result.markers && result.markers.length) candidates = result.markers;
    else if (result.segments && result.segments.length) candidates = result.segments;
    else if (result.actions && result.actions.length) candidates = result.actions;

    for (var i = 0; i < candidates.length; i++) {
      var item = candidates[i] || {};
      var seconds = item.seconds;
      if (seconds === undefined) seconds = item.start_seconds;
      if (seconds === undefined) seconds = item.start;
      if (seconds === undefined) seconds = item.time;
      seconds = Number(seconds);
      if (isNaN(seconds) || seconds < 0) seconds = 0;
      markers.push({
        seconds: seconds,
        name: item.name || item.title || payload.task_label || "LocalCut",
        comment: item.comment || item.comments || item.text || item.description || ""
      });
    }

    if (!markers.length) {
      markers.push({
        seconds: 0,
        name: payload.task_label || "LocalCut",
        comment: result.summary || "Workflow completed by local runner."
      });
    }
    return markers;
  }

  function collectCutActions(result) {
    var source = [];
    if (result && result.actions && result.actions.length) source = result.actions;
    else if (result && result.segments && result.segments.length) source = result.segments;

    var out = [];
    for (var i = 0; i < source.length; i++) {
      var item = source[i] || {};
      var type = String(item.type || item.action || "").toLowerCase();
      if (type && type !== "remove" && type !== "cut" && type !== "delete" && type !== "mute") continue;
      var start = item.start_seconds;
      if (start === undefined) start = item.start;
      if (start === undefined) start = item.seconds;
      var end = item.end_seconds;
      if (end === undefined) end = item.end;
      if (end === undefined && item.duration_seconds !== undefined) end = Number(start) + Number(item.duration_seconds);
      if (start === undefined || end === undefined) continue;
      out.push({
        type: type || "remove",
        start_seconds: Number(start),
        end_seconds: Number(end),
        reason: item.reason || item.comment || item.description || item.name || ""
      });
    }
    return out;
  }

  function collectBrollPlacements(result, payload) {
    var source = [];
    if (result && result.brolls && result.brolls.length) source = result.brolls;
    else if (result && result.assets && result.assets.length) source = result.assets;
    else if (result && result.placements && result.placements.length) source = result.placements;

    var durationOption = payload.workflow_options && payload.workflow_options.brollDuration ? Number(payload.workflow_options.brollDuration) : 3;
    if (isNaN(durationOption) || durationOption <= 0) durationOption = 3;

    var out = [];
    for (var i = 0; i < source.length; i++) {
      var item = source[i] || {};
      var ref = item.path || item.local_path || item.media_path || item.url || item.output_url || "";
      if (!ref) continue;
      var seconds = item.seconds;
      if (seconds === undefined) seconds = item.start_seconds;
      if (seconds === undefined) seconds = item.start;
      seconds = Number(seconds);
      if (isNaN(seconds) || seconds < 0) seconds = 0;
      var itemDuration = item.duration_seconds;
      if (itemDuration === undefined) itemDuration = item.duration;
      itemDuration = Number(itemDuration);
      if (isNaN(itemDuration) || itemDuration <= 0) itemDuration = durationOption;
      out.push({
        ref: ref,
        seconds: seconds,
        duration_seconds: itemDuration,
        title: item.title || item.name || "B-Roll " + (i + 1),
        prompt: item.prompt || item.description || item.comment || ""
      });
    }
    return out;
  }

  async function prepareBrollPlacements(result, payload) {
    var placements = collectBrollPlacements(result, payload);
    if (!placements.length) return [];
    if (!hasNode()) throw new Error("Open this panel from Premiere to download and place B-roll assets.");

    var resolved = [];
    for (var i = 0; i < placements.length; i++) {
      var placement = placements[i];
      var localPath = await resolveMediaReference(placement.ref);
      resolved.push({
        path: localPath,
        seconds: placement.seconds,
        duration_seconds: placement.duration_seconds,
        title: placement.title,
        prompt: placement.prompt
      });
      setProgress("Preparing B-Roll", 65 + Math.min(20, ((i + 1) / placements.length) * 20));
    }
    return resolved;
  }

  async function applyWorkflowResultToPremiere(result, payload) {
    if (!hostReady) await loadHostScript();
    if (!hostReady) {
      log("Workflow completed. Open inside Premiere to add timeline markers.");
      setWorkflowStatus("Backend completed, but Premiere host bridge is unavailable. Open this panel inside Premiere to apply timeline changes.", "bad");
      return;
    }
    var sourceLabel = result && result.source === "premiere-native" ? "Premiere-native workflow" : "Backend completed";
    setWorkflowStatus(sourceLabel + ". Applying result to Premiere...", "busy");

    if (payload.task === "resize") {
      var resizePreset = payload.workflow_options && payload.workflow_options.resizePreset ? payload.workflow_options.resizePreset : "9:16";
      try {
        var resizeResult = await evalHost("resizeActiveSequence", [resizePreset]);
        if (resizeResult.resized) log("Resized active sequence to " + resizePreset + " (" + resizeResult.width + "x" + resizeResult.height + ").");
      } catch (resizeErr) {
        log("Resize API unavailable; adding review markers instead: " + resizeErr.message);
      }
    }

    if (payload.task === "captions" && result && result.caption_path) {
      try {
        var captionImport = await evalHost("importMedia", [
          result.caption_path,
          "projectBin",
          "1"
        ]);
        if (captionImport) log("Imported caption sidecar: " + result.caption_path);
      } catch (captionErr) {
        log("Caption sidecar import failed; markers were still added: " + captionErr.message);
      }
    }

    var shouldApplyEdits = payload.workflow_options &&
      payload.workflow_options.applyTimelineEdits &&
      (payload.task === "silences" || payload.task === "repeat");
    if (shouldApplyEdits) {
      var cutActions = collectCutActions(result || {});
      if (cutActions.length) {
        try {
          var cutResult = await evalHost("applyCutPlanToSelectedClip", [JSON.stringify(cutActions)]);
          if (cutResult.edited) {
            log("Applied timeline edit plan to " + (cutResult.name || "selected clip") + ": " + cutResult.segments + " kept segment(s), " + cutResult.removed + " removed range(s).");
          } else {
            log(cutResult.message || "No timeline edits were applied.");
          }
        } catch (cutErr) {
          log("Cut-plan edit failed; adding review markers instead: " + cutErr.message);
        }
      } else {
        log((result && result.source === "premiere-native" ? "Local workflow" : "Backend") + " did not return removable action ranges; adding review markers instead.");
      }
    }

    var shouldPlaceBrolls = payload.task === "brolls" &&
      (!payload.workflow_options || payload.workflow_options.placeBrolls !== false);
    if (shouldPlaceBrolls) {
      try {
        var brollPlacements = await prepareBrollPlacements(result || {}, payload || {});
        if (brollPlacements.length) {
          var brollTrack = payload.workflow_options && payload.workflow_options.brollVideoTrack ? payload.workflow_options.brollVideoTrack : "2";
          var brollResult = await evalHost("placeBrolls", [JSON.stringify(brollPlacements), brollTrack]);
          if (brollResult.placed) {
            log("Placed " + brollResult.count + " B-roll insert(s) on " + (brollResult.track || ("V" + brollTrack)) + ".");
          } else {
            log(brollResult.message || "No B-roll inserts were placed.");
          }
        } else {
          log((result && result.source === "premiere-native" ? "Local workflow" : "Backend") + " did not return B-roll assets; adding review markers instead.");
        }
      } catch (brollErr) {
        log("B-roll placement failed; adding review markers instead: " + brollErr.message);
      }
    }

    var markers = collectWorkflowMarkers(result || {}, payload || {});
    var shouldAddMarkers = !payload.workflow_options || payload.workflow_options.addReviewMarkers !== false;
    if (shouldAddMarkers) {
      var response = await evalHost("addWorkflowMarkers", [
        JSON.stringify(markers),
        payload.task_label || "LocalCut"
      ]);
      log("Added " + (response.count || markers.length) + " " + (payload.task_label || "workflow") + " marker(s) to Premiere.");
      setWorkflowStatus("Complete. Added " + (response.count || markers.length) + " marker(s) to Premiere.", "ok");
    } else {
      setWorkflowStatus("Complete. Review markers were disabled for this run.", "ok");
    }
  }

  async function runWorkflowFeature() {
    if (currentFeature === "autozoom") {
      var workflowScale = document.getElementById("workflowZoomScale");
      if (workflowScale) els.zoomScale.value = workflowScale.value || "130";
      await applyAutoZoom();
      return;
    }

    var feature = featureMap[currentFeature];
    var settings = getSettings();
    var payload = buildPayload(settings);
    payload.task = currentFeature;
    payload.task_label = feature ? feature.title : currentFeature;
    if (!payload.prompt) payload.prompt = payload.task_label + " " + selectedRange;
    payload.range = selectedRange;
    payload.workflow_options = readWorkflowOptions();
    payload.sequence = els.sequenceStatus ? els.sequenceStatus.textContent : "";

    var result = null;

    if (prefersNativeWorkflow(currentFeature)) {
      log("Running " + payload.task_label + " directly in Premiere. No backend required.");
      result = buildLocalWorkflowResult(payload, "Ran directly in Premiere. No backend required.");
    } else {
      try {
        if (!settings.endpoint) throw new Error("No backend endpoint configured.");
        log("Sending " + payload.task_label + " request to backend...");
        setWorkflowStatus("Submitting " + payload.task_label + " to the local backend...", "busy");
        var response = await requestGeneration(settings.endpoint, payload, settings);
        if (response.contentType.indexOf("application/json") !== -1) {
          var json = await response.json();
          result = workflowResultIsComplete(json) ? json : await pollWorkflowJob(parseJobInfo(json).statusUrl);
        } else {
          throw new Error("Workflow backend must return JSON with markers or a status URL.");
        }
      } catch (backendErr) {
        log("Backend unavailable for " + payload.task_label + "; using Premiere-native fallback: " + backendErr.message);
        setWorkflowStatus("Backend unavailable. Running Premiere-native fallback...", "busy");
        result = buildLocalWorkflowResult(payload, "Backend unavailable; used Premiere-native fallback.");
      }
    }

    var markerCount = (result.markers && result.markers.length) || (result.segments && result.segments.length) || 0;
    if (result.missing_capabilities) {
      setWorkflowStatus("Local runner needs ffmpeg/Whisper for real analysis. Adding fallback review items...", "busy");
      log("Missing analysis capability: " + (result.summary || "Install ffmpeg and Whisper."));
    } else {
      setWorkflowStatus((result.source === "premiere-native" ? "Local fallback prepared " : "Backend returned ") + markerCount + " timeline item(s). Applying in Premiere...", "busy");
    }
    await applyWorkflowResultToPremiere(result, payload);
    setProgress("Done", 100);
  }

  async function runWorkflowWithOverlay() {
    var feature = featureMap[currentFeature];
    els.processTitle.textContent = feature ? feature.title : "Processing";
    els.processCopy.textContent = feature ? feature.processCopy : "Processing clips...";
    els.processCount.textContent = "1/4";
    els.workflowProgress.classList.remove("hidden");
    setWorkflowStatus("Starting " + (feature ? feature.title : "workflow") + "...", "busy");
    try {
      await runWorkflowFeature();
      els.processCount.textContent = "4/4";
      els.processCopy.textContent = "Complete.";
      setTimeout(function () { els.workflowProgress.classList.add("hidden"); }, 700);
    } catch (err) {
      els.workflowProgress.classList.add("hidden");
      setWorkflowStatus("Error: " + (err.message || String(err)), "bad");
      throw err;
    }
  }

  function quoteForExtendScript(value) {
    return String(value)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, "\\\"")
      .replace(/\r/g, "")
      .replace(/\n/g, "\\n");
  }

  function evalRaw(script) {
    return new Promise(function (resolve, reject) {
      cs.evalScript(script, function (raw) {
        if (raw === "EvalScript error.") {
          reject(new Error(raw));
          return;
        }
        resolve(raw || "");
      });
    });
  }

  function evalHost(functionName, args) {
    args = args || [];
    var call = "$._localVideoGen." + functionName + "(" + args.map(function (arg) {
      return '"' + quoteForExtendScript(arg) + '"';
    }).join(",") + ")";

    return evalRaw(call).then(function (raw) {
      try {
        var parsed = JSON.parse(raw || "{}");
        if (parsed.ok) return parsed;
        throw new Error(parsed.error || raw || "Unknown host error");
      } catch (err) {
        if (err.message && err.message !== raw) throw err;
        throw new Error("Could not parse host response: " + raw);
      }
    });
  }

  function getExtensionRoot() {
    if (typeof SystemPath !== "undefined" && cs.getSystemPath) {
      return cs.getSystemPath(SystemPath.EXTENSION);
    }
    if (window.location.protocol === "file:") {
      return decodeURIComponent(window.location.pathname.replace(/\/index\.html$/i, ""));
    }
    return "";
  }

  function loadHostScript() {
    var root = getExtensionRoot();
    if (!root) {
      setHostStatus("Open in Premiere", "warn");
      log("Running outside CEP. Timeline and import actions are available in Premiere.");
      return Promise.resolve(false);
    }

    var jsxPath = root.replace(/\\/g, "/") + "/jsx/host.jsx";
    return evalRaw('$.evalFile("' + quoteForExtendScript(jsxPath) + '"); "loaded";')
      .then(function () { return evalHost("ping", []); })
      .then(function (result) {
        hostReady = true;
        setHostStatus(result.host || "Premiere ready", "ok");
        log("Premiere host bridge loaded.");
        return true;
      })
      .catch(function (err) {
        hostReady = false;
        setHostStatus("Host unavailable", "warn");
        log("Host bridge not available: " + err.message);
        return false;
      });
  }

  function nodeRequire(name) {
    if (typeof require !== "function") {
      throw new Error("Node.js is not enabled in this CEP panel. Open from Premiere to save, upload, and import media.");
    }
    return require(name);
  }

  function hasNode() {
    return typeof require === "function";
  }

  function ensureOutputDir() {
    var os = nodeRequire("os");
    var fs = nodeRequire("fs");
    var path = nodeRequire("path");
    var dir = path.join(os.homedir(), "Movies", "LocalVideoGen");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  function basename(filePath) {
    return String(filePath || "").split(/[\\/]/).pop() || "source";
  }

  function sanitizeName(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "generated";
  }

  function getOutputBaseName() {
    return sanitizeName(els.outputName.value || els.prompt.value || "generated");
  }

  function extFromUrl(url) {
    var clean = String(url).split("?")[0].split("#")[0];
    var match = clean.match(/\.(mp4|mov|m4v|wav|mp3|png|jpg|jpeg|webm)$/i);
    return match ? match[1].toLowerCase() : "mp4";
  }

  function extFromContentType(contentType) {
    var clean = String(contentType || "").toLowerCase();
    if (clean.indexOf("quicktime") !== -1) return "mov";
    if (clean.indexOf("webm") !== -1) return "webm";
    if (clean.indexOf("png") !== -1) return "png";
    if (clean.indexOf("jpeg") !== -1 || clean.indexOf("jpg") !== -1) return "jpg";
    if (clean.indexOf("wav") !== -1) return "wav";
    if (clean.indexOf("mpeg") !== -1 || clean.indexOf("mp3") !== -1) return "mp3";
    return "mp4";
  }

  function uniqueOutputPath(ext) {
    var path = nodeRequire("path");
    return path.join(ensureOutputDir(), getOutputBaseName() + "-" + Date.now() + "." + (ext || "mp4"));
  }

  function saveBufferToFile(bytes, ext) {
    var fs = nodeRequire("fs");
    var outPath = uniqueOutputPath(ext || "mp4");
    fs.writeFileSync(outPath, Buffer.from(bytes));
    return outPath;
  }

  function copyLocalFile(sourcePath) {
    var fs = nodeRequire("fs");
    var path = nodeRequire("path");
    if (!fs.existsSync(sourcePath)) throw new Error("Local file does not exist: " + sourcePath);
    var ext = path.extname(sourcePath).replace(".", "") || "mp4";
    var outPath = uniqueOutputPath(ext);
    fs.copyFileSync(sourcePath, outPath);
    return outPath;
  }

  function requestWithFetch(url, options) {
    options = options || {};
    if (activeAbort) options.signal = activeAbort.signal;
    return fetch(url, options);
  }

  function requestWithNode(url, options) {
    url = normalizeEndpoint(url);
    options = options || {};
    return new Promise(function (resolve, reject) {
      var urlModule = nodeRequire("url");
      var parsed = urlModule.parse(url);
      var transport = parsed.protocol === "https:" ? nodeRequire("https") : nodeRequire("http");
      var body = options.body ? Buffer.from(options.body) : null;
      var headers = options.headers || {};
      if (body && !headers["Content-Length"]) headers["Content-Length"] = body.length;

      var req = transport.request({
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.path,
        method: options.method || "GET",
        headers: headers
      }, function (response) {
        var chunks = [];
        response.on("data", function (chunk) { chunks.push(chunk); });
        response.on("end", function () {
          resolve({
            ok: response.statusCode >= 200 && response.statusCode < 300,
            status: response.statusCode,
            headers: response.headers || {},
            body: Buffer.concat(chunks)
          });
        });
      });

      req.on("error", reject);
      if (activeAbort) {
        activeAbort.signal.addEventListener("abort", function () {
          req.abort();
          reject(new Error("Cancelled"));
        });
      }
      if (body) req.write(body);
      req.end();
    });
  }

  async function requestJson(url) {
    if (hasNode()) {
      var nodeResponse = await requestWithNode(url, { method: "GET" });
      if (!nodeResponse.ok) throw new Error("Request returned HTTP " + nodeResponse.status);
      return JSON.parse(nodeResponse.body.toString("utf8"));
    }

    var response = await requestWithFetch(url, { method: "GET" });
    if (!response.ok) throw new Error("Request returned HTTP " + response.status);
    return await response.json();
  }

  function backendBaseUrl() {
    return normalizeEndpoint(els.endpoint.value).replace(/\/generate\/?$/i, "").replace(/\/$/, "");
  }

  async function checkBackendHealth() {
    var base = backendBaseUrl();
    if (!base) throw new Error("Missing backend endpoint.");
    var healthUrl = base + "/health";
    setBackendStatus("Checking", "");
    log("Checking backend: " + healthUrl);

    try {
      var health = await requestJson(healthUrl);
      var cap = health.capabilities || {};
      var missing = [];
      if (cap.ffmpeg === false) missing.push("ffmpeg");
      if (cap.ffprobe === false) missing.push("ffprobe");
      if (cap.whisper === false) missing.push("Whisper");
      setBackendStatus(missing.length ? "Runner missing " + missing.join(", ") : (health.name || health.status || "Ready"), missing.length ? "bad" : "ok");
      log("Backend ready: " + JSON.stringify(health));
      return health;
    } catch (err) {
      setBackendStatus("Unavailable", "bad");
      throw err;
    }
  }

  function getSettings() {
    return {
      prompt: els.prompt.value.trim(),
      negativePrompt: els.negativePrompt.value.trim(),
      endpoint: normalizeEndpoint(els.endpoint.value),
      model: els.model.value,
      aspectRatio: els.aspectRatio.value,
      duration: Number(els.duration.value) || 5,
      quality: els.quality.value,
      fps: Number(els.fps.value) || 24,
      seed: els.seed.value.trim(),
      steps: Number(els.steps.value) || 28,
      destination: els.destination.value,
      videoTrack: Math.max(1, Number(els.videoTrack.value) || 1),
      zoomScale: Math.max(100, Number(els.zoomScale.value) || 130),
      outputName: els.outputName.value.trim(),
      uploadSource: !!els.uploadSource.checked
    };
  }

  function buildPayload(settings) {
    var payload = {
      prompt: settings.prompt,
      negative_prompt: settings.negativePrompt,
      mode: generationMode,
      model: settings.model,
      aspect_ratio: settings.aspectRatio,
      duration_seconds: settings.duration,
      quality: settings.quality,
      fps: settings.fps,
      seed: settings.seed || null,
      steps: settings.steps,
      output_format: generationMode === "image" ? "png" : "mp4",
      source: "premiere-cep"
    };

    if (attachedSource) {
      payload.source_media = {
        name: attachedSource.name,
        path: attachedSource.path || "",
        type: attachedSource.type || "",
        origin: attachedSource.origin || "",
        track: attachedSource.track || "",
        start_ticks: attachedSource.startTicks || "",
        end_ticks: attachedSource.endTicks || ""
      };
    }
    return payload;
  }

  function buildMultipartBody(payload, sourcePath) {
    var fs = nodeRequire("fs");
    var path = nodeRequire("path");
    var boundary = "----LocalVideoGen" + Date.now().toString(16);
    var chunks = [];

    function push(value) {
      chunks.push(Buffer.isBuffer(value) ? value : Buffer.from(String(value)));
    }

    push("--" + boundary + "\r\n");
    push('Content-Disposition: form-data; name="payload"\r\n');
    push("Content-Type: application/json\r\n\r\n");
    push(JSON.stringify(payload));
    push("\r\n");

    if (sourcePath) {
      var name = path.basename(sourcePath);
      var ext = path.extname(sourcePath).toLowerCase();
      var type = ext === ".png" ? "image/png" :
        (ext === ".jpg" || ext === ".jpeg") ? "image/jpeg" :
        ext === ".webm" ? "video/webm" :
        ext === ".mov" ? "video/quicktime" : "video/mp4";
      push("--" + boundary + "\r\n");
      push('Content-Disposition: form-data; name="source_media"; filename="' + name.replace(/"/g, "") + '"\r\n');
      push("Content-Type: " + type + "\r\n\r\n");
      push(fs.readFileSync(sourcePath));
      push("\r\n");
    }

    push("--" + boundary + "--\r\n");
    return {
      body: Buffer.concat(chunks),
      contentType: "multipart/form-data; boundary=" + boundary
    };
  }

  function canUploadSource(payload, settings) {
    if (!hasNode() || !attachedSource || !attachedSource.path || !settings.uploadSource) return false;
    if (payload && payload.task) {
      log("Workflow source will be referenced by path instead of uploaded.");
      return false;
    }

    try {
      var fs = nodeRequire("fs");
      var stat = fs.statSync(attachedSource.path);
      if (stat.size > maxUploadBytes) {
        log("Source is " + Math.round(stat.size / (1024 * 1024)) + " MB, so it will be referenced by path instead of uploaded.");
        return false;
      }
    } catch (err) {
      log("Source upload skipped; file size could not be checked: " + err.message);
      return false;
    }

    return true;
  }

  async function requestGeneration(endpoint, payload, settings) {
    endpoint = normalizeEndpoint(endpoint);
    if (canUploadSource(payload, settings)) {
      var multipart = buildMultipartBody(payload, attachedSource.path);
      log("Uploading source clip to model runner...");
      var uploadResponse = await requestWithNode(endpoint, {
        method: "POST",
        headers: { "Content-Type": multipart.contentType },
        body: multipart.body
      });
      if (!uploadResponse.ok) throw new Error("Backend returned HTTP " + uploadResponse.status);
      return {
        contentType: String(uploadResponse.headers["content-type"] || ""),
        json: function () { return JSON.parse(uploadResponse.body.toString("utf8")); },
        bytes: function () { return uploadResponse.body; }
      };
    }

    var jsonBody = JSON.stringify(payload);
    if (hasNode()) {
      var nodeResponse = await requestWithNode(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: jsonBody
      });
      if (!nodeResponse.ok) throw new Error("Backend returned HTTP " + nodeResponse.status);
      return {
        contentType: String(nodeResponse.headers["content-type"] || ""),
        json: function () { return JSON.parse(nodeResponse.body.toString("utf8")); },
        bytes: function () { return nodeResponse.body; }
      };
    }

    var response = await requestWithFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: jsonBody
    });
    if (!response.ok) throw new Error("Backend returned HTTP " + response.status);
    return {
      contentType: response.headers.get("content-type") || "",
      json: function () { return response.json(); },
      bytes: function () { return response.arrayBuffer(); }
    };
  }

  function parseJobInfo(json) {
    var jobId = json.id || json.job_id || json.jobId;
    var statusUrl = json.status_url || json.statusUrl || json.poll_url || json.pollUrl;
    if (!statusUrl && jobId) {
      statusUrl = backendBaseUrl() + "/jobs/" + encodeURIComponent(jobId);
    }
    return { jobId: jobId, statusUrl: statusUrl };
  }

  function extractMediaFromJson(json) {
    if (!json) return "";
    if (json.url) return json.url;
    if (json.output_url) return json.output_url;
    if (json.video_url) return json.video_url;
    if (json.image_url) return json.image_url;
    if (json.path) return json.path;
    if (json.filePath) return json.filePath;
    if (json.output && typeof json.output === "string") return json.output;
    if (json.output && json.output.url) return json.output.url;
    if (json.output && json.output.path) return json.output.path;
    if (json.result && json.result.url) return json.result.url;
    if (json.result && json.result.path) return json.result.path;
    if (json.outputs && json.outputs.length) {
      if (typeof json.outputs[0] === "string") return json.outputs[0];
      return json.outputs[0].url || json.outputs[0].path || "";
    }
    return "";
  }

  function normalizeProgress(json) {
    var raw = json.progress;
    if (raw === undefined) raw = json.percent;
    if (raw === undefined) raw = json.percentage;
    if (raw === undefined) return 0;
    var value = Number(raw);
    if (value <= 1) value *= 100;
    return value;
  }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function pollJob(statusUrl) {
    if (!statusUrl) throw new Error("Backend started a job but did not provide a status URL or job ID.");
    log("Polling job: " + statusUrl);

    for (;;) {
      var json = await requestJson(statusUrl);
      var status = String(json.status || json.state || "").toLowerCase();
      var progress = normalizeProgress(json);
      if (progress) setProgress(status || "Generating", Math.min(95, progress));

      if (status === "succeeded" || status === "success" || status === "completed" || status === "complete" || json.url || json.output || json.outputs) {
        var media = extractMediaFromJson(json);
        if (!media) throw new Error("Completed job did not include an output URL or path.");
        return media;
      }

      if (status === "failed" || status === "error" || status === "cancelled" || status === "canceled") {
        throw new Error(json.error || json.message || "Generation job failed.");
      }

      await delay(1500);
    }
  }

  function downloadUrlToFile(url) {
    return new Promise(function (resolve, reject) {
      var fs = nodeRequire("fs");
      var http = /^https:/i.test(url) ? nodeRequire("https") : nodeRequire("http");
      var outPath = uniqueOutputPath(extFromUrl(url));
      var file = fs.createWriteStream(outPath);
      var settled = false;

      function done(err, result) {
        if (settled) return;
        settled = true;
        file.close(function () {
          if (err) {
            try { fs.unlinkSync(outPath); } catch (_) {}
            reject(err);
            return;
          }
          resolve(result);
        });
      }

      var req = http.get(url, function (response) {
        if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
          settled = true;
          file.close(function () {
            try { fs.unlinkSync(outPath); } catch (_) {}
            downloadUrlToFile(response.headers.location).then(resolve, reject);
          });
          return;
        }
        if (response.statusCode !== 200) {
          done(new Error("Download failed with HTTP " + response.statusCode));
          return;
        }

        var total = Number(response.headers["content-length"]) || 0;
        var downloaded = 0;
        response.on("data", function (chunk) {
          downloaded += chunk.length;
          if (total) setProgress("Downloading", 70 + (downloaded / total) * 20);
        });
        response.pipe(file);
        file.on("finish", function () { done(null, outPath); });
      });

      req.on("error", function (err) { done(err); });
      if (activeAbort) {
        activeAbort.signal.addEventListener("abort", function () {
          req.abort();
          done(new Error("Cancelled"));
        });
      }
    });
  }

  async function resolveMediaReference(ref) {
    if (/^https?:\/\//i.test(ref)) {
      log("Downloading generated media...");
      return await downloadUrlToFile(ref);
    }
    log("Copying generated local file...");
    return copyLocalFile(ref);
  }

  async function generateMedia() {
    var settings = getSettings();
    if (!settings.endpoint) throw new Error("Missing backend endpoint.");
    if (!settings.prompt) throw new Error("Missing prompt.");

    saveSettings();
    setProgress("Submitting", 8);
    log("Sending generation request...");

    var response = await requestGeneration(settings.endpoint, buildPayload(settings), settings);
    var contentType = response.contentType || "";
    if (contentType.indexOf("application/json") !== -1) {
      var json = await response.json();
      var media = extractMediaFromJson(json);
      if (!media) {
        var job = parseJobInfo(json);
        setProgress("Queued", normalizeProgress(json) || 12);
        media = await pollJob(job.statusUrl);
      }
      if (!hasNode()) {
        setProgress("Done", 100);
        log("Preview mode received generated media reference: " + media);
        return media;
      }
      setProgress("Saving", 72);
      return await resolveMediaReference(media);
    }

    if (!hasNode()) {
      throw new Error("Backend returned raw media bytes. Open this panel inside Premiere to save and import raw outputs.");
    }
    log("Backend returned raw media bytes. Saving...");
    return saveBufferToFile(await response.bytes(), extFromContentType(contentType));
  }

  async function importPath(path, options) {
    options = options || {};
    if (!hostReady) await loadHostScript();
    if (!hostReady) throw new Error("Premiere host bridge is unavailable.");

    setProgress("Importing", 95);
    log("Sending to Premiere: " + path);
    var result = await evalHost("importMedia", [
      path,
      options.destination || els.destination.value,
      options.videoTrack || els.videoTrack.value || "1"
    ]);
    if (result.inserted) log("Inserted into " + result.sequence + " on V" + result.videoTrack + ".");
    else log("Imported into bin: " + (result.bin || "Local Video Gen Imports"));
    setProgress("Done", 100);
    return result;
  }

  async function revealOutputFolder() {
    var childProcess = nodeRequire("child_process");
    var dir = ensureOutputDir();
    childProcess.execFile("open", [dir]);
    log("Opened output folder: " + dir);
  }

  async function getTimelineSource() {
    if (!hostReady) await loadHostScript();
    if (!hostReady) throw new Error("Open this panel inside Premiere to read the timeline.");
    var result = null;
    try {
      result = await evalHost("getTimelineSource", []);
    } catch (err) {
      if (attachedSource && attachedSource.type === "timeline") {
        log("No new timeline clip found; keeping attached source: " + (attachedSource.name || attachedSource.path));
        setProgress("Done", 100);
        return;
      }
      throw err;
    }
    attachSource({
      name: result.name || basename(result.path),
      path: result.path,
      type: "timeline",
      origin: result.origin || "timeline",
      track: result.track || "",
      startTicks: result.startTicks || "",
      endTicks: result.endTicks || ""
    });
    log("Attached timeline source: " + (result.name || result.path));
    setProgress("Done", 100);
  }

  async function syncSequenceSummary() {
    if (!els.sequenceStatus) return null;
    if (!hostReady) await loadHostScript();
    if (!hostReady) return null;
    try {
      var summary = await evalHost("getSequenceSummary", []);
      if (summary && summary.name) {
        els.sequenceStatus.textContent = summary.name + " • V" + summary.videoTracks + " / A" + summary.audioTracks + " • " + summary.durationText;
        if (els.workflowDurationLabel) els.workflowDurationLabel.textContent = summary.durationText || "00:00:35";
      }
      return summary;
    } catch (err) {
      log("Sequence summary unavailable: " + err.message);
      return null;
    }
  }

  async function applyAutoZoom() {
    if (!hostReady) await loadHostScript();
    if (!hostReady) throw new Error("Open this panel inside Premiere to apply Auto Zoom.");
    var scale = String(Math.max(100, Number(els.zoomScale.value) || 130));
    var sourceJson = attachedSource ? JSON.stringify(attachedSource) : "";
    var result = await evalHost("autoZoomSelectedClip", [scale, sourceJson]);
    log("Auto Zoom applied to " + (result.name || "clip") + " at " + scale + "%.");
    setWorkflowStatus("Complete. Auto Zoom applied to " + (result.name || "clip") + " at " + scale + "%.", "ok");
    setProgress("Done", 100);
  }

  function attachSource(source) {
    attachedSource = source;
    renderSource();
    saveSettings();
  }

  function clearSource() {
    attachedSource = null;
    renderSource();
    saveSettings();
  }

  function canPreviewImage(pathOrName) {
    return /\.(png|jpg|jpeg|gif|webp)$/i.test(String(pathOrName || ""));
  }

  function renderSource() {
    if (!attachedSource) {
      els.sourcePreview.classList.add("hidden");
      els.emptyState.classList.remove("hidden");
      els.sourceThumb.classList.add("hidden");
      els.sourceThumb.removeAttribute("src");
      els.sourceTitle.textContent = "No source selected";
      els.sourceMeta.textContent = "Drop a clip here or grab one from the timeline.";
      return;
    }

    els.emptyState.classList.add("hidden");
    els.sourcePreview.classList.remove("hidden");
    els.sourceTitle.textContent = attachedSource.name || basename(attachedSource.path);
    var meta = attachedSource.origin || attachedSource.type || "source";
    if (attachedSource.track) meta += " • " + attachedSource.track;
    els.sourceMeta.textContent = meta;

    if (attachedSource.path && canPreviewImage(attachedSource.path)) {
      els.sourceThumb.src = "file://" + attachedSource.path;
      els.sourceThumb.classList.remove("hidden");
      els.sourceIcon.classList.add("hidden");
    } else {
      els.sourceThumb.classList.add("hidden");
      els.sourceIcon.classList.remove("hidden");
      els.sourceIcon.textContent = generationMode === "image" ? "▧" : "▣";
    }
  }

  function handleDroppedFiles(dataTransfer) {
    var files = dataTransfer.files || [];
    if (files.length) {
      var file = files[0];
      var path = file.path || file.name;
      attachSource({
        name: file.name || basename(path),
        path: path,
        type: file.type || "file",
        origin: "dropped file"
      });
      log("Attached dropped source: " + path);
      return true;
    }

    var text = dataTransfer.getData("text/uri-list") || dataTransfer.getData("text/plain");
    if (text) {
      var clean = text.replace(/^file:\/\//, "").trim();
      clean = decodeURIComponent(clean.split(/\r?\n/)[0]);
      attachSource({
        name: basename(clean),
        path: clean,
        type: "file",
        origin: "dropped path"
      });
      log("Attached dropped path: " + clean);
      return true;
    }
    return false;
  }

  function setMode(mode) {
    generationMode = mode;
    if (els.videoModeBtn) els.videoModeBtn.classList.toggle("active", mode === "video");
    if (els.imageModeBtn) els.imageModeBtn.classList.toggle("active", mode === "image");
    els.dropStage.classList.toggle("image-mode", mode === "image");
    renderSource();
    saveSettings();
  }

  function modelText(value) {
    for (var i = 0; i < els.model.options.length; i++) {
      if (els.model.options[i].value === value) return els.model.options[i].text;
    }
    return value;
  }

  function syncModelLabel() {
    if (!els.model.value) els.model.value = "wan2.1";
    els.modelLabel.textContent = modelText(els.model.value);
  }

  function openModelModal() {
    els.modelList.innerHTML = "";
    for (var i = 0; i < els.model.options.length; i++) {
      var option = els.model.options[i];
      var button = document.createElement("button");
      button.className = "model-option" + (option.selected ? " selected" : "");
      button.setAttribute("data-value", option.value);
      button.textContent = option.text;
      els.modelList.appendChild(button);
    }
    els.modelModal.classList.remove("hidden");
  }

  function closeModelModal() {
    els.modelModal.classList.add("hidden");
  }

  function saveSettings() {
    var settings = getSettings();
    settings.mode = generationMode;
    settings.attachedSource = attachedSource;
    storageSet(settingsKey, JSON.stringify(settings));
  }

  function loadSettings() {
    try {
      var saved = JSON.parse(storageGet(settingsKey, "{}") || "{}");
      fieldIds.forEach(function (id) {
        if (saved[id] !== undefined && els[id]) {
          if (els[id].type === "checkbox") els[id].checked = !!saved[id];
          else els[id].value = id === "endpoint" ? normalizeEndpoint(saved[id]) : saved[id];
        }
      });
      generationMode = saved.mode || "video";
      attachedSource = saved.attachedSource || null;
    } catch (_) {}
    if (!els.model.value) els.model.value = "wan2.1";
    setMode(generationMode);
    syncModelLabel();
    renderSource();
  }

  function readHistory() {
    try { return JSON.parse(storageGet(historyKey, "[]") || "[]"); }
    catch (_) { return []; }
  }

  function writeHistory(items) {
    storageSet(historyKey, JSON.stringify(items.slice(0, 30)));
    renderHistory();
  }

  function addHistoryItem(path, source, prompt) {
    var items = readHistory();
    items.unshift({
      path: path,
      source: source || "generated",
      prompt: prompt || "",
      createdAt: new Date().toISOString()
    });
    writeHistory(items);
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderHistory() {
    var items = readHistory();
    if (!items.length) {
      els.historyList.className = "history-list empty";
      els.historyList.textContent = "No generated media yet.";
      return;
    }

    els.historyList.className = "history-list";
    els.historyList.innerHTML = "";
    items.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "history-item";
      row.innerHTML =
        '<div class="history-copy">' +
          '<strong>' + escapeHtml(item.source || "media") + '</strong>' +
          '<span>' + escapeHtml(item.path) + '</span>' +
        '</div>' +
        '<div class="history-actions">' +
          '<button data-action="import" data-index="' + index + '">Import</button>' +
          '<button data-action="source" data-index="' + index + '">Use as source</button>' +
        '</div>';
      els.historyList.appendChild(row);
    });
  }

  function setBusy(isBusy) {
    [
      els.generateBtn,
      els.healthBtn,
      els.outputFolderBtn,
      els.timelineSourceBtn,
      els.autoZoomBtn,
      els.pickSourceBtn,
      els.workflowRunBtn
    ].forEach(function (button) {
      if (button) button.disabled = isBusy;
    });
    els.cancelBtn.disabled = !isBusy;
  }

  async function runJob(label, fn) {
    activeAbort = new AbortController();
    setBusy(true);
    setProgress(label || "Working", 3);
    try {
      await fn();
    } catch (err) {
      if (err.name === "AbortError" || err.message === "Cancelled") {
        log("Cancelled.");
        setProgress("Cancelled", 0);
      } else {
        log("ERROR: " + err.message);
        setWorkflowStatus("Error: " + err.message, "bad");
        setProgress("Error", 0);
      }
    } finally {
      activeAbort = null;
      setBusy(false);
    }
  }

  function resetFields() {
    els.prompt.value = "";
    els.negativePrompt.value = "";
    els.endpoint.value = "http://127.0.0.1:8787/generate";
    els.model.value = "wan2.1";
    els.aspectRatio.value = "16:9";
    els.duration.value = "5";
    els.quality.value = "720p";
    els.fps.value = "24";
    els.seed.value = "";
    els.steps.value = "28";
    els.destination.value = "insert";
    els.videoTrack.value = "1";
    els.zoomScale.value = "130";
    els.outputName.value = "";
    els.uploadSource.checked = false;
    clearSource();
    syncModelLabel();
    setProgress("Idle", 0);
  }

  function wireEvents() {
    function on(element, eventName, handler) {
      if (element) element.addEventListener(eventName, handler);
    }

    fieldIds.forEach(function (id) {
      if (!els[id]) return;
      els[id].addEventListener("change", function () {
        syncModelLabel();
        saveSettings();
      });
    });

    if (els.videoModeBtn) els.videoModeBtn.addEventListener("click", function () { setMode("video"); });
    if (els.imageModeBtn) els.imageModeBtn.addEventListener("click", function () { setMode("image"); });
    var featureCards = document.querySelectorAll(".feature-card");
    for (var cardIndex = 0; cardIndex < featureCards.length; cardIndex++) {
      var card = featureCards[cardIndex];
      card.addEventListener("click", function () {
        openFeature(this.getAttribute("data-feature"));
      });
    }
    on(els.backBtn, "click", showHome);
    on(els.workflowBackBtn, "click", showHome);
    on(els.entireTimelineBtn, "click", function () { setWorkflowRange("entire"); });
    on(els.inOutBtn, "click", function () { setWorkflowRange("inout"); });
    on(els.workflowRunBtn, "click", function () {
      runJob("Processing", runWorkflowWithOverlay);
    });
    on(els.workflowOptions, "click", function (event) {
      var node = event.target;
      while (node && node !== els.workflowOptions && !node.getAttribute("data-choice-card") && !node.getAttribute("data-preset-card")) {
        node = node.parentNode;
      }
      if (!node || node === els.workflowOptions) return;
      var input = node.querySelector("input");
      if (!input) return;
      if (input.type === "checkbox") {
        setTimeout(function () { node.classList.toggle("selected", input.checked); }, 0);
      }
      if (input.type === "radio") {
        var cards = els.workflowOptions.querySelectorAll("[data-preset-card]");
        setTimeout(function () {
          for (var i = 0; i < cards.length; i++) {
            var cardInput = cards[i].querySelector("input");
            cards[i].classList.toggle("selected", !!cardInput && cardInput.checked);
          }
        }, 0);
      }
    });
    on(els.processCancelBtn, "click", function () {
      if (activeAbort) activeAbort.abort();
      els.workflowProgress.classList.add("hidden");
    });
    on(els.modelBtn, "click", openModelModal);
    on(els.closeModelBtn, "click", closeModelModal);
    on(els.modelModal, "click", function (event) {
      if (event.target === els.modelModal) closeModelModal();
    });
    on(els.modelList, "click", function (event) {
      var value = event.target && event.target.getAttribute("data-value");
      if (!value) return;
      els.model.value = value;
      syncModelLabel();
      saveSettings();
      closeModelModal();
    });

    ["dragenter", "dragover"].forEach(function (eventName) {
      on(els.dropStage, eventName, function (event) {
        event.preventDefault();
        els.dropStage.classList.add("drag-over");
      });
    });
    ["dragleave", "drop"].forEach(function (eventName) {
      on(els.dropStage, eventName, function () {
        els.dropStage.classList.remove("drag-over");
      });
    });
    on(els.dropStage, "drop", function (event) {
      event.preventDefault();
      if (!handleDroppedFiles(event.dataTransfer)) log("Drop did not include a readable file or path.");
    });

    on(els.pickSourceBtn, "click", function () { els.sourceFileInput.click(); });
    on(els.sourceFileInput, "change", function () {
      var file = els.sourceFileInput.files && els.sourceFileInput.files[0];
      if (!file) return;
      attachSource({
        name: file.name,
        path: file.path || file.name,
        type: file.type || "file",
        origin: "selected file"
      });
      log("Attached selected source: " + (file.path || file.name));
    });
    on(els.removeSourceBtn, "click", clearSource);

    on(els.timelineSourceBtn, "click", function () {
      runJob("Reading timeline", getTimelineSource);
    });

    on(els.autoZoomBtn, "click", function () {
      runJob("Auto zoom", applyAutoZoom);
    });

    on(els.generateBtn, "click", function () {
      runJob("Generating", async function () {
        var path = await generateMedia();
        addHistoryItem(path, "generated", els.prompt.value.trim());
        if (hasNode()) {
          await importPath(path);
        } else {
          log("Preview mode: generated media is available from backend but was not imported into Premiere.");
          setProgress("Done", 100);
        }
      });
    });

    on(els.cancelBtn, "click", function () {
      if (activeAbort) activeAbort.abort();
    });

    on(els.healthBtn, "click", function () {
      runJob("Checking", async function () {
        await checkBackendHealth();
        setProgress("Idle", 0);
      });
    });

    on(els.outputFolderBtn, "click", function () {
      runJob("Opening folder", async function () {
        await revealOutputFolder();
        setProgress("Idle", 0);
      });
    });

    on(els.viewBtn, "click", function () {
      els.historyPanel.classList.toggle("hidden");
    });

    on(els.resetBtn, "click", resetFields);
    on(els.clearLogBtn, "click", function () { els.log.textContent = ""; });
    on(els.clearHistoryBtn, "click", function () { writeHistory([]); });
    on(els.historyList, "click", function (event) {
      var button = event.target;
      if (!button || !button.getAttribute) return;
      var action = button.getAttribute("data-action");
      var item = readHistory()[Number(button.getAttribute("data-index"))];
      if (!item) return;
      if (action === "import") runJob("Importing", async function () { await importPath(item.path); });
      if (action === "source") attachSource({ name: basename(item.path), path: item.path, type: "file", origin: "history" });
    });
  }

  loadSettings();
  if (els.advancedSettings) els.advancedSettings.open = false;
  renderHistory();
  wireEvents();
  loadHostScript().then(function () { syncSequenceSummary(); });
  setProgress("Idle", 0);
  window.LocalVideoGenPanel = {
    openFeature: openFeature,
    showHome: showHome,
    openLocalGen: openLocalGen,
    debugState: debugState
  };
  log("Panel loaded. Drop a source clip, select a timeline clip, or type a prompt.");
})();
