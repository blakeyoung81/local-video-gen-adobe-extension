#!/usr/bin/env node
/*
 * Local Video Gen runner.
 *
 * This server has two jobs:
 * 1. Run real local analysis when the machine has ffmpeg/ffprobe and Whisper.
 * 2. Keep the panel testable with explicit fallback markers when capabilities are missing.
 */
const http = require("http");
const os = require("os");
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const { spawn, spawnSync } = require("child_process");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const OUT_DIR = process.env.LVG_OUTPUT_DIR || path.join(os.homedir(), "Movies", "LocalVideoGen", "runner");
const UPLOAD_DIR = path.join(OUT_DIR, "uploads");
const TRANSCRIPT_DIR = path.join(OUT_DIR, "transcripts");
const CAPTION_DIR = path.join(OUT_DIR, "captions");
const JOB_DIR = path.join(OUT_DIR, "jobs");
const PLACEHOLDER_MEDIA = process.env.LVG_ALLOW_PLACEHOLDER_MEDIA !== "0";
const WHISPER_MODEL = process.env.WHISPER_MODEL || "base";
const WHISPER_MODEL_PATH = process.env.WHISPER_MODEL_PATH || "";
const BROLL_LIBRARY_DIR = process.env.BROLL_LIBRARY_DIR || path.join(os.homedir(), "Movies", "LocalVideoGen", "Broll");
const PROFANITY_RE = /\b(fuck|shit|damn|hell|bitch|asshole|crap|dick|piss)\b/ig;
const jobs = new Map();

for (const dir of [OUT_DIR, UPLOAD_DIR, TRANSCRIPT_DIR, CAPTION_DIR, JOB_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function notFound(res) {
  json(res, 404, { error: "Not found" });
}

function safeName(value, fallback = "media") {
  return String(value || fallback)
    .replace(/[^\w.\-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96) || fallback;
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function commandPath(names) {
  const candidates = Array.isArray(names) ? names : [names];
  for (const name of candidates) {
    if (!name) continue;
    if (name.includes("/") && fs.existsSync(name)) return name;
    const found = spawnSync("which", [name], { encoding: "utf8" });
    if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
  }
  return "";
}

function detectCapabilities() {
  const autoCutFfmpegDir = path.join(os.homedir(), "Library", "Application Support", "AutoCut", "ffmpeg");
  const socialSyncVenv = path.join(os.homedir(), "Coding", "Social Sync", "venv", "bin");
  const whisperCommand = process.env.WHISPER_COMMAND ||
    commandPath([
      path.join(socialSyncVenv, "whisper"),
      "whisper",
      "whisper-cli",
      "whisper-cpp"
    ]);
  const whisperKind = /whisper(?:\.exe)?$/i.test(path.basename(whisperCommand)) ? "openai-whisper" :
    whisperCommand ? "whisper.cpp" : "";
  return {
    ffmpeg: commandPath([path.join(autoCutFfmpegDir, "ffmpeg"), "ffmpeg"]),
    ffprobe: commandPath([path.join(autoCutFfmpegDir, "ffprobe"), "ffprobe"]),
    whisper: whisperCommand,
    whisper_kind: whisperKind,
    whisper_model: whisperKind === "whisper.cpp" ? WHISPER_MODEL_PATH : WHISPER_MODEL,
    broll_library: fs.existsSync(BROLL_LIBRARY_DIR) ? BROLL_LIBRARY_DIR : "",
    placeholder_media: PLACEHOLDER_MEDIA
  };
}

function capabilitySummary() {
  const cap = detectCapabilities();
  return {
    ffmpeg: !!cap.ffmpeg,
    ffprobe: !!cap.ffprobe,
    whisper: !!cap.whisper && (cap.whisper_kind !== "whisper.cpp" || !!cap.whisper_model),
    whisper_command: cap.whisper || "",
    whisper_kind: cap.whisper_kind || "",
    whisper_model: cap.whisper_model || "",
    broll_library: cap.broll_library || "",
    placeholder_media: cap.placeholder_media
  };
}

function readRequestBuffer(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseMultipart(buffer, contentType) {
  const boundaryMatch = String(contentType || "").match(/boundary=([^;]+)/i);
  if (!boundaryMatch) throw new Error("Missing multipart boundary");
  const boundary = `--${boundaryMatch[1]}`;
  const body = buffer.toString("binary");
  const parts = body.split(boundary).slice(1, -1);
  const parsed = { payload: {}, source: null };

  for (const rawPart of parts) {
    const part = rawPart.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const splitAt = part.indexOf("\r\n\r\n");
    if (splitAt === -1) continue;
    const headers = part.slice(0, splitAt);
    const content = part.slice(splitAt + 4);
    const nameMatch = headers.match(/name="([^"]+)"/i);
    const filenameMatch = headers.match(/filename="([^"]*)"/i);
    if (!nameMatch) continue;

    if (nameMatch[1] === "payload") {
      parsed.payload = JSON.parse(Buffer.from(content, "binary").toString("utf8") || "{}");
    }

    if (nameMatch[1] === "source_media") {
      const filename = safeName(filenameMatch ? filenameMatch[1] : "source.mov");
      const outputPath = path.join(UPLOAD_DIR, `${Date.now()}-${filename}`);
      const bytes = Buffer.from(content, "binary");
      fs.writeFileSync(outputPath, bytes);
      parsed.source = {
        filename,
        bytes: bytes.length,
        path: outputPath
      };
    }
  }
  return parsed;
}

async function readGeneratePayload(req) {
  const buffer = await readRequestBuffer(req);
  const contentType = req.headers["content-type"] || "";
  if (/multipart\/form-data/i.test(contentType)) {
    return parseMultipart(buffer, contentType);
  }
  return {
    payload: JSON.parse(buffer.toString("utf8") || "{}"),
    source: null
  };
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...(options.env || {}) }
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 || options.allowNonZero) {
        resolve({ code, stdout, stderr });
      } else {
        reject(new Error(`${path.basename(command)} exited ${code}: ${stderr || stdout}`.trim()));
      }
    });
  });
}

