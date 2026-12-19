// Deterministic agenda colour per professional (by list order). Pairs are AA-safe (ink on tint). Shared with the calendar.
const PALETTE = [
  { tint: "#CCFBF1", ink: "#134E4A", dot: "#0F766E" }, // teal
  { tint: "#DBEAFE", ink: "#1E3A8A", dot: "#2563EB" }, // blue
  { tint: "#FFEDD5", ink: "#7C2D12", dot: "#C2410C" }, // orange
  { tint: "#EDE9FE", ink: "#4C1D95", dot: "#7C3AED" }, // violet
  { tint: "#FFE4E6", ink: "#881337", dot: "#E11D48" }, // rose
  { tint: "#FEF3C7", ink: "#78350F", dot: "#B45309" }, // amber
] as const;

export const colorFor = (index: number) => PALETTE[((index % PALETTE.length) + PALETTE.length) % PALETTE.length];
