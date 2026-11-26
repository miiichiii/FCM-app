// FCS lists spill rows by emitting detector and columns by receiving detector.
export function parseFcsSpill(spill, params) {
  if (!spill) return null;
  const fields = spill.split(",").map((field) => field.trim());
  const size = Number(fields[0]);
  if (!Number.isInteger(size) || size < 1 || size > params.length || fields.length !== 1 + size + size * size) {
    throw new Error("Invalid embedded FCS spillover dimensions");
  }

  const indices = fields.slice(1, size + 1).map((name) => {
    const matches = params.filter((param) => param.name.trim() === name);
    if (!name || matches.length !== 1) throw new Error(`Unknown or ambiguous spillover detector: ${name}`);
    return matches[0].index;
  });
  if (new Set(indices).size !== size) throw new Error("Duplicate embedded FCS spillover detectors");

  const coefficients = new Float32Array(params.length ** 2);
  for (let from = 0; from < size; from++) {
    for (let to = 0; to < size; to++) {
      const field = fields[1 + size + from * size + to];
      const value = Number(field);
      if (!field || !Number.isFinite(Math.fround(value)) || (from === to && value !== 1)) {
        throw new Error("Invalid embedded FCS spillover coefficient");
      }
      if (from !== to) coefficients[indices[to] * params.length + indices[from]] = value;
    }
  }
  return coefficients;
}
