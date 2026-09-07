const TICKS_PER_SECOND = 254016000000;
const MOTION_COMPONENT_INDEX = 1;
const SCALE_PARAM_INDEX = 1;

function secondsToTicks(seconds) {
  return Math.round(Number(seconds) * TICKS_PER_SECOND);
}

async function getActiveSequence(app) {
  const project = await app.Project.getActiveProject();
  if (!project) throw new Error("No active project.");
  const sequence = await project.getActiveSequence();
  if (!sequence) throw new Error("No active sequence.");
  return sequence;
}

async function getSelectedVideoClip(app) {
  const { constants } = app;
  const sequence = await getActiveSequence(app);
  const videoTracks = await sequence.getVideoTracks();

  for (const track of videoTracks) {
    const clips = await track.getTrackItems(constants.TrackItemType.CLIP, false);
    for (const clip of clips) {
      if (await clip.getIsSelected()) return clip;
    }
  }

  throw new Error("Select a video clip in the active sequence first.");
}

async function getScaleParamByIndex(clip) {
  const chain = await clip.getComponentChain();
  const motion = await chain.getComponentAtIndex(MOTION_COMPONENT_INDEX);
  if (!motion) throw new Error("Motion component not found at index 1.");

  const scale = await motion.getParam(SCALE_PARAM_INDEX);
  if (!scale) throw new Error("Scale parameter not found at Motion param index 1.");
  return scale;
}

async function setHoldInterpolation(scaleParam, tickTime, app) {
  if (typeof scaleParam.setInterpolationTypeAtKey === "function") {
    await scaleParam.setInterpolationTypeAtKey(tickTime, app.constants.InterpolationMode.HOLD);
  }
}

async function applyZoomPunchInToSelectedClip(scalePercent = 130) {
  const app = require("premierepro");
  const clip = await getSelectedVideoClip(app);
  const scaleParam = await getScaleParamByIndex(clip);

  if (typeof scaleParam.setTimeVarying === "function") {
    await scaleParam.setTimeVarying(true);
  }

  const start = await clip.getStartTime();
  const startTicks = start && start.ticks !== undefined ? Number(start.ticks) : secondsToTicks(0);

  if (typeof scaleParam.addKey === "function") {
    await scaleParam.addKey(startTicks);
  }

  if (typeof scaleParam.setValueAtKey === "function") {
    await scaleParam.setValueAtKey(startTicks, Number(scalePercent));
  } else if (typeof scaleParam.setValue === "function") {
    await scaleParam.setValue(Number(scalePercent));
  } else {
    throw new Error("Scale parameter does not expose a supported value setter.");
  }

  await setHoldInterpolation(scaleParam, startTicks, app);
  return { scale: Number(scalePercent), ticks: startTicks };
}

module.exports = {
  TICKS_PER_SECOND,
  secondsToTicks,
  applyZoomPunchInToSelectedClip
};
