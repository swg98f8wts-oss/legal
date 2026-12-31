/** Real app screenshots (1600×1000) and the regions we zoom into, in source pixels. */
export type ShotName = "assistant" | "table-review" | "editor";

export type Rect = { x: number; y: number; w: number; h: number };

export type Crop = Rect & { shot: ShotName };

export const SHOT_W = 1600;
export const SHOT_H = 1000;

export const FULL: Rect = { x: 0, y: 0, w: SHOT_W, h: SHOT_H };

export const CROPS = {
  /** Summary paragraph with two citation pills. */
  citations: { shot: "assistant", x: 552, y: 238, w: 736, h: 142 },
  /** "Points to check" bullet list with sources. */
  checklist: { shot: "assistant", x: 552, y: 394, w: 736, h: 250 },
  /** Chat composer with sources and deep research. */
  composer: { shot: "assistant", x: 528, y: 846, w: 784, h: 146 },
  /** Conversation column for the agent tab. */
  agent: { shot: "assistant", x: 540, y: 92, w: 760, h: 590 },
  /** Termination and liability columns, two rows. */
  cells: { shot: "table-review", x: 928, y: 166, w: 418, h: 212 },
  /** Whole review grid with toolbar. */
  table: { shot: "table-review", x: 88, y: 58, w: 1482, h: 672 },
  /** Liability cap and risks columns. */
  flags: { shot: "table-review", x: 1144, y: 166, w: 425, h: 472 },
  /** A4 page with toolbar and agent panel. */
  editor: { shot: "editor", x: 240, y: 88, w: 1360, h: 872 },
  /** Agent panel inside the editor. */
  editAgent: { shot: "editor", x: 1231, y: 170, w: 369, h: 540 },
} satisfies Record<string, Crop>;

export type CropKey = keyof typeof CROPS;
