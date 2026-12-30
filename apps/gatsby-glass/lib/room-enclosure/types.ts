/**
 * Gatsby Glass Room Enclosure Module types
 *
 * Consumer-facing selections for the glass room enclosure visualizer (wine
 * rooms, under-stair wine displays, home offices, cigar lounges and other
 * interior glass rooms). The wizard collects a design mode, the room type
 * (auto-detected from the photo and correctable), the enclosure style
 * (framed, frameless or grid), hardware finish, and door placement along
 * the glass run. Other installation details belong to hidden backend prompt logic.
 */

import type { MetalFinish } from '../metal-finishes';

/** Which design path the consumer chose (mirrors the shower and railing flows). */
export type RoomEnclosureMode = 'configure' | 'inspiration';

/**
 * What the enclosed space is used for. Detected from the photo during
 * validation; drives the placement wording and what must be preserved
 * behind the glass (racks, shelving, a desk, ...).
 */
export type RoomEnclosureApplication =
  | 'wine_room'
  | 'under_stair'
  | 'home_office'
  | 'dining_room'
  | 'other_room';

/**
 * The three enclosure families Gatsby Glass offers: a classic framed system,
 * a frameless glass wall and door, or a grid (divided-lite, steel-window
 * look) framed system.
 */
export type RoomEnclosureStyle = 'framed' | 'frameless' | 'grid';

/**
 * Metal finish for the frame (framed), the frame and grid bars (grid) or the
 * clamps and hinges (frameless), plus the door handle. Shared with the Glass Railing module
 * (see `lib/metal-finishes.ts`).
 */
export type RoomEnclosureFinish = MetalFinish;

/** Position of the single door along the primary glass wall (consumer choice). */
export type RoomEnclosureDoorPlacement = 'left' | 'center' | 'right';

/**
 * What the uploaded photo already shows at the enclosure location. Detected
 * automatically during image validation and never shown to the consumer.
 * Drives the backend placement rules.
 */
export type RoomEnclosureExistingCondition =
  | 'open_opening'
  | 'existing_partition'
  | 'existing_glass'
  | 'open_floor'
  | 'none';

/** A point on the uploaded photo, normalized to 0..1 of its width / height. */
export interface RoomEnclosurePlacementPoint {
  x: number;
  y: number;
}

/**
 * A straight segment on the photo: two points = one opening span or one wall.
 * In room-footprint mode, multiple points chain an L/U perimeter.
 */
export interface RoomEnclosurePlacementPath {
  points: RoomEnclosurePlacementPoint[];
}

/**
 * Opening-span mode (default): up to two independent two-point spans.
 * Room-footprint mode: one connected path (L/U) on open floor.
 */
export type RoomEnclosurePlacementMode = 'opening_span' | 'room_footprint';

/** How the enclosure location reaches the model. */
export type RoomEnclosurePlacement = 'drawn' | 'inferred';

/** In-progress wizard form. Every selection starts null until the user picks it. */
export interface RoomEnclosureForm {
  mode: RoomEnclosureMode;
  application: RoomEnclosureApplication | null;
  /** Required in configure mode; optional override in inspiration mode. */
  style: RoomEnclosureStyle | null;
  /** Required in configure mode; optional override in inspiration mode. */
  finish: RoomEnclosureFinish | null;
  /** Required in configure mode. Inspiration may omit (model infers from photo). */
  door_placement: RoomEnclosureDoorPlacement | null;
  /** From image validation. Hidden from the consumer. */
  existing_condition: RoomEnclosureExistingCondition | null;
  /** True when the validator identified the room type (vs. the generic fallback). */
  application_detected: boolean;
  /**
   * Up to two independent opening spans (two taps each). Used when
   * `placement_mode` is `opening_span`.
   */
  placement_openings: RoomEnclosurePlacementPath[];
  /**
   * Connected floor path for L/U room outline. Used when `placement_mode` is
   * `room_footprint` (typically under-stair / open floor).
   */
  placement_path: RoomEnclosurePlacementPath | null;
  /** First corner of an opening span still waiting for its second tap. */
  placement_draft_point: RoomEnclosurePlacementPoint | null;
  placement_mode: RoomEnclosurePlacementMode;
  /**
   * When true, skip tap placement and use inferred opening (`placement:
   * 'inferred'`). Clears any in-progress paths.
   */
  placement_skip_tap: boolean;
}

/** A fully completed set of consumer selections. */
export interface RoomEnclosurePayload {
  product: 'room_enclosure';
  mode: RoomEnclosureMode;
  application: RoomEnclosureApplication;
  /** null only in inspiration mode when the consumer did not override it. */
  style: RoomEnclosureStyle | null;
  finish: RoomEnclosureFinish | null;
  door_placement: RoomEnclosureDoorPlacement | null;
  existing_condition: RoomEnclosureExistingCondition;
  placement: RoomEnclosurePlacement;
  placement_mode: RoomEnclosurePlacementMode;
  /** 1 or 2 when placement is drawn in opening-span mode; otherwise omitted from prompts. */
  placement_opening_count?: 1 | 2;
  session_id: string;
  catalog_version: string;
}

/** A single resolved selection handed to backend prompt assembly. */
export interface RoomEnclosurePromptSelection<T extends string> {
  id: T;
  name: string;
  /** Backend-facing descriptor. Never rendered to the consumer. */
  prompt_descriptor: string;
}

/**
 * Structured input for backend prompt assembly. The UI resolves ids to
 * catalog entries so the backend never has to know about UI copy.
 */
export interface RoomEnclosurePromptInput {
  product: 'room_enclosure';
  catalog_version: string;
  session_id: string;
  mode: RoomEnclosureMode;
  existing_condition: RoomEnclosureExistingCondition;
  placement: RoomEnclosurePlacement;
  placement_mode: RoomEnclosurePlacementMode;
  placement_opening_count?: 1 | 2;
  door_placement?: RoomEnclosureDoorPlacement;
  door_placement_name?: string;
  /**
   * The drawn corners in words (see `describePlacementCorners`). Set only
   * when `placement` is 'drawn'; the reference image carries the same paths.
   */
  placement_corners?: string;
  application: RoomEnclosurePromptSelection<RoomEnclosureApplication>;
  style: RoomEnclosurePromptSelection<RoomEnclosureStyle> | null;
  finish: RoomEnclosurePromptSelection<RoomEnclosureFinish> | null;
}

/** History entry for the room enclosure result gallery. */
export interface RoomEnclosureHistoryItem {
  id: string;
  timestamp: number;
  /** Data URL shown on screen. */
  imageUrl: string;
  /** Public (watermarked) Supabase Storage URL for the same image, when the
   *  upload succeeded. Posted with leads so the server can match the hero
   *  against the stored visualization history. */
  storageUrl?: string | null;
  label: string;
  payload: RoomEnclosurePayload;
}