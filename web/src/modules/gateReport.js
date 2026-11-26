import { createPlotCard } from "./plotCard.js";
import { createPlotState } from "./plotState.js";

export function populateGateReport(report, state) {
  report.replaceChildren();
  const title = document.createElement("h1");
  title.textContent = "Flow cytometry gate report";
  const sample = document.createElement("p");
  sample.textContent = state.dataset.name;
  const note = document.createElement("p");
  note.textContent = "Counts use all events with the current compensation. Each plot shows a sample of the parent population with the gate outlined.";
  report.append(title, sample, note);

  const table = document.createElement("table");
  const header = table.createTHead().insertRow();
  for (const value of ["Gate", "Parent", "Count", "% of parent", "% of total"]) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = value;
    header.appendChild(cell);
  }
  const names = new Map(state.gateStats.rows.map((row) => [row.id, row.name]));
  const body = table.createTBody();
  for (const row of state.gateStats.rows) {
    const tr = body.insertRow();
    for (const value of [row.name, names.get(row.parentId) ?? "—", row.count,
      row.pctParent.toFixed(2), row.pctTotal.toFixed(2)]) {
      tr.insertCell().textContent = value;
    }
  }
  report.appendChild(table);

  for (const gate of state.gates) {
    const { xParam, yParam } = gate.definition;
    const source = state.plots.find((plot) => plot.xParam === xParam && plot.yParam === yParam);
    const plot = createPlotState({ ...source, xParam, yParam, mode: "scatter" });
    const reportState = { ...state, selectedGateId: gate.id, gatingArmed: false };
    const card = createPlotCard(reportState, plot, () => {}, { showParentEvents: true });
    card.el.classList.add("gate-report-renderer");
    report.appendChild(card.el);
    try {
      card.render();
      const canvas = card.el.querySelector("canvas");
      const figure = document.createElement("figure");
      const caption = document.createElement("figcaption");
      caption.textContent = `${gate.name} — parent: ${names.get(gate.parentId)}`;
      const image = new Image();
      image.alt = `Gate plotted over ${names.get(gate.parentId)}`;
      image.src = canvas.toDataURL();
      figure.append(caption, image);
      report.appendChild(figure);
    } finally {
      card.destroy();
      card.el.remove();
    }
  }
}
