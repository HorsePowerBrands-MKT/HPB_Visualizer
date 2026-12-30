/**
 * Resolves completed room enclosure selections into the structured input the
 * backend prompt layer consumes. Pure functions, no React.
 */

import type {
  RoomEnclosureForm,
  RoomEnclosurePayload,
  RoomEnclosurePromptInput,
  RoomEnclosurePromptSelection,
  RoomEnclosurePlacementPath,
  RoomEnclosurePlacementMode,
} from './types';
import {
  roomEnclosureApplications,
  roomEnclosureStyles,
  roomEnclosureFinishes,
  roomEnclosureDoorPlacements,
  ROOM_ENCLOSURE_CATALOG_VERSION,
} from './catalog';
import {
  assertRoomEnclosureSelectionsRenderable,
  requiresPlacementPath,
  describePlacementCorners,
} from './rules';
import {
  isPlacementPathComplete,
  isOpeningSpanComplete,
} from './placementImage';

/** Paths currently being edited (incomplete). */
export const hasIncompletePlacementDrawing = (form: RoomEnclosureForm): boolean => {
  if (form.placement_mode === 'room_footprint') {
    const path = form.placement_path;
    if (!path) return false;
    return path.points.length > 0 && !isPlacementPathComplete(path);
  }
  if (form.placement_draft_point) return true;
  for (const opening of form.placement_openings) {
    if (opening.points.length > 0 && !isOpeningSpanComplete(opening)) return true;
  }
  return false;
};

/** Completed drawn placement for generate (respects skip-tap and mode). */
export const getCompletedPlacementPaths = (
  form: RoomEnclosureForm
): RoomEnclosurePlacementPath[] => {
  if (form.placement_skip_tap) return [];
  if (form.placement_mode === 'room_footprint') {
    return form.placement_path && isPlacementPathComplete(form.placement_path)
      ? [form.placement_path]
      : [];
  }
  return form.placement_openings.filter((o) => isOpeningSpanComplete(o));
};

export const isPlacementDrawn = (form: RoomEnclosureForm): boolean =>
  getCompletedPlacementPaths(form).length > 0;

/**
 * True once the photo side of the form is settled: the room type is known
 * and placement requirements are met. A half-drawn path never counts.
 */
export const isRoomEnclosurePlacementReady = (form: RoomEnclosureForm): boolean => {
  if (form.application === null) return false;
  if (hasIncompletePlacementDrawing(form)) return false;
  if (requiresPlacementPath(form.existing_condition, form.placement_skip_tap)) {
    return isPlacementDrawn(form);
  }
  return true;
};

/**
 * True once every consumer selection the current mode needs has been made.
 */
export const isRoomEnclosureFormComplete = (form: RoomEnclosureForm): boolean => {
  if (!isRoomEnclosurePlacementReady(form)) return false;
  if (form.mode === 'inspiration') return true;
  return form.style !== null && form.finish !== null && form.door_placement !== null;
};

/** Builds the payload from a completed form. Returns null if anything is missing. */
export const buildRoomEnclosurePayload = (
  form: RoomEnclosureForm,
  sessionId: string
): RoomEnclosurePayload | null => {
  if (!isRoomEnclosureFormComplete(form) || form.application === null) return null;
  const drawn = isPlacementDrawn(form);
  const completedOpenings = getCompletedPlacementPaths(form);
  const openingCount =
    drawn && form.placement_mode === 'opening_span'
      ? (completedOpenings.length === 2 ? 2 : 1)
      : undefined;
  return {
    product: 'room_enclosure',
    mode: form.mode,
    application: form.application,
    style: form.style,
    finish: form.finish,
    door_placement: form.door_placement,
    existing_condition: form.existing_condition ?? 'none',
    placement: drawn ? 'drawn' : 'inferred',
    placement_mode: form.placement_mode,
    ...(openingCount ? { placement_opening_count: openingCount } : {}),
    session_id: sessionId,
    catalog_version: ROOM_ENCLOSURE_CATALOG_VERSION,
  };
};

const select = <T extends string>(
  id: T | null,
  catalog: Record<T, { name: string; promptDescriptor: string }>
): RoomEnclosurePromptSelection<T> | null =>
  id === null
    ? null
    : { id, name: catalog[id].name, prompt_descriptor: catalog[id].promptDescriptor };

/**
 * Resolves catalog ids to the backend-facing descriptors the prompt layer
 * needs. Throws `RoomEnclosureRuleViolationError` for any selection outside
 * the approved families (see ./rules.ts), so unsupported enclosure types are
 * blocked before prompt assembly.
 */
export const buildRoomEnclosurePromptInput = (
  payload: RoomEnclosurePayload,
  placementPaths: RoomEnclosurePlacementPath[] = []
): RoomEnclosurePromptInput => {
  assertRoomEnclosureSelectionsRenderable(payload);
  const application = roomEnclosureApplications[payload.application];
  const drawnPaths = payload.placement === 'drawn' ? placementPaths : [];
  const placementCorners =
    drawnPaths.length > 0
      ? describePlacementCorners(
          drawnPaths.length === 1 && payload.placement_mode === 'room_footprint'
            ? drawnPaths[0].points
            : drawnPaths
        )
      : '';

  const doorPlacement = payload.door_placement
    ? {
        door_placement: payload.door_placement,
        door_placement_name: roomEnclosureDoorPlacements[payload.door_placement].name,
      }
    : {};

  return {
    product: 'room_enclosure',
    catalog_version: payload.catalog_version,
    session_id: payload.session_id,
    mode: payload.mode,
    existing_condition: payload.existing_condition,
    placement: payload.placement,
    placement_mode: payload.placement_mode,
    ...(payload.placement_opening_count ? { placement_opening_count: payload.placement_opening_count } : {}),
    ...doorPlacement,
    ...(placementCorners ? { placement_corners: placementCorners } : {}),
    application: {
      id: payload.application,
      name: application.name,
      prompt_descriptor: application.promptDescriptor,
    },
    style: select(payload.style, roomEnclosureStyles),
    finish: select(payload.finish, roomEnclosureFinishes),
  };
};