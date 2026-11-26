import { readFcsData } from "../modules/fcs.js";
import {
  buildCompensationTransform,
  buildTransformRows,
} from "../modules/compMath.js";
import { computeGateStatsFromChannels } from "../modules/gateStats.js";
import { transformValue } from "../modules/transforms.js";

let abortFlag = false;
let full = null; // { nEvents, nParams, channels: Float64Array[] }
let appliedRevision = null;

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    switch (msg?.type) {
      case "apply": {
        abortFlag = false;
        full = null;
        appliedRevision = msg.revision ?? null;
        const result = await applyToAllEvents(msg);
        if (!result) return;
        full = result.full;
        postMessage({ type: "apply-done", nEvents: full.nEvents, nParams: full.nParams, revision: appliedRevision });
        return;
      }
      case "density": {
        if (!full) {
          postMessage({ type: "density-error", requestId: msg.requestId, plotId: msg.plotId, key: msg.key, message: "No full data" });
          return;
        }
        const res = computeDensity(full, msg);
        postMessage(
          {
            type: "density-result",
            requestId: msg.requestId,
            plotId: msg.plotId,
            key: msg.key,
            width: res.width,
            height: res.height,
            counts: res.counts.buffer,
            maxCount: res.maxCount,
            nPassed: res.nPassed,
            total: res.total,
          },
          [res.counts.buffer],
        );
        return;
      }
      case "gate-stats": {
        if (!full) {
          postMessage({ type: "gate-stats-error", requestId: msg.requestId, message: "No full data" });
          return;
        }
        const rows = computeGateStatsFromChannels({
          channels: full.channels,
          nEvents: full.nEvents,
          gates: msg.gates,
        });
        postMessage({ type: "gate-stats-result", requestId: msg.requestId, rows });
        return;
      }
      case "cancel": {
        abortFlag = true;
        return;
      }
      case "clear": {
        abortFlag = true;
        full = null;
        appliedRevision = null;
        postMessage({ type: "cleared" });
        return;
      }
      default:
        return;
    }
  } catch (err) {
    postMessage({
      type: "error",
      message: String(err?.message ?? err),
      stack: String(err?.stack ?? ""),
    });
  }
};

async function applyToAllEvents(msg) {
  const file = msg.file;
  if (!(file instanceof Blob)) throw new Error("Worker apply: expected file Blob");
  const coeffsIn = msg.coeffs;
  if (!(coeffsIn instanceof ArrayBuffer)) throw new Error("Worker apply: expected coeffs ArrayBuffer");

  postMessage({ type: "apply-progress", done: 0, total: 1, phase: "reading" });
  const buf = await file.arrayBuffer();
  if (abortFlag) {
    postMessage({ type: "apply-cancelled" });
    return null;
  }

  postMessage({ type: "apply-progress", done: 0, total: 1, phase: "parsing" });
  const { nEvents, params, readEvent } = readFcsData(buf);
  const nParams = params.length;
  const coeffs = new Float32Array(coeffsIn);
  if (coeffs.length !== nParams * nParams) {
    throw new Error(`Worker apply: coeff length mismatch (expected ${nParams * nParams}, got ${coeffs.length})`);
  }

  postMessage({ type: "apply-progress", done: 0, total: nEvents, phase: "applying" });

  const transform = buildCompensationTransform(nParams, coeffs);
  const transformRows = buildTransformRows(transform, nParams);

  const channels = Array.from({ length: nParams }, () => new Float64Array(nEvents));
  const eventVals = new Float64Array(nParams);

  const chunk = 8192;
  for (let e = 0; e < nEvents; e++) {
    if (e % chunk === 0) {
      postMessage({ type: "apply-progress", done: e, total: nEvents, phase: "applying" });
      if (e > 0) await new Promise((resolve) => setTimeout(resolve, 0));
      if (abortFlag) {
        postMessage({ type: "apply-cancelled" });
        return null;
      }
    }
    readEvent(e, eventVals);

    for (let to = 0; to < nParams; to++) {
      let v = 0;
      const fromList = transformRows[to];
      for (let i = 0; i < fromList.length; i++) v += fromList[i].coeff * eventVals[fromList[i].from];
      channels[to][e] = v;
    }

  }

  postMessage({ type: "apply-progress", done: nEvents, total: nEvents, phase: "finalizing" });
  return { full: { nEvents, nParams, channels } };
}

function computeDensity(fullData, msg) {
  const nEvents = fullData.nEvents;
  const channels = fullData.channels;

  const xParam = Number(msg.xParam ?? 0);
  const yParam = Number(msg.yParam ?? 1);
  const xScale = String(msg.xScale ?? msg.scale ?? "linear");
  const yScale = String(msg.yScale ?? msg.scale ?? "linear");
  const axisRanges = msg.axisRanges ?? {};
  const scaleParams = msg.scaleParams ?? {};

  const binsW = Math.max(8, Math.min(512, Number(msg.binsW ?? 256)));
  const binsH = Math.max(8, Math.min(512, Number(msg.binsH ?? 256)));
  const counts = new Uint32Array(binsW * binsH);

  const xMinT = transformValue(xScale, axisRanges.xMin ?? 0, scaleParams);
  const xMaxT = transformValue(xScale, axisRanges.xMax ?? 1, scaleParams);
  const yMinT = transformValue(yScale, axisRanges.yMin ?? 0, scaleParams);
  const yMaxT = transformValue(yScale, axisRanges.yMax ?? 1, scaleParams);

  const denomX = xMaxT - xMinT || 1;
  const denomY = yMaxT - yMinT || 1;

  const gates = Array.isArray(msg.gates) ? msg.gates : [];

  let maxCount = 0;
  let nPassed = 0;

  for (let e = 0; e < nEvents; e++) {
    let pass = true;
    for (let gi = 0; gi < gates.length; gi++) {
      const g = gates[gi];
      if (!g) continue;
      const gx = channels[g.xParam]?.[e];
      const gy = channels[g.yParam]?.[e];
      if (!(gx >= g.xMin && gx <= g.xMax && gy >= g.yMin && gy <= g.yMax)) {
        pass = false;
        break;
      }
    }
    if (!pass) continue;

    const xv = channels[xParam]?.[e];
    const yv = channels[yParam]?.[e];
    const xt = transformValue(xScale, xv, scaleParams);
    const yt = transformValue(yScale, yv, scaleParams);
    const nx = (xt - xMinT) / denomX;
    const ny = (yt - yMinT) / denomY;
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) continue;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) continue;

    const bx = clampInt(Math.floor(nx * binsW), 0, binsW - 1);
    const by = clampInt(binsH - 1 - Math.floor(ny * binsH), 0, binsH - 1);
    const binIdx = by * binsW + bx;
    const c = ++counts[binIdx];
    if (c > maxCount) maxCount = c;
    nPassed++;
  }

  return { width: binsW, height: binsH, counts, maxCount, nPassed, total: nEvents };
}

function clampInt(x, min, max) {
  const xi = x | 0;
  return Math.max(min, Math.min(max, xi));
}
