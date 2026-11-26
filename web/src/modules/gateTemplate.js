import { restorePlot, serializePlot } from "./session.js";

export function createGateTemplate(state) {
  if (!state.dataset || !state.gates.length) throw new Error("Create at least one gate before saving a template");
  return {
    type: "fcm-gate-template",
    version: 1,
    channels: state.dataset.params.map(({ name, label }) => ({ name, label })),
    plots: state.plots.map(serializePlot),
    gates: structuredClone(state.gates),
  };
}

export function restoreGateTemplate(template, params) {
  if (template?.type !== "fcm-gate-template" || template.version !== 1 ||
      !Array.isArray(template.channels) || !Array.isArray(template.plots) ||
      !Array.isArray(template.gates) || !template.gates.length) {
    throw new Error("Invalid or unsupported gate template");
  }

  function matchChannel(sourceIndex) {
    const channel = template.channels[sourceIndex];
    if (!Number.isInteger(sourceIndex) || typeof channel?.name !== "string" || !channel.name) {
      throw new Error("Invalid gate template channel");
    }
    const matches = params.flatMap((param, index) =>
      param.name === channel.name && param.label === channel.label ? [index] : []);
    if (matches.length !== 1) throw new Error(`FCS channel missing or ambiguous: ${channel.name} (${channel.label})`);
    return matches[0];
  }

  // Require parent-first order, as produced by the app, so cycles and orphans cannot enter the hierarchy.
  const knownIds = new Set(["root"]);
  const gates = template.gates.map(({ id, name, parentId, definition }) => {
    if (typeof id !== "string" || !id || knownIds.has(id) || !knownIds.has(parentId) ||
        typeof name !== "string" || !name || definition?.type !== "rect") {
      throw new Error("Invalid gate template hierarchy");
    }
    const { xMin, xMax, yMin, yMax } = definition;
    if (![xMin, xMax, yMin, yMax].every(Number.isFinite) || xMin > xMax || yMin > yMax) {
      throw new Error(`Invalid gate bounds: ${name}`);
    }
    knownIds.add(id);
    return {
      id, name, parentId,
      definition: { type: "rect", xParam: matchChannel(definition.xParam),
        yParam: matchChannel(definition.yParam), xMin, xMax, yMin, yMax },
    };
  });

  const plots = template.plots.map((plot) => restorePlot({
    ...plot, id: null, xParam: matchChannel(plot.xParam), yParam: matchChannel(plot.yParam),
  }, params.length));
  const nextGateId = gates.reduce((next, { id }) => {
    const numericId = Number(id);
    return Number.isSafeInteger(numericId) && numericId < Number.MAX_SAFE_INTEGER
      ? Math.max(next, numericId + 1) : next;
  }, 1);

  return { gates, plots, nextGateId };
}
