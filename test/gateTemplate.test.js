import test from "node:test";
import assert from "node:assert/strict";
import { createGateTemplate, restoreGateTemplate } from "../web/src/modules/gateTemplate.js";

const params = [{ name: "A", label: "Red" }, { name: "B", label: "Green" }];
const definition = { type: "rect", xParam: 0, yParam: 1, xMin: -1, xMax: 20, yMin: 3, yMax: 19 };

function makeTemplate() {
  return createGateTemplate({
    dataset: { params, name: "Reference.fcs" },
    plots: [{ id: "plot", xParam: 0, yParam: 1, xScale: "arcsinh", yScale: "symlog" }],
    gates: [
      { id: "1", parentId: "root", name: "Parent", definition },
      { id: "2", parentId: "1", name: "Child", definition },
    ],
  });
}

test("gate templates remap detectors by name and label while preserving plot scales and ancestry", () => {
  const template = JSON.parse(JSON.stringify(makeTemplate()));
  const { gates, plots, nextGateId } = restoreGateTemplate(template, [...params].reverse());
  assert.deepEqual(gates.map((gate) => gate.definition), [
    { ...definition, xParam: 1, yParam: 0 },
    { ...definition, xParam: 1, yParam: 0 },
  ]);
  assert.deepEqual(gates.map((gate) => gate.parentId), ["root", "1"]);
  assert.deepEqual([plots[0].xParam, plots[0].yParam, plots[0].xScale, plots[0].yScale],
    [1, 0, "arcsinh", "symlog"]);
  assert.equal(nextGateId, 3);
});

test("gate templates reject incompatible detector labels and cyclic hierarchy", () => {
  const template = makeTemplate();
  const wrongParams = [{ ...params[0], label: "Unexpected stain" }, params[1]];
  assert.throws(() => restoreGateTemplate(template, wrongParams), /channel missing or ambiguous/);
  template.gates[0].parentId = "2";
  assert.throws(() => restoreGateTemplate(template, params), /Invalid gate template hierarchy/);
});
