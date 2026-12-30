export type {
  RoomEnclosureMode,
  RoomEnclosureApplication,
  RoomEnclosureStyle,
  RoomEnclosureFinish,
  RoomEnclosureDoorPlacement,
  RoomEnclosureExistingCondition,
  RoomEnclosurePlacementPoint,
  RoomEnclosurePlacementPath,
  RoomEnclosurePlacementMode,
  RoomEnclosurePlacement,
  RoomEnclosureForm,
  RoomEnclosurePayload,
  RoomEnclosurePromptSelection,
  RoomEnclosurePromptInput,
  RoomEnclosureHistoryItem,
} from './types';

export {
  ROOM_ENCLOSURE_CATALOG,
  ROOM_ENCLOSURE_CATALOG_VERSION,
  ROOM_ENCLOSURE_APPLICATION_ORDER,
  ROOM_ENCLOSURE_STYLE_ORDER,
  ROOM_ENCLOSURE_FINISH_ORDER,
  ROOM_ENCLOSURE_DOOR_PLACEMENT_ORDER,
  roomEnclosureApplications,
  roomEnclosureStyles,
  roomEnclosureFinishes,
  roomEnclosureDoorPlacements,
  roomEnclosureFinishSwatches,
  formatRoomEnclosureSummary,
  type RoomEnclosureCatalogEntry,
} from './catalog';

export { ROOM_ENCLOSURE_STYLE_OPTION_ICONS } from './optionIcons';

export {
  isRoomEnclosurePlacementReady,
  isRoomEnclosureFormComplete,
  hasIncompletePlacementDrawing,
  getCompletedPlacementPaths,
  isPlacementDrawn,
  buildRoomEnclosurePayload,
  buildRoomEnclosurePromptInput,
} from './promptInput';

export {
  renderPlacementReferenceImage,
  drawPlacementPath,
  isPlacementPathComplete,
  isOpeningSpanComplete,
  drawPlacementPaths,
  placementWallCount,
  MAX_PLACEMENT_OPENINGS,
  pointDistance,
  clampUnit,
  MIN_SEGMENT_LENGTH,
  PLACEMENT_LINE_COLOR,
  PLACEMENT_LINE_OUTLINE,
} from './placementImage';

export {
  buildRoomEnclosurePrompt,
  buildRoomEnclosureSystemPrompt,
  getRoomEnclosureValidationPrompt,
  roomEnclosurePromptVariables,
  ROOM_ENCLOSURE_EDIT_PREAMBLE,
} from './promptBuilder';

export {
  APPROVED_ROOM_ENCLOSURE_STYLES,
  APPROVED_ROOM_ENCLOSURE_APPLICATIONS,
  APPROVED_ROOM_ENCLOSURE_FINISHES,
  UNSUPPORTED_ENCLOSURE_TYPES,
  PLACEMENT_PATH_RULES,
  PLACEMENT_OPENING_SPAN_RULES,
  PLACEMENT_ROOM_FOOTPRINT_RULES,
  PLACEMENT_REFERENCE_DESCRIPTION,
  GLASS_ONLY_ARCHITECTURE_RULES,
  SCENE_FIDELITY_RULES,
  DOOR_PLACEMENT_RULES,
  DOOR_PLACEMENT_LOCK_RULES,
  APPROVED_ROOM_ENCLOSURE_DOOR_PLACEMENTS,
  describePlacementCorners,
  requiresPlacementPath,
  validateRoomEnclosureSelections,
  assertRoomEnclosureSelectionsRenderable,
  RoomEnclosureRuleViolationError,
  type RoomEnclosureRuleIssue,
  type UnsupportedEnclosureType,
} from './rules';
