/* ExtendScript runs inside Premiere Pro. Keep it ES3-ish. */
(function () {
  if (!$._localVideoGen) {
    $._localVideoGen = {};
  }

  var TICKS_PER_SECOND = 254016000000;

  function esc(value) {
    return String(value)
      .replace(/\\/g, "\\\\")
      .replace(/"/g, "\\\"")
      .replace(/\r/g, "\\r")
      .replace(/\n/g, "\\n");
  }

  function ok(extra) {
    var out = '{"ok":true';
    if (extra) out += "," + extra;
    return out + "}";
  }

  function fail(message) {
    return '{"ok":false,"error":"' + esc(message) + '"}';
  }

  function normalizePath(path) {
    try {
      return File(path).fsName;
    } catch (_) {
      return String(path);
    }
  }

  function fileExists(path) {
    try {
      return File(path).exists;
    } catch (_) {
      return false;
    }
  }

  function findOrCreateBin(name) {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
      var child = root.children[i];
      if (child && child.name === name && child.type === ProjectItemType.BIN) {
        return child;
      }
    }
    return root.createBin(name);
  }

  function pathsEqual(left, right) {
    return normalizePath(left).toLowerCase() === normalizePath(right).toLowerCase();
  }

  function findProjectItemByMediaPath(container, mediaPath) {
    if (!container || !container.children) return null;
    for (var i = 0; i < container.children.numItems; i++) {
      var item = container.children[i];
      try {
        if (item && item.getMediaPath && pathsEqual(item.getMediaPath(), mediaPath)) return item;
      } catch (_) {}
      var nested = findProjectItemByMediaPath(item, mediaPath);
      if (nested) return nested;
    }
    return null;
  }

  function getTrack(sequence, oneBasedTrackIndex) {
    var index = parseInt(oneBasedTrackIndex, 10);
    if (isNaN(index) || index < 1) index = 1;
    index = index - 1;

    if (sequence.videoTracks.numTracks <= index) {
      return null;
    }
    return sequence.videoTracks[index];
  }

  function insertAtPlayhead(projectItem, mode, videoTrack) {
    var sequence = app.project.activeSequence;
    if (!sequence) return fail("No active sequence. Create or open a sequence first.");

    var trackNumber = parseInt(videoTrack, 10);
    if (isNaN(trackNumber) || trackNumber < 1) trackNumber = 1;
    var track = getTrack(sequence, trackNumber);
    if (!track) return fail("Active sequence does not have video track V" + trackNumber + ".");

    var playhead = sequence.getPlayerPosition();
    var ticks = String(playhead.ticks);
    var action = mode === "overwrite" ? "overwriteClip" : "insertClip";

    try {
      track[action](projectItem, ticks);
    } catch (primaryErr) {
      try {
        if (action === "overwriteClip") {
          track.insertClip(projectItem, ticks);
        } else {
          track.overwriteClip(projectItem, ticks);
        }
      } catch (fallbackErr) {
        return fail("Could not place clip on the sequence: " + fallbackErr.toString());
      }
    }

    return ok(
      '"inserted":true,' +
      '"sequence":"' + esc(sequence.name) + '",' +
      '"mode":"' + esc(mode) + '",' +
      '"videoTrack":' + trackNumber
    );
  }

  function importProjectItem(mediaPath, binName) {
    if (!mediaPath) throw new Error("Missing media path.");
    if (!fileExists(mediaPath)) throw new Error("File does not exist: " + mediaPath);

    var targetBin = findOrCreateBin(binName || "Local Video Gen Imports");
    var normalizedPath = normalizePath(mediaPath);
    var item = findProjectItemByMediaPath(targetBin, normalizedPath) || findProjectItemByMediaPath(app.project.rootItem, normalizedPath);

    if (!item) {
      var importAccepted = app.project.importFiles([normalizedPath], true, targetBin, false);
      if (!importAccepted) throw new Error("Premiere rejected the import request.");
      item = findProjectItemByMediaPath(targetBin, normalizedPath) || findProjectItemByMediaPath(app.project.rootItem, normalizedPath);
    }

    if (!item) throw new Error("Imported item was not found in the project panel.");
    return item;
  }

  function ensureProject() {
    if (!app.project) return "No open Premiere project.";
    if (!app.project.rootItem) return "Open or create a Premiere project first.";
    return "";
  }

  function ticksToTimecode(ticks) {
    var seconds = Number(ticks) / TICKS_PER_SECOND;
    if (isNaN(seconds) || seconds < 0) seconds = 0;
    var total = Math.floor(seconds);
    var hh = Math.floor(total / 3600);
    var mm = Math.floor((total % 3600) / 60);
    var ss = total % 60;
    function pad(value) { return value < 10 ? "0" + value : String(value); }
    return pad(hh) + ":" + pad(mm) + ":" + pad(ss);
  }

  function clipMediaPath(clip) {
    try {
      if (clip && clip.projectItem && clip.projectItem.getMediaPath) {
        return clip.projectItem.getMediaPath();
      }
    } catch (_) {}
    return "";
  }

  function clipName(clip) {
    try {
      if (clip && clip.name) return clip.name;
      if (clip && clip.projectItem && clip.projectItem.name) return clip.projectItem.name;
    } catch (_) {}
    return "Timeline clip";
  }

  function clipTicks(timeObject) {
    try {
      return String(timeObject.ticks);
    } catch (_) {
      return "";
    }
  }

  function serializeClip(clip, origin, trackIndex) {
    var mediaPath = clipMediaPath(clip);
    if (!mediaPath) return "";
    return ok(
      '"name":"' + esc(clipName(clip)) + '",' +
      '"path":"' + esc(normalizePath(mediaPath)) + '",' +
      '"origin":"' + esc(origin) + '",' +
      '"track":"V' + trackIndex + '",' +
      '"startTicks":"' + esc(clipTicks(clip.start)) + '",' +
      '"endTicks":"' + esc(clipTicks(clip.end)) + '"'
    );
  }

  function firstSelectedTimelineClip(sequence) {
    try {
      if (sequence.getSelection) {
        var selection = sequence.getSelection();
        if (selection && selection.length) {
          for (var i = 0; i < selection.length; i++) {
            if (clipMediaPath(selection[i])) return selection[i];
          }
        }
      }
    } catch (_) {}
    return null;
  }

  function trackIndexForClip(sequence, needle) {
    try {
      for (var t = 0; t < sequence.videoTracks.numTracks; t++) {
        var track = sequence.videoTracks[t];
        for (var c = 0; c < track.clips.numItems; c++) {
          if (track.clips[c] === needle) return t + 1;
        }
      }
    } catch (_) {}
    return 1;
  }

  function audioTrackIndexForClip(sequence, needle) {
    try {
      for (var t = 0; t < sequence.audioTracks.numTracks; t++) {
        var track = sequence.audioTracks[t];
        for (var c = 0; c < track.clips.numItems; c++) {
          if (track.clips[c] === needle) return t + 1;
        }
      }
    } catch (_) {}
    return 0;
  }

  function clipContainsTicks(clip, ticks) {
    try {
      var start = Number(clip.start.ticks);
      var end = Number(clip.end.ticks);
      var value = Number(ticks);
      return value >= start && value < end;
    } catch (_) {
      return false;
    }
  }

  function clipUnderPlayhead(sequence) {
    var playhead = sequence.getPlayerPosition();
    var ticks = String(playhead.ticks);
    for (var t = 0; t < sequence.videoTracks.numTracks; t++) {
      var track = sequence.videoTracks[t];
      for (var c = 0; c < track.clips.numItems; c++) {
        var clip = track.clips[c];
        if (clipContainsTicks(clip, ticks) && clipMediaPath(clip)) {
          return { clip: clip, trackIndex: t + 1 };
        }
      }
    }
    return null;
  }

  function selectedOrPlayheadClip(sequence) {
    var selected = firstSelectedTimelineClip(sequence);
    if (selected) {
      return {
        clip: selected,
        trackIndex: trackIndexForClip(sequence, selected),
        origin: "selected timeline clip"
      };
    }
    var underPlayhead = clipUnderPlayhead(sequence);
    if (underPlayhead) {
      return {
        clip: underPlayhead.clip,
        trackIndex: underPlayhead.trackIndex,
        origin: "clip under playhead"
      };
    }
    return null;
  }

  function findReferencedClip(sequence, referenceJson) {
    var reference = parseJson(referenceJson, null);
    if (!reference) return null;

    var wantedPath = reference.path ? normalizePath(reference.path) : "";
    var wantedStart = Number(reference.startTicks || reference.start_ticks || 0);
    var wantedTrack = parseInt(String(reference.track || "").replace(/[^0-9]/g, ""), 10);
    var best = null;
    var bestDelta = 999999999999;

    try {
      for (var t = 0; t < sequence.videoTracks.numTracks; t++) {
        var trackIndex = t + 1;
        if (!isNaN(wantedTrack) && wantedTrack > 0 && wantedTrack !== trackIndex) continue;
        var track = sequence.videoTracks[t];
        for (var c = 0; c < track.clips.numItems; c++) {
          var clip = track.clips[c];
          var pathMatches = wantedPath && pathsEqual(clipMediaPath(clip), wantedPath);
          var delta = Math.abs(numberTicks(clip.start) - wantedStart);
          var startsClose = delta < Math.round(TICKS_PER_SECOND / 2);
          if (!pathMatches && !startsClose) continue;
          if (pathMatches && delta < bestDelta) {
            best = { clip: clip, trackIndex: trackIndex, origin: "attached timeline clip" };
            bestDelta = delta;
          } else if (!best && startsClose) {
            best = { clip: clip, trackIndex: trackIndex, origin: "attached timeline clip by start time" };
            bestDelta = delta;
          }
        }
      }
    } catch (_) {}

    return best;
  }

  function makeTimeFromTicks(ticks) {
    var time = new Time();
    time.ticks = String(ticks);
    return time;
  }

  function parseJson(value, fallback) {
    try {
      if (typeof JSON !== "undefined" && JSON.parse) {
        return JSON.parse(value || "[]");
      }
      return eval("(" + (value || "[]") + ")");
    } catch (_) {
      return fallback;
    }
  }

  function numberTicks(timeObject) {
    try {
      return Number(timeObject.ticks);
    } catch (_) {
      return 0;
    }
  }

  function secondsToTicks(seconds) {
    var value = Number(seconds);
    if (isNaN(value)) value = 0;
    return Math.round(value * TICKS_PER_SECOND);
  }

  function clipDurationTicks(clip) {
    return Math.max(0, numberTicks(clip.end) - numberTicks(clip.start));
  }

  function findTrackItemAtStart(track, startTicks, projectItem) {
    var target = Number(startTicks);
    var best = null;
    var bestDelta = 999999999999;
    try {
      for (var i = 0; i < track.clips.numItems; i++) {
        var clip = track.clips[i];
        var delta = Math.abs(numberTicks(clip.start) - target);
        if (delta < bestDelta) {
          if (!projectItem || clip.projectItem === projectItem) {
            best = clip;
            bestDelta = delta;
          }
        }
      }
    } catch (_) {}
    return bestDelta < Math.round(TICKS_PER_SECOND / 2) ? best : null;
  }

  function trackItemOverlapsRange(clip, startTicks, endTicks) {
    try {
      var start = numberTicks(clip.start);
      var end = numberTicks(clip.end);
      var tolerance = Math.round(TICKS_PER_SECOND / 8);
      return start < Number(endTicks) + tolerance && end > Number(startTicks) - tolerance;
    } catch (_) {
      return false;
    }
  }

  function findLinkedAudioItems(sequence, referenceClip) {
    var matches = [];
    var referencePath = clipMediaPath(referenceClip);
    if (!referencePath) return matches;

    var startTicks = numberTicks(referenceClip.start);
    var endTicks = numberTicks(referenceClip.end);
    try {
      for (var t = 0; t < sequence.audioTracks.numTracks; t++) {
        var track = sequence.audioTracks[t];
        for (var c = 0; c < track.clips.numItems; c++) {
          var audioClip = track.clips[c];
          if (!trackItemOverlapsRange(audioClip, startTicks, endTicks)) continue;
          if (!pathsEqual(clipMediaPath(audioClip), referencePath)) continue;
          matches.push({ clip: audioClip, track: track, trackIndex: t + 1 });
        }
      }
    } catch (_) {}
    return matches;
  }

  function normalizeRemoveActions(actions, durationTicks) {
    var ranges = [];
    for (var i = 0; i < actions.length; i++) {
      var action = actions[i] || {};
      var kind = String(action.type || action.action || "").toLowerCase();
      if (kind && kind !== "remove" && kind !== "cut" && kind !== "delete" && kind !== "mute") continue;

      var startSeconds = action.start_seconds;
      if (startSeconds === undefined) startSeconds = action.start;
      if (startSeconds === undefined) startSeconds = action.seconds;

      var endSeconds = action.end_seconds;
      if (endSeconds === undefined) endSeconds = action.end;
      if (endSeconds === undefined && action.duration_seconds !== undefined) {
        endSeconds = Number(startSeconds) + Number(action.duration_seconds);
      }
      if (endSeconds === undefined) endSeconds = Number(startSeconds) + 1;

      var startTicks = Math.max(0, Math.min(durationTicks, secondsToTicks(startSeconds)));
      var endTicks = Math.max(0, Math.min(durationTicks, secondsToTicks(endSeconds)));
      if (endTicks > startTicks) {
        ranges.push({ start: startTicks, end: endTicks });
      }
    }

    ranges.sort(function (a, b) { return a.start - b.start; });
    var merged = [];
    for (var r = 0; r < ranges.length; r++) {
      var current = ranges[r];
      if (!merged.length || current.start > merged[merged.length - 1].end) {
        merged.push(current);
      } else if (current.end > merged[merged.length - 1].end) {
        merged[merged.length - 1].end = current.end;
      }
    }
    return merged;
  }

  function keepRangesFromRemovals(removals, durationTicks) {
    var keeps = [];
    var cursor = 0;
    for (var i = 0; i < removals.length; i++) {
      if (removals[i].start > cursor) {
        keeps.push({ start: cursor, end: removals[i].start });
      }
      cursor = Math.max(cursor, removals[i].end);
    }
    if (cursor < durationTicks) {
      keeps.push({ start: cursor, end: durationTicks });
    }
    return keeps;
  }

  function setTrackItemRange(trackItem, sequenceStartTicks, sourceInTicks, sourceOutTicks) {
    var duration = Math.max(1, sourceOutTicks - sourceInTicks);
    trackItem.inPoint = makeTimeFromTicks(sourceInTicks);
    trackItem.outPoint = makeTimeFromTicks(sourceOutTicks);
    trackItem.start = makeTimeFromTicks(sequenceStartTicks);
    trackItem.end = makeTimeFromTicks(sequenceStartTicks + duration);
  }

  function setTrackItemTimelineDuration(trackItem, sequenceStartTicks, durationTicks) {
    var cleanDuration = Math.max(1, Number(durationTicks) || secondsToTicks(3));
    try { trackItem.start = makeTimeFromTicks(sequenceStartTicks); } catch (_) {}
    try { trackItem.end = makeTimeFromTicks(sequenceStartTicks + cleanDuration); } catch (_) {}
    try { trackItem.inPoint = makeTimeFromTicks(0); } catch (_) {}
    try { trackItem.outPoint = makeTimeFromTicks(cleanDuration); } catch (_) {}
  }

  function createSequenceMarker(sequence, seconds) {
    var cleanSeconds = parseFloat(seconds);
    if (isNaN(cleanSeconds) || cleanSeconds < 0) cleanSeconds = 0;

    try {
      return sequence.markers.createMarker(cleanSeconds);
    } catch (_) {}

    try {
      return sequence.markers.createMarker(String(cleanSeconds));
    } catch (_) {}

    try {
      return sequence.markers.createMarker(makeTimeFromTicks(secondsToTicks(cleanSeconds)));
    } catch (timeErr) {
      throw new Error("Could not create sequence marker at " + cleanSeconds + "s: " + timeErr.toString());
    }
  }

  function fillMarker(marker, name, comment) {
    try { marker.name = name || "LocalCut"; } catch (_) {}
    try { marker.comments = comment || ""; } catch (_) {}
    try { marker.end = marker.start; } catch (_) {}
  }

  function insertTrimmedTrackItem(sequence, track, projectItem, sequenceStartTicks, sourceInTicks, sourceOutTicks, videoTrackIndex, audioTrackIndex) {
    var duration = Math.max(1, sourceOutTicks - sourceInTicks);
    try {
      if (audioTrackIndex > 0) {
        track.overwriteClip(projectItem, String(sequenceStartTicks), videoTrackIndex - 1, audioTrackIndex - 1);
      } else {
        track.overwriteClip(projectItem, String(sequenceStartTicks));
      }
    } catch (overwriteErr) {
      try {
        if (audioTrackIndex > 0) {
          track.insertClip(projectItem, String(sequenceStartTicks), videoTrackIndex - 1, audioTrackIndex - 1);
        } else {
          track.insertClip(projectItem, String(sequenceStartTicks));
        }
      } catch (insertErr) {
        throw new Error("Could not insert replacement segment: " + insertErr.toString());
      }
    }

    var inserted = findTrackItemAtStart(track, sequenceStartTicks, projectItem);
    if (!inserted) throw new Error("Inserted replacement segment could not be found on the track.");
    setTrackItemRange(inserted, sequenceStartTicks, sourceInTicks, sourceOutTicks);
    if (audioTrackIndex > 0 && sequence.audioTracks && sequence.audioTracks.numTracks >= audioTrackIndex) {
      var audioTrack = sequence.audioTracks[audioTrackIndex - 1];
      var audioInserted = findTrackItemAtStart(audioTrack, sequenceStartTicks, projectItem);
      if (audioInserted) {
        setTrackItemRange(audioInserted, sequenceStartTicks, sourceInTicks, sourceOutTicks);
      }
    }
    return duration;
  }

  function setHoldInterpolation(property, keyTime) {
    try {
      if (property.setInterpolationTypeAtKey) {
        property.setInterpolationTypeAtKey(keyTime, 4, 4);
        return;
      }
    } catch (_) {}

    try {
      if (property.setTemporalEaseAtKey) {
        property.setTemporalEaseAtKey(keyTime, [], []);
      }
    } catch (_) {}
  }

  function setScaleAtTime(scaleProperty, time, scale) {
    if (scaleProperty.addKey) {
      try { scaleProperty.addKey(time); } catch (_) {}
    }

    if (scaleProperty.setValueAtKey) {
      scaleProperty.setValueAtKey(time, scale, true);
      return;
    }

    if (scaleProperty.setValue) {
      scaleProperty.setValue(scale, true);
      return;
    }

    throw new Error("Scale property cannot be keyframed in this Premiere version.");
  }

  function applyStaticScalePunchIn(clip, scale) {
    // Index pathing avoids localized display names. Motion is the second component;
    // Scale is the second Motion property in Premiere's timeline clip component stack.
    var motionComponent = clip.components[1];
    if (!motionComponent || !motionComponent.properties) {
      throw new Error("Could not access the clip Motion component.");
    }

    var scaleProperty = motionComponent.properties[1];
    if (!scaleProperty) {
      throw new Error("Could not access the Motion Scale property.");
    }

    if (scaleProperty.setTimeVarying) {
      scaleProperty.setTimeVarying(true);
    }

    var startTicks = 0;
    try {
      startTicks = Number(clip.start.ticks);
    } catch (_) {
      startTicks = 0;
    }

    var startTime = makeTimeFromTicks(startTicks);
    setScaleAtTime(scaleProperty, startTime, scale);
    setHoldInterpolation(scaleProperty, startTime);
  }

  $._localVideoGen.ping = function () {
    try {
      var host = "Premiere ready";
      if (app.project && app.project.name) host = "Premiere: " + app.project.name;
      return ok('"host":"' + esc(host) + '"');
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.getSequenceSummary = function () {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence.");

      var durationTicks = "0";
      try { durationTicks = String(sequence.end.ticks); } catch (_) {}

      return ok(
        '"name":"' + esc(sequence.name) + '",' +
        '"videoTracks":' + sequence.videoTracks.numTracks + ',' +
        '"audioTracks":' + sequence.audioTracks.numTracks + ',' +
        '"durationTicks":"' + esc(durationTicks) + '",' +
        '"durationText":"' + esc(ticksToTimecode(durationTicks)) + '"'
      );
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.importMedia = function (mediaPath, destination, videoTrack) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var item = importProjectItem(mediaPath, "Local Video Gen Imports");

      if (destination === "insert" || destination === "overwrite" || destination === "activeSequence") {
        return insertAtPlayhead(item, destination === "overwrite" ? "overwrite" : "insert", videoTrack || "1");
      }

      return ok('"inserted":false,"bin":"Local Video Gen Imports"');
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.placeBrolls = function (placementsJson, videoTrack) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence. Open a sequence before placing B-roll.");

      var trackNumber = parseInt(videoTrack, 10);
      if (isNaN(trackNumber) || trackNumber < 1) trackNumber = 2;
      var track = getTrack(sequence, trackNumber);
      if (!track) return fail("Active sequence does not have video track V" + trackNumber + ".");

      var placements = parseJson(placementsJson, []);
      if (!placements || !placements.length) return ok('"placed":false,"count":0,"message":"No B-roll placements supplied."');

      var placed = 0;
      for (var i = 0; i < placements.length; i++) {
        var placement = placements[i] || {};
        var mediaPath = placement.path || placement.media_path || placement.local_path || "";
        if (!mediaPath) continue;

        var item = importProjectItem(mediaPath, "Local Video Gen B-Rolls");
        var seconds = placement.seconds;
        if (seconds === undefined) seconds = placement.start_seconds;
        if (seconds === undefined) seconds = placement.start;
        var startTicks = secondsToTicks(seconds || 0);
        var durationSeconds = placement.duration_seconds;
        if (durationSeconds === undefined) durationSeconds = placement.duration;
        var durationTicks = secondsToTicks(durationSeconds || 3);

        try {
          track.overwriteClip(item, String(startTicks));
        } catch (overwriteErr) {
          track.insertClip(item, String(startTicks));
        }

        var inserted = findTrackItemAtStart(track, startTicks, item);
        if (inserted) {
          setTrackItemTimelineDuration(inserted, startTicks, durationTicks);
          try { inserted.name = placement.title || placement.name || clipName(inserted); } catch (_) {}
        }
        placed++;
      }

      return ok('"placed":true,"count":' + placed + ',"track":"V' + trackNumber + '"');
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.getTimelineSource = function () {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence. Open a sequence, select a clip, or park the playhead over one.");

      var selected = firstSelectedTimelineClip(sequence);
      if (selected) {
        return serializeClip(selected, "selected timeline clip", trackIndexForClip(sequence, selected));
      }

      var playheadClip = clipUnderPlayhead(sequence);
      if (playheadClip) {
        return serializeClip(playheadClip.clip, "clip under playhead", playheadClip.trackIndex);
      }

      return fail("No selected timeline clip and no video clip under the playhead.");
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.autoZoomSelectedClip = function (scale, referenceJson) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence. Open a sequence, select a clip, or park the playhead over one.");

      var target = selectedOrPlayheadClip(sequence) || findReferencedClip(sequence, referenceJson);
      if (!target) return fail("No selected, playhead, or attached timeline clip could be found.");

      var cleanScale = parseFloat(scale);
      if (isNaN(cleanScale) || cleanScale < 100) cleanScale = 130;

      applyStaticScalePunchIn(target.clip, cleanScale);
      return ok(
        '"name":"' + esc(clipName(target.clip)) + '",' +
        '"scale":' + cleanScale + ',' +
        '"track":"V' + target.trackIndex + '",' +
        '"ticksPerSecond":"' + TICKS_PER_SECOND + '"'
      );
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.addWorkflowMarker = function (name, comment, offsetSeconds) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence.");
      if (!sequence.markers || !sequence.markers.createMarker) return fail("Sequence markers are unavailable in this Premiere version.");

      var seconds = parseFloat(offsetSeconds);
      if (isNaN(seconds) || seconds < 0) seconds = 0;
      var marker = createSequenceMarker(sequence, seconds);
      fillMarker(marker, name || "LocalCut", comment || "");
      return ok('"marker":true,"name":"' + esc(marker.name) + '"');
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.addWorkflowMarkers = function (markersJson, fallbackName) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence.");
      if (!sequence.markers || !sequence.markers.createMarker) return fail("Sequence markers are unavailable in this Premiere version.");

      var markers = [];
      try {
        if (typeof JSON !== "undefined" && JSON.parse) {
          markers = JSON.parse(markersJson || "[]");
        } else {
          markers = eval("(" + (markersJson || "[]") + ")");
        }
      } catch (parseErr) {
        return fail("Could not parse workflow markers: " + parseErr.toString());
      }

      if (!markers || !markers.length) {
        markers = [{ seconds: 0, name: fallbackName || "LocalCut", comment: "Workflow completed." }];
      }

      var count = 0;
      for (var i = 0; i < markers.length; i++) {
        var item = markers[i] || {};
        var seconds = parseFloat(item.seconds);
        if (isNaN(seconds) || seconds < 0) seconds = 0;
        var marker = createSequenceMarker(sequence, seconds);
        fillMarker(marker, item.name || fallbackName || "LocalCut", item.comment || item.comments || "");
        count++;
      }

      return ok('"markers":true,"count":' + count);
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.applyCutPlanToSelectedClip = function (actionsJson) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence. Select a clip or park the playhead over one.");

      var target = selectedOrPlayheadClip(sequence);
      if (!target) return fail("No selected timeline clip and no video clip under the playhead.");

      var clip = target.clip;
      var track = sequence.videoTracks[target.trackIndex - 1];
      if (!track) return fail("Could not resolve the selected clip's video track.");
      if (!clip.projectItem) return fail("Selected clip does not expose a source project item.");

      var actions = parseJson(actionsJson, []);
      var durationTicks = clipDurationTicks(clip);
      var removals = normalizeRemoveActions(actions, durationTicks);
      if (!removals.length) return ok('"edited":false,"segments":0,"removed":0,"message":"No removable ranges in cut plan."');

      var keeps = keepRangesFromRemovals(removals, durationTicks);
      if (!keeps.length) return fail("Cut plan would remove the entire selected clip; refusing to leave an empty timeline span.");

      var projectItem = clip.projectItem;
      var originalStartTicks = numberTicks(clip.start);
      var originalSourceInTicks = numberTicks(clip.inPoint);
      var linkedAudio = findLinkedAudioItems(sequence, clip);
      var primaryAudioTrackIndex = linkedAudio.length ? linkedAudio[0].trackIndex : 0;
      var inserted = 0;
      var audioInserted = 0;
      var cursor = originalStartTicks;

      for (var a = 0; a < linkedAudio.length; a++) {
        try {
          linkedAudio[a].clip.remove(0, 1);
        } catch (audioRemoveErr) {
          try {
            linkedAudio[a].clip.disabled = true;
          } catch (_) {}
        }
      }

      try {
        clip.remove(0, 1);
      } catch (removeErr) {
        try {
          clip.disabled = true;
        } catch (_) {}
      }

      for (var i = 0; i < keeps.length; i++) {
        var keep = keeps[i];
        var sourceIn = originalSourceInTicks + keep.start;
        var sourceOut = originalSourceInTicks + keep.end;
        cursor += insertTrimmedTrackItem(sequence, track, projectItem, cursor, sourceIn, sourceOut, target.trackIndex, primaryAudioTrackIndex);
        inserted++;
        if (primaryAudioTrackIndex > 0) audioInserted++;
      }

      return ok(
        '"edited":true,' +
        '"segments":' + inserted + ',' +
        '"audioSegments":' + audioInserted + ',' +
        '"linkedAudioTracks":' + linkedAudio.length + ',' +
        '"removed":' + removals.length + ',' +
        '"track":"V' + target.trackIndex + '",' +
        '"audioTrack":"' + (primaryAudioTrackIndex > 0 ? "A" + primaryAudioTrackIndex : "") + '",' +
        '"name":"' + esc(clipName(clip)) + '"'
      );
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.resizeActiveSequence = function (preset) {
    try {
      var projectError = ensureProject();
      if (projectError) return fail(projectError);
      var sequence = app.project.activeSequence;
      if (!sequence) return fail("No active sequence.");
      if (!sequence.getSettings || !sequence.setSettings) return fail("Sequence resizing is unavailable in this Premiere version.");

      var clean = String(preset || "9:16");
      var width = 1080;
      var height = 1920;
      if (clean === "16:9") {
        width = 1920;
        height = 1080;
      } else if (clean === "1:1") {
        width = 1920;
        height = 1920;
      } else if (clean === "4:5") {
        width = 1080;
        height = 1350;
      }

      var settings = sequence.getSettings();
      settings.videoFrameWidth = width;
      settings.videoFrameHeight = height;
      var applied = sequence.setSettings(settings);
      if (applied === false) return fail("Premiere rejected the sequence resize request.");

      return ok('"resized":true,"preset":"' + esc(clean) + '","width":' + width + ',"height":' + height);
    } catch (err) {
      return fail(err.toString());
    }
  };

  $._localVideoGen.revealPath = function (mediaPath) {
    try {
      if (!mediaPath) return fail("Missing media path.");
      if (!fileExists(mediaPath)) return fail("File does not exist: " + mediaPath);
      var command = 'open -R "' + normalizePath(mediaPath).replace(/"/g, '\\"') + '"';
      system.callSystem(command);
      return ok('"revealed":true');
    } catch (err) {
      return fail(err.toString());
    }
  };
})();