function sourcePathFrom(job) {
  const payloadSource = job.payload && job.payload.source_media;
  const sourcePath = job.source && job.source.path ? job.source.path :
    payloadSource && payloadSource.path ? payloadSource.path : "";
  if (!sourcePath) return "";
  return String(sourcePath).replace(/^file:\/\//, "");
}

async function mediaDurationSeconds(sourcePath, cap) {
  if (!cap.ffprobe || !sourcePath || !fs.existsSync(sourcePath)) return Number.NaN;
  const result = await run(cap.ffprobe, [
    "-v", "error",
    "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1",
    sourcePath
  ]);
  const duration = Number(result.stdout.trim());
  return Number.isFinite(duration) && duration > 0 ? duration : Number.NaN;
}

function fallbackDuration(payload) {
  return Math.max(20, Number(payload.duration_seconds || 60));
}

async function extractAudio(sourcePath, job, cap) {
  if (!cap.ffmpeg) throw new Error("ffmpeg is required to extract audio for transcription.");
  if (!sourcePath || !fs.existsSync(sourcePath)) throw new Error("No readable source media path was supplied.");
  const wavPath = path.join(JOB_DIR, `${job.id}.wav`);
  await run(cap.ffmpeg, [
    "-y",
    "-hide_banner",
    "-i", sourcePath,
    "-vn",
    "-ac", "1",
    "-ar", "16000",
    "-f", "wav",
    wavPath
  ]);
  return wavPath;
}

function languageArg(payload) {
  const raw = payload.workflow_options && payload.workflow_options.audioLanguage;
  if (!raw || /^auto/i.test(raw)) return "";
  const token = String(raw).replace(/^[^\w]+/, "").split(/\s+/).pop();
  const normalized = token.toLowerCase();
  const languageCodes = {
    english: "en",
    spanish: "es",
    french: "fr",
    german: "de",
    italian: "it",
    portuguese: "pt",
    dutch: "nl",
    japanese: "ja",
    korean: "ko",
    chinese: "zh",
    mandarin: "zh",
    hindi: "hi",
    arabic: "ar",
    russian: "ru"
  };
  return languageCodes[normalized] || token;
}

function readWhisperJson(directory, baseName) {
  const candidates = [
    path.join(directory, `${baseName}.json`),
    path.join(directory, `${baseName}.wav.json`)
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return JSON.parse(fs.readFileSync(candidate, "utf8"));
  }
  const jsonFile = fs.readdirSync(directory).find((file) => file.endsWith(".json"));
  if (jsonFile) return JSON.parse(fs.readFileSync(path.join(directory, jsonFile), "utf8"));
  throw new Error("Whisper completed but did not write a JSON transcript.");
}

function whisperEnvironment(cap) {
  const ffmpegDir = cap.ffmpeg ? path.dirname(cap.ffmpeg) : "";
  if (!ffmpegDir) return {};
  return {
    PATH: [ffmpegDir, process.env.PATH || ""].filter(Boolean).join(path.delimiter)
  };
}

function normalizeSegments(raw) {
  const source = raw && Array.isArray(raw.segments) ? raw.segments : [];
  return source
    .map((segment, index) => ({
      id: segment.id === undefined ? index : segment.id,
      start: Math.max(0, Number(segment.start || 0)),
      end: Math.max(0.1, Number(segment.end || segment.start || 0) || 0.1),
      text: String(segment.text || "").trim()
    }))
    .filter((segment) => segment.text);
}

async function transcribe(job, cap) {
  const sourcePath = sourcePathFrom(job);
  if (!cap.whisper) throw new Error("Whisper is not installed. Install whisper.cpp or OpenAI Whisper CLI.");
  if (cap.whisper_kind === "whisper.cpp" && !cap.whisper_model) {
    throw new Error("WHISPER_MODEL_PATH is required for whisper.cpp transcription.");
  }

  const stat = fs.existsSync(sourcePath) ? fs.statSync(sourcePath) : null;
  if (!stat) throw new Error("No readable source media path was supplied for transcription.");
  const cacheKey = hashString([
    sourcePath,
    stat.size,
    stat.mtimeMs,
    cap.whisper,
    cap.whisper_kind,
    cap.whisper_model,
    languageArg(job.payload)
  ].join("|"));
  const cachePath = path.join(TRANSCRIPT_DIR, `${cacheKey}.json`);
  if (fs.existsSync(cachePath)) {
    return JSON.parse(fs.readFileSync(cachePath, "utf8"));
  }

  job.progress = 0.2;
  job.message = "Extracting audio";
  const wavPath = await extractAudio(sourcePath, job, cap);
  const outDir = path.join(JOB_DIR, `${job.id}-whisper`);
  fs.mkdirSync(outDir, { recursive: true });
  const lang = languageArg(job.payload);

  job.progress = 0.35;
  job.message = "Running Whisper transcription";
  let whisperRun;
  if (cap.whisper_kind === "openai-whisper") {
    const args = [
      wavPath,
      "--model", cap.whisper_model || "base",
      "--output_format", "json",
      "--output_dir", outDir,
      "--fp16", "False"
    ];
    if (lang) args.push("--language", lang);
    whisperRun = await run(cap.whisper, args, { env: whisperEnvironment(cap) });
  } else {
    const outBase = path.join(outDir, "transcript");
    const args = ["-m", cap.whisper_model, "-f", wavPath, "-oj", "-of", outBase];
    if (lang) args.push("-l", lang);
    whisperRun = await run(cap.whisper, args, { env: whisperEnvironment(cap) });
  }

  let raw;
  try {
    raw = readWhisperJson(outDir, "transcript");
  } catch (err) {
    const detail = [whisperRun && whisperRun.stderr, whisperRun && whisperRun.stdout]
      .filter(Boolean)
      .join("\n")
      .trim();
    throw new Error(detail || err.message || String(err));
  }
  const transcript = {
    source: sourcePath,
    model: cap.whisper_model,
    segments: normalizeSegments(raw),
    text: String(raw.text || "").trim()
  };
  if (!transcript.text) transcript.text = transcript.segments.map((segment) => segment.text).join(" ").trim();
  fs.writeFileSync(cachePath, JSON.stringify(transcript, null, 2));
  return transcript;
}

function marker(seconds, name, comment) {
  return {
    seconds: Math.max(0, Number(seconds) || 0),
    name,
    comment
  };
}

function srtTime(seconds) {
  const ms = Math.max(0, Math.round((Number(seconds) || 0) * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(r, 3)}`;
}

function writeSrt(job, segments) {
  const srtPath = path.join(CAPTION_DIR, `${safeName(job.payload.task_label || "captions")}-${job.id}.srt`);
  const body = segments.map((segment, index) => [
    String(index + 1),
    `${srtTime(segment.start)} --> ${srtTime(segment.end)}`,
    segment.text,
    ""
  ].join("\n")).join("\n");
  fs.writeFileSync(srtPath, body || "1\n00:00:00,000 --> 00:00:02,000\nNo speech detected.\n");
  return srtPath;
}

function transcriptPath(job, transcript) {
  const out = path.join(TRANSCRIPT_DIR, `${safeName(job.payload.task_label || "transcript")}-${job.id}.json`);
  fs.writeFileSync(out, JSON.stringify(transcript, null, 2));
  return out;
}

function words(text) {
  return String(text || "").toLowerCase().match(/[a-z0-9']+/g) || [];
}

function keywords(text, limit = 4) {
  const stop = new Set("the a an and or to of in on for with this that from about into when where who what why how is are was were be been it you me we they i our your their as at by".split(" "));
  const counts = new Map();
  for (const word of words(text)) {
    if (word.length < 4 || stop.has(word)) continue;
    counts.set(word, (counts.get(word) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([word]) => word);
}

function captionResponse(job, transcript) {
  const captionPath = writeSrt(job, transcript.segments);
  const transcriptFile = transcriptPath(job, transcript);
  const markers = transcript.segments.slice(0, 80).map((segment) =>
    marker(segment.start, "Caption", segment.text.slice(0, 240))
  );
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptFile,
    caption_path: captionPath,
    captions: transcript.segments,
    markers: markers.length ? markers : [marker(0, "Caption", "No speech detected.")]
  };
}

function chapterResponse(job, transcript, duration) {
  const segmentCount = transcript.segments.length;
  const target = Math.min(8, Math.max(3, Math.ceil(duration / 180)));
  const groupSize = Math.max(1, Math.ceil(segmentCount / target));
  const markers = [];
  for (let i = 0; i < segmentCount; i += groupSize) {
    const group = transcript.segments.slice(i, i + groupSize);
    const text = group.map((segment) => segment.text).join(" ");
    const key = keywords(text, 3).join(" ");
    markers.push(marker(group[0].start, `Chapter ${markers.length + 1}${key ? `: ${key}` : ""}`, text.slice(0, 260)));
  }
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers : [marker(0, "Chapter 1", "No speech detected.")]
  };
}

function profanityResponse(job, transcript) {
  const markers = [];
  for (const segment of transcript.segments) {
    const matches = [...segment.text.matchAll(PROFANITY_RE)].map((match) => match[0].toLowerCase());
    if (!matches.length) continue;
    markers.push(marker(segment.start, "Profanity filter candidate", `Detected: ${[...new Set(matches)].join(", ")}. Text: ${segment.text}`));
  }
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers : [marker(0, "Profanity filter", "No configured profanity terms detected.")],
    actions: markers.map((item) => ({
      type: String(job.payload.workflow_options && job.payload.workflow_options.profanityAction || "beep").toLowerCase(),
      start_seconds: item.seconds,
      end_seconds: item.seconds + 1,
      reason: item.comment
    }))
  };
}

function repeatResponse(job, transcript) {
  const seen = new Map();
  const markers = [];
  for (const segment of transcript.segments) {
    const key = words(segment.text).slice(0, 8).join(" ");
    if (key.length < 16) continue;
    if (seen.has(key)) {
      const first = seen.get(key);
      markers.push(marker(segment.start, "Repeat candidate", `Similar to ${srtTime(first.start)}: ${segment.text}`));
    } else {
      seen.set(key, segment);
    }
  }
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers : [marker(0, "Repeat scan", "No obvious repeated opening phrases detected.")],
    actions: markers.map((item) => ({
      type: "remove",
      start_seconds: item.seconds,
      end_seconds: item.seconds + 2,
      reason: item.comment
    }))
  };
}

function viralResponse(job, transcript) {
  const hookWords = /\b(secret|mistake|truth|crazy|wild|best|worst|nobody|everyone|watch|listen|important|money|story|learn|before|after|why|how)\b/i;
  const scored = transcript.segments.map((segment) => {
    let score = 0;
    if (hookWords.test(segment.text)) score += 3;
    if (/[?!]/.test(segment.text)) score += 2;
    if (segment.text.length > 60 && segment.text.length < 220) score += 1;
    score += keywords(segment.text, 3).length * 0.25;
    return { segment, score };
  }).sort((a, b) => b.score - a.score).slice(0, 5);
  const markers = scored.map((item, index) =>
    marker(item.segment.start, `Viral clip candidate ${index + 1}`, `Score ${item.score.toFixed(1)}: ${item.segment.text}`)
  );
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers : [marker(0, "Viral scan", "No transcript segments available to score.")]
  };
}

function brollLibraryAssets() {
  if (!fs.existsSync(BROLL_LIBRARY_DIR)) return [];
  const valid = /\.(mp4|mov|m4v|webm|png|jpg|jpeg)$/i;
  return fs.readdirSync(BROLL_LIBRARY_DIR)
    .filter((file) => valid.test(file))
    .map((file) => path.join(BROLL_LIBRARY_DIR, file));
}

function brollResponse(job, transcript) {
  const assets = brollLibraryAssets();
  const candidates = transcript.segments
    .filter((segment) => keywords(segment.text, 2).length)
    .slice(0, 6);
  const markers = candidates.map((segment, index) => {
    const key = keywords(segment.text, 3).join(", ");
    return marker(segment.start, `B-Roll slot: ${key || `Idea ${index + 1}`}`, segment.text.slice(0, 260));
  });
  const response = {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers : [marker(0, "B-Roll scan", "No transcript segments available for B-roll planning.")]
  };
  if (assets.length && markers.length) {
    response.brolls = markers.map((item, index) => ({
      title: item.name,
      prompt: item.comment,
      seconds: item.seconds,
      start_seconds: item.seconds,
      duration_seconds: Number(job.payload.workflow_options && job.payload.workflow_options.brollDuration) || 3,
      path: assets[index % assets.length]
    }));
    response.assets = response.brolls;
  } else if (PLACEHOLDER_MEDIA && markers.length) {
    response.brolls = markers.slice(0, 3).map((item, index) => brollAsset(job, item, index));
    response.assets = response.brolls;
    response.placeholder_media = true;
  }
  return response;
}

function podcastResponse(job, transcript) {
  const markers = [];
  for (let i = 1; i < transcript.segments.length; i += 1) {
    const prev = transcript.segments[i - 1];
    const current = transcript.segments[i];
    const gap = current.start - prev.end;
    if (gap > 1.2) {
      markers.push(marker(prev.end, "Podcast pacing gap", `Pause ${gap.toFixed(1)}s before: ${current.text}`));
    }
  }
  if (!markers.length && transcript.segments.length) {
    markers.push(marker(transcript.segments[0].start, "Podcast edit map", "Transcript created. Assign speaker/camera tracks in the panel and review active speaker cuts."));
  }
  return {
    status: "succeeded",
    source: "whisper",
    task: job.payload.task,
    progress: 1,
    transcript: transcript.text,
    transcript_path: transcriptPath(job, transcript),
    markers: markers.length ? markers.slice(0, 20) : [marker(0, "Podcast scan", "No speech segments available.")]
  };
}

async function silenceResponse(job, cap, duration) {
  if (!cap.ffmpeg) throw new Error("ffmpeg is required for real silence detection.");
  const sourcePath = sourcePathFrom(job);
  if (!sourcePath || !fs.existsSync(sourcePath)) throw new Error("No readable source media path was supplied for silence detection.");
  const threshold = String(job.payload.workflow_options && job.payload.workflow_options.silenceThreshold || "Balanced").toLowerCase();
  const minSilence = String(job.payload.workflow_options && job.payload.workflow_options.minSilence || "0.5s").replace(/[^\d.]/g, "") || "0.5";
  const noise = threshold === "aggressive" ? "-30dB" : threshold === "conservative" ? "-42dB" : "-36dB";
  const result = await run(cap.ffmpeg, [
    "-hide_banner",
    "-i", sourcePath,
    "-af", `silencedetect=noise=${noise}:d=${minSilence}`,
    "-f", "null",
    "-"
  ], { allowNonZero: true });
  const lines = String(result.stderr || "").split(/\r?\n/);
  const ranges = [];
  let start = null;
  for (const line of lines) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (startMatch) start = Number(startMatch[1]);
    const endMatch = line.match(/silence_end:\s*([0-9.]+)/);
    if (endMatch && start !== null) {
      const end = Number(endMatch[1]);
      if (end > start) ranges.push({ start, end });
      start = null;
    }
  }
  const markers = ranges.map((range) =>
    marker(range.start, "Silence removal candidate", `Detected silence ${range.start.toFixed(2)}s-${range.end.toFixed(2)}s`)
  );
  return {
    status: "succeeded",
    source: "ffmpeg",
    task: job.payload.task,
    progress: 1,
    markers: markers.length ? markers : [marker(0, "Silence scan", "No silence ranges detected with current threshold.")],
    actions: ranges.map((range) => ({
      type: "remove",
      start_seconds: range.start,
      end_seconds: Math.min(range.end, duration),
      reason: "ffmpeg silencedetect"
    }))
  };
}

function fallbackMarkers(job, reason, duration) {
  const task = String(job.payload.task || "").toLowerCase();
  const step = Math.max(8, Math.floor(duration / 4));
  const missing = reason || "Missing local analysis dependency.";
  if (task === "captions") return [marker(0, "Transcription unavailable", missing)];
  if (task === "chapter") return [0, step, step * 2, step * 3].map((s, i) => marker(Math.min(s, duration), `Chapter ${i + 1} scaffold`, missing));
  if (task === "brolls") {
    return [
      marker(Math.min(5, duration), "B-Roll planning unavailable", missing),
      marker(Math.min(Math.max(8, duration * 0.4), duration), "B-Roll fallback slot", "Add stock/local B-roll here after reviewing the transcript."),
      marker(Math.min(Math.max(12, duration * 0.7), duration), "B-Roll fallback slot", "Add cutaway, proof, screen recording, or visual detail here.")
    ];
  }
  if (task === "profanity") return [marker(0, "Profanity scan unavailable", missing)];
  if (task === "repeat") return [marker(0, "Repeat scan unavailable", missing)];
  if (task === "viral") return [marker(0, "Viral scoring unavailable", missing)];
  if (task === "podcast") return [marker(0, "Podcast transcript unavailable", missing)];
  return [marker(0, "Workflow fallback", missing)];
}

function fallbackActions(job, duration) {
  const task = String(job.payload.task || "").toLowerCase();
  if (task === "silences") {
    return [
      { type: "remove", start_seconds: Math.min(4, duration - 2), end_seconds: Math.min(5, duration - 1), reason: "Fallback silence candidate; install ffmpeg for real detection." }
    ].filter((action) => action.end_seconds > action.start_seconds);
  }
  if (task === "repeat") {
    return [
      { type: "remove", start_seconds: Math.min(6, duration - 3), end_seconds: Math.min(8, duration - 1), reason: "Fallback repeat candidate; install Whisper for real repeat detection." }
    ].filter((action) => action.end_seconds > action.start_seconds);
  }
  if (task === "profanity") {
    return [
      { type: "beep", start_seconds: Math.min(9, duration - 1), end_seconds: Math.min(10, duration), reason: "Fallback profanity candidate; install Whisper for real detection." }
    ].filter((action) => action.end_seconds > action.start_seconds);
  }
  return [];
}

async function workflowResponse(job) {
  const cap = detectCapabilities();
  const task = String(job.payload.task || "").toLowerCase();
  const duration = await mediaDurationSeconds(sourcePathFrom(job), cap).catch(() => Number.NaN);
  const cleanDuration = Number.isFinite(duration) ? duration : fallbackDuration(job.payload);
  job.progress = 0.15;
  job.message = "Analyzing media";

  try {
    if (task === "silences") return await silenceResponse(job, cap, cleanDuration);

    if (["captions", "chapter", "profanity", "repeat", "viral", "brolls", "podcast"].includes(task)) {
      const transcript = await transcribe(job, cap);
      job.progress = 0.85;
      if (task === "captions") return captionResponse(job, transcript);
      if (task === "chapter") return chapterResponse(job, transcript, cleanDuration);
      if (task === "profanity") return profanityResponse(job, transcript);
      if (task === "repeat") return repeatResponse(job, transcript);
      if (task === "viral") return viralResponse(job, transcript);
      if (task === "brolls") return brollResponse(job, transcript);
      if (task === "podcast") return podcastResponse(job, transcript);
    }
  } catch (err) {
    const message = err.message || String(err);
    const fallback = fallbackMarkers(job, message, cleanDuration);
    const fallbackResponse = {
      status: "succeeded",
      source: "capability-fallback",
      task: job.payload.task,
      progress: 1,
      missing_capabilities: true,
      summary: message,
      markers: fallback,
      actions: fallbackActions(job, cleanDuration),
      segments: fallback.map((item) => ({
        start_seconds: item.seconds,
        title: item.name,
        description: item.comment
      }))
    };
    if (task === "brolls" && PLACEHOLDER_MEDIA && fallback.length) {
      fallbackResponse.brolls = fallback.slice(0, 3).map((item, index) => brollAsset(job, item, index));
      fallbackResponse.assets = fallbackResponse.brolls;
      fallbackResponse.placeholder_media = true;
    }
    if (task === "captions") {
      const captionPath = writeSrt(job, [{ start: 0, end: 2, text: message }]);
      fallbackResponse.caption_path = captionPath;
    }
    return fallbackResponse;
  }

  const markers = fallbackMarkers(job, "No specialized workflow implementation matched this task.", cleanDuration);
  return {
    status: "succeeded",
    source: "fallback",
    task: job.payload.task,
    progress: 1,
    markers,
    segments: markers.map((item) => ({
      start_seconds: item.seconds,
      title: item.name,
      description: item.comment
    }))
  };
}

function dimensions(aspectRatio) {
  const ratio = String(aspectRatio || "16:9");
  if (ratio === "9:16") return { width: 720, height: 1280 };
  if (ratio === "1:1") return { width: 960, height: 960 };
  if (ratio === "4:5") return { width: 864, height: 1080 };
  if (ratio === "21:9") return { width: 1344, height: 576 };
  return { width: 1280, height: 720 };
}

function crcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = crcTable();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makePng(payload, sourceInfo) {
  const size = dimensions(payload.aspect_ratio);
  const promptHash = parseInt(hashString(String(payload.prompt || "local video gen") + JSON.stringify(sourceInfo || {})), 16);
  const seedHash = parseInt(hashString(String(payload.seed || promptHash)), 16);
  const width = size.width;
  const height = size.height;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const r0 = promptHash & 0xff;
  const g0 = (promptHash >>> 8) & 0xff;
  const b0 = (promptHash >>> 16) & 0xff;
  const r1 = seedHash & 0xff;
  const g1 = (seedHash >>> 8) & 0xff;
  const b1 = (seedHash >>> 16) & 0xff;
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset] = 0;
    offset += 1;
    for (let x = 0; x < width; x += 1) {
      const wave = Math.floor((Math.sin((x + y + promptHash % 360) / 28) + 1) * 34);
      const nx = x / Math.max(1, width - 1);
      const ny = y / Math.max(1, height - 1);
      raw[offset] = Math.min(255, Math.floor(r0 * (1 - nx) + r1 * nx) + wave);
      raw[offset + 1] = Math.min(255, Math.floor(g0 * (1 - ny) + g1 * ny) + wave);
      raw[offset + 2] = Math.min(255, Math.floor((b0 + b1) / 2) + Math.floor((nx + ny) * 45));
      offset += 3;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function finishGeneration(job) {
  if (job.path) return job.path;
  const fileName = `placeholder-${job.id}.png`;
  const outputPath = path.join(OUT_DIR, fileName);
  fs.writeFileSync(outputPath, makePng(job.payload, job.source));
  job.path = outputPath;
  return outputPath;
}

function fileUrlForPath(filePath) {
  return `http://${HOST}:${PORT}/files/${encodeURIComponent(path.basename(filePath))}`;
}

function brollAsset(job, markerItem, index) {
  const fileName = `broll-placeholder-${job.id}-${index + 1}.png`;
  const outputPath = path.join(OUT_DIR, fileName);
  if (!fs.existsSync(outputPath)) {
    const prompt = `${job.payload.prompt || job.payload.task_label || "B-roll"} ${markerItem.name || ""} ${markerItem.comment || ""}`;
    fs.writeFileSync(outputPath, makePng({ ...job.payload, prompt, aspect_ratio: "16:9" }, job.source));
  }
  return {
    title: markerItem.name || `B-Roll ${index + 1}`,
    prompt: markerItem.comment || "Generated B-roll insert",
    seconds: markerItem.seconds,
    start_seconds: markerItem.seconds,
    duration_seconds: Number(job.payload.workflow_options && job.payload.workflow_options.brollDuration) || 3,
    url: fileUrlForPath(outputPath),
    path: outputPath
  };
}

async function processJob(job) {
  try {
    job.status = "running";
    job.progress = 0.05;
    job.message = job.payload.task ? "Running local workflow analysis" : "Preparing generated media response";

    if (job.payload.task) {
      job.result = await workflowResponse(job);
    } else {
      const outputPath = finishGeneration(job);
      job.result = {
        id: job.id,
        status: "succeeded",
        progress: 1,
        source: "placeholder-generator",
        url: fileUrlForPath(outputPath),
        path: outputPath,
        note: "This local runner creates placeholder media. Point the endpoint at your real model runner for AI generation."
      };
    }

    job.status = "succeeded";
    job.progress = 1;
    job.message = "Complete";
  } catch (err) {
    job.status = "failed";
    job.progress = 1;
    job.error = err.message || String(err);
  }
}

function jobResponse(job) {
  if (job.status === "succeeded" && job.result) return { id: job.id, ...job.result };
  if (job.status === "failed") {
    return {
      id: job.id,
      status: "failed",
      progress: 1,
      error: job.error || "Job failed."
    };
  }
  return {
    id: job.id,
    status: job.status || "queued",
    progress: job.progress || 0,
    message: job.message || "Queued"
  };
}

function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "OPTIONS") {
    json(res, 204, {});
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    json(res, 200, {
      name: "Local Video Gen analysis runner",
      status: "ready",
      output_dir: OUT_DIR,
      capabilities: capabilitySummary(),
      workflows: ["silences", "captions", "repeat", "profanity", "chapter", "brolls", "resize", "podcast", "viral"],
      generation: "placeholder-only unless endpoint is replaced with a real model runner"
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/generate") {
    readGeneratePayload(req)
      .then(({ payload, source }) => {
        if (!payload.prompt) {
          json(res, 400, { error: "Missing prompt" });
          return;
        }
        const id = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
        const job = {
          id,
          payload,
          source,
          createdAt: Date.now(),
          status: "queued",
          progress: 0,
          message: "Queued"
        };
        jobs.set(id, job);
        setImmediate(() => processJob(job));
        json(res, 202, {
          job_id: id,
          status_url: `http://${HOST}:${PORT}/jobs/${id}`,
          status: "queued",
          progress: 0,
          received_source: source
        });
      })
      .catch((err) => json(res, 400, { error: err.message }));
    return;
  }

  const jobMatch = url.pathname.match(/^\/jobs\/([^/]+)$/);
  if (req.method === "GET" && jobMatch) {
    const job = jobs.get(jobMatch[1]);
    if (!job) {
      json(res, 404, { error: "Unknown job" });
      return;
    }
    json(res, 200, jobResponse(job));
    return;
  }

  const fileMatch = url.pathname.match(/^\/files\/([^/]+)$/);
  if (req.method === "GET" && fileMatch) {
    const safe = path.basename(decodeURIComponent(fileMatch[1]));
    const candidates = [OUT_DIR, UPLOAD_DIR, TRANSCRIPT_DIR, CAPTION_DIR, JOB_DIR].map((dir) => path.join(dir, safe));
    const filePath = candidates.find((candidate) => fs.existsSync(candidate));
    if (!filePath) {
      notFound(res);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = ext === ".srt" ? "application/x-subrip" :
      ext === ".json" ? "application/json" :
      ext === ".jpg" || ext === ".jpeg" ? "image/jpeg" :
      "image/png";
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      "Access-Control-Allow-Origin": "*",
      "Content-Type": type,
      "Content-Length": data.length
    });
    res.end(data);
    return;
  }

  notFound(res);
}

const server = http.createServer(route);
server.listen(PORT, HOST, () => {
  const cap = capabilitySummary();
  console.log(`Local Video Gen analysis runner listening at http://${HOST}:${PORT}`);
  console.log(`Outputs: ${OUT_DIR}`);
  console.log(`ffmpeg=${cap.ffmpeg} whisper=${cap.whisper} broll_library=${cap.broll_library || "none"}`);
});
