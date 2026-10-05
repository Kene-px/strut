export type CategoryKey =
  | "tee"
  | "long"
  | "hoodie"
  | "jacket"
  | "coat"
  | "pants"
  | "shorts"
  | "skirt"
  | "dress"
  | "sneaker"
  | "boot";

export type Slot = "top" | "outer" | "bottom" | "full" | "shoes";
export type Pattern = "solid" | "print" | "stripes" | "check" | "denim" | "rib" | "wax";
export type CategoryGroup = "Tops" | "Outerwear" | "Bottoms" | "Dresses" | "Shoes";

export interface Item {
  id: string;
  name: string;
  cat: CategoryKey;
  color: string;
  color2?: string;
  color3?: string;
  pattern: Pattern;
  sheen?: boolean;
  /** Store name or hostname shown on the card */
  source: string;
  link?: string | null;
  /** Data URL of the product photo (downscaled) */
  photo?: string | null;
  price?: string | null;
  custom?: boolean;
}

export type Outfit = Record<Slot, string | null>;
export type HairStyle = "short" | "afro" | "braids" | "long" | "bun" | "none";

export interface Body {
  height: number; // cm
  shoulders: number;
  chest: number;
  waist: number;
  hips: number;
  leg: number; // hip-joint height as a fraction of height
  arms: number;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  scanned: boolean;
}

export type PoseName = "relaxed" | "contrapposto" | "handhip" | "power" | "over" | "wave" | "spin";
/** A built-in pose, or a motion-capture clip as `mocap:<clip id>` */
export type PoseId = PoseName | `mocap:${string}`;
export type ViewName = "front" | "three" | "side" | "back" | "low";
export type StageName = "runway" | "studio" | "golden";
export type Mode = "pose" | "strut";

export type ScanKey = "head" | "shA" | "shB" | "hipA" | "hipB" | "feet";
/** Normalised [x, y] image coordinates, 0..1 */
export type ScanPoints = Record<ScanKey, [number, number]>;
