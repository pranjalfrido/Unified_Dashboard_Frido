// Inventory → Inward (new desktop layout): every threshold and sentence of the "What stands out" block lives here. Nothing is hand-written
// elsewhere. A rule's text is a template filled from the loaded response; a rule hides when its data is missing or its base is too small.
// `**bold**` marks the numbers that are bolded in the card. The block always shows an even number of points (weakest dropped if odd).

export const INWARD_INSIGHT_RULES = {
  maxLines: 4,
  minUnits: 100,           // no % insight on a base under this many units
  change: {
    watchPct: 20,          // |inward change| at or above this is a "watch" line, below it is calm
    maxQuotePct: 300,      // never quote a % change above this: say the two figures instead
  },
  ratio: {
    buildingAbove: 1.1,    // inward ÷ sales above this = stock is building
    drawingBelow: 0.9,     // below this = stock is being drawn down; in between = holding
  },
  vendors: {
    top: 3,                // top vendors named
    minVendors: 5,         // fewer vendors than this: concentration is not a finding
    watchSharePct: 40,     // top-N share at or above this is a "watch" line
  },
  unmapped: {
    minUnits: 100,         // unmapped-source units needed to raise a line
    minSharePct: 1,        // and at least this share of inward
  },
  rejection: {
    minBase: 100,          // received + rejected units needed
    goodBelowPct: 1,
    badFromPct: 3,
  },
  weights: { change: 4, vendors: 3, unmapped: 5, rejection: 2 }, // weakest is dropped first when the count would be odd
}

export const INWARD_INSIGHT_TEXT = {
  changeUp: 'Inward rose **{pct}%** to **{units}** units and is {ratio}.',
  changeDown: 'Inward fell **{pct}%** to **{units}** units and is {ratio}.',
  changeFlat: 'Inward is **{units}** units, in line with the previous period, and is {ratio}.',
  changeNoPct: 'Inward is **{units}** units against **{prev}** in the previous period, and is {ratio}.',
  changeBase: 'Inward is **{units}** units and is {ratio}.',
  ratioBuilding: 'ahead of sales (**{r}**): stock is building',
  ratioDrawing: 'below sales (**{r}**): stock is being drawn down',
  ratioHolding: 'matching sales (**{r}**): stock is holding, not building',
  vendors: '{word} vendors bring **{share}%** of units: {names}.',
  unmapped: '**{units} units ({share}%)** from **{grns} GRNs** have no source type: the vendor mapping needs {vendors}.',
  unmappedVendors: { one: 'that vendor', many: 'those vendors' },
  rejectionGood: 'Rejection is **{pct}%** ({units} units).',
  rejectionWatch: 'Rejection is **{pct}%** ({units} units rejected).',
  rejectionBad: 'Rejection is **{pct}%** ({units} units rejected): check the rejecting vendors.',
}

export const NUMBER_WORDS = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five' }
