// display settings for each predicted property
export const PROPS = {
  esol: {
    label: "Розчинність (ESOL)",
    dataset: "ESOL",
    title: "Розчинність у воді",
    symbol: "log S",
    unit: "моль/л",
    min: -8,
    max: 2,
    zones: [
      { to: -5, short: "нерозчинна", badge: "практично нерозчинна" },
      { to: -3, short: "слабко", badge: "слабко розчинна" },
      { to: -1, short: "розчинна", badge: "розчинна" },
      { to: 2, short: "дуже добре", badge: "дуже добре розчинна" },
    ],
  },
  lipo: {
    label: "Ліпофільність",
    dataset: "Lipophilicity",
    title: "Ліпофільність",
    symbol: "log D",
    unit: "pH 7.4",
    min: -2,
    max: 5,
    zones: [
      { to: 0, short: "гідрофільна", badge: "гідрофільна" },
      { to: 3, short: "оптимальна", badge: "оптимальна для ліків" },
      { to: 5, short: "ліпофільна", badge: "ліпофільна" },
    ],
  },
};

export const zoneOf = (cfg, v) => cfg.zones.find((z) => v <= z.to) || cfg.zones[cfg.zones.length - 1];