/** Defect classes in model order, with the colours the backend uses to draw their boxes. */
export const DEFECT_CLASSES = [
  { key: "open", label: "Open circuit", color: "#e63c3c" },
  { key: "short", label: "Short circuit", color: "#faaa28" },
  { key: "mousebite", label: "Mouse bite", color: "#dc50c8" },
  { key: "spur", label: "Spur", color: "#3cc83c" },
  { key: "spurious_copper", label: "Spurious copper", color: "#28a0e6" },
  { key: "pin_hole", label: "Pin hole", color: "#28c8c8" },
] as const;

const BY_KEY: Record<string, (typeof DEFECT_CLASSES)[number]> = Object.fromEntries(
  DEFECT_CLASSES.map((c) => [c.key, c])
);

export const defectColor = (cls: string) => BY_KEY[cls]?.color ?? "#9aa4b5";
export const defectLabel = (cls: string) => BY_KEY[cls]?.label ?? cls;
