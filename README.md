# FCM-app User Guide

A lightweight, browser-based Flow Cytometry analysis tool focused on **manual compensation**, **multiple 2D plots**, and **hierarchical gating**.

👉 **Launch App:** [https://miiichiii.github.io/FCM-app/](https://miiichiii.github.io/FCM-app/)

## Local Launch (Important)

Do **not** open `index.html` directly with `file://`.

From the repository directory, run:

```bash
npm install
npm run dev
```

Then open:

`http://127.0.0.1:5173`

## Quick analysis with a saved template

1. Open **Analysis → Open FCS** and select your sample.
2. Click **Choose template** and select the saved gate-template JSON. The app uses the sample’s current compensation, and calculates percentages from every event.
3. Select a gate to inspect its plot. **%Parent** uses the immediate parent as the denominator; **%Total** uses all sample events. Use **Export CSV** for the numbers or **Print / Save PDF** for the table and gate plots.

## Key Features

### 1. 📂 Drag & Drop Import
- Simply drop your `.fcs` file into the left **Data** panel.
- No server upload required (data stays in your browser).
- Supports standard FCS 3.0/3.1 files.

### 2. 📊 Multi-Plot Analysis
- Click **"Add plot"** to create as many 2D plots as you need.
- Customizable for each plot:
  - **X / Y Parameters**: Select any channel.
  - **Scale**: `Linear`, `Symlog (approx)`, or `Arcsinh`.
  - **Axis Range**: Auto-scales by default; enter numbers to fix min/max.
  - **Type**: Automatically switches to **Density** (heatmap) for large datasets (>500k events).

### 3. 🛡️ Hierarchical Gating
- **Create Gate**: Select a population in the **Gate Hierarchy** tree (left panel), click **"New rectangle gate"**, then drag a box on the active plot.
- **Parent/Child**: Gates are nested. A child gate only shows events that passed the parent gate.
- **Edit**: Drag the gate corners (future) or type exact values in the sidebar.
- **Reusable templates**: In **Analysis**, name your rectangle gates and click **Save template**. Open another FCS file and choose the saved template; it matches detector names and labels even when channel order changes. The template contains gates and plots, not sample data or compensation.
- **Exact Gate Stats**: Choosing a template automatically counts every event. For manually drawn gates, click **Calculate stats**. Export counts and percentages as CSV, or click **Print / Save PDF** for a report with a preview plot per gate.

### 4. 🎛️ Manual Compensation
- The sample’s embedded FCS spillover matrix takes precedence over browser-saved coefficients. If no matrix is embedded, the app uses any matching saved coefficients or starts uncompensated.
- **Sliders**: Adjust coefficients in real-time.
- **Worst Pairs**: Automatically identifies channel pairs with the highest potential overlap to help you focus.
- **Save/Load**: Export your compensation matrix as JSON to reuse later.
- **Safety Guard**: Singular compensation updates are rejected without overwriting the last valid matrix.

### 5. 💾 Reproducibility
- **Session Export/Import**: Save compensation, plots, gates, and single-stain assignments into a session JSON tied to the loaded dataset signature.

### 6. 🚀 High Performance
- **Preview Mode**: Fast interaction using a subset of data.
- **Apply-to-all**: Click to process millions of events in the background using a Web Worker.

## Known Limitations
- Gates are currently **Rectangle only**.
- The `logicle` option in code/UI is currently a symlog-style approximation, not a full Parks logicle implementation.
- For publication-sensitive gating, prefer `Arcsinh` unless you have externally validated the approximate scale against your reference workflow.
- Works best on Chrome/Edge/Firefox/Safari (desktop recommended).

---
*Built with Vanilla JS + Vite. No backend server.*
