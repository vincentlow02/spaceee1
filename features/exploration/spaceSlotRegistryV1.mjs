const DEFAULT_CONSTRAINTS = Object.freeze([
  'exact_material_space_rule_candidate_required',
  'category_match_is_not_application_permission',
  'integrated_functional_element_only_no_sample_board_or_isolated_patch',
  'preserve_architectural_shell_openings_viewpoint_and_clear_circulation',
  'unknown_material_performance_requires_review',
]);

function makeSlot(spaceType, id, furnitureOrSurface, applicationSurface, categories, zone, prominence, options = {}) {
  return Object.freeze({
    slotId: `${spaceType}.${id}`,
    spaceType,
    furnitureOrSurface,
    applicationSurface,
    allowedMaterialCategories: Object.freeze(categories),
    forbiddenConditions: Object.freeze(options.forbiddenConditions ?? []),
    approximateVisualProminence: prominence,
    spatialZone: zone,
    compatibilityConstraints: Object.freeze([...DEFAULT_CONSTRAINTS, ...(options.compatibilityConstraints ?? [])]),
    conflictKey: `${spaceType}.${options.conflictKey ?? id}`,
    parentElementId: options.parentElementId ?? null,
    coexistence: options.coexistence ?? 'exclusive_on_same_conflict_key',
  });
}

const F = ['Fabric', 'Textile', 'Natural Fiber'];
const RIGID = ['Cork', 'Stone', 'Wood', 'Tile'];
const PANEL = ['Metallic-effect sheet', 'Transparent Sheet', 'Plastic', 'Paper', 'Natural', 'Rubber'];
const SURFACE = [...new Set([...RIGID, ...PANEL, ...F])];

export const SPACE_SLOT_REGISTRY_V1_ORIGINAL = Object.freeze({
  version: 'space-slot-registry-v1',
  status: 'draft_requires_design_review',
  materialCount: 15,
  spaceCount: 6,
  rules: Object.freeze({
    categoryGate: 'Category is a candidate filter only; exact materialId + spaceType rule candidate remains mandatory.',
    approvalGate: 'Only candidate mappings with status approved may enter automatic allocation.',
    defaultReview: 'All initial slots and candidate mappings require review; no material is auto-approved.',
    fixedArchitecture: 'Keep structural shell, openings, camera viewpoint, and primary circulation fixed.',
  }),
  requiredSpaceElements: Object.freeze({
    'living-room': ['primary seating', 'conversation table', 'supporting storage'],
    bedroom: ['bed and sleep zone', 'bedside surfaces', 'clothing storage'],
    'tea-room': ['tea table', 'tea seating', 'tea storage'],
    'personal-lounge': ['lounge seating', 'side table', 'reading or listening support'],
    studio: ['workbench', 'working seat', 'tool and project storage'],
    bathroom: ['existing bath or shower', 'existing plumbing locations', 'dry-zone storage'],
  }),
  slots: Object.freeze([
    // Living Room
    makeSlot('living-room','sofa.main_upholstery','sofa','main seat upholstery',F,'conversation_center','high',{conflictKey:'sofa.main_upholstery',parentElementId:'living-room.sofa',forbiddenConditions:['unsupported abrasion or fire performance','wet-zone exposure']}),
    makeSlot('living-room','sofa.independent_cushion','sofa','complete independent cushion cover',F,'conversation_center','medium',{conflictKey:'sofa.independent_cushion',parentElementId:'living-room.sofa',coexistence:'may_coexist_with_sofa_main_upholstery'}),
    makeSlot('living-room','lounge_chair.upholstery','lounge chair','seat and back upholstery',F,'conversation_center','medium',{forbiddenConditions:['unsupported abrasion or fire performance','wet-zone exposure']}),
    makeSlot('living-room','coffee_table.top','coffee table','tabletop finish',SURFACE,'conversation_center','medium',{compatibilityConstraints:['tabletop use needs rule support for contact, wear, and any heat or liquid exposure','no unsupported load, heat, or water claims']}),
    makeSlot('living-room','sideboard.front','sideboard or storage cabinet','visible cabinet fascia or door front',SURFACE,'perimeter_storage','high'),
    makeSlot('living-room','wall.dry_integrated_finish','wall','integrated dry-zone wall finish',SURFACE,'perimeter','high',{forbiddenConditions:['structural wall replacement','unverified fire, fixing, moisture, or impact performance']}),
    makeSlot('living-room','floor.rug_or_finish','floor','integrated rug or non-structural floor finish',SURFACE,'open_floor','medium',{forbiddenConditions:['structural floor replacement','unverified slip, wear, moisture, or fire performance']}),
    makeSlot('living-room','screen.infill','non-structural screen or divider','backed screen infill',SURFACE,'perimeter_transition','medium',{forbiddenConditions:['blocking doors, windows, or circulation','unsupported structural stability']}),
    makeSlot('living-room','ceiling.nonstructural_inset','non-structural ceiling element','limited ceiling inset finish',SURFACE,'overhead','low',{forbiddenConditions:['structural ceiling replacement','unverified overhead fixing, weight, or fire performance'],compatibilityConstraints:['manual approval required for every use']}),
    makeSlot('living-room','cabinet.functional_tray','cabinet or console','functional integrated storage tray surface',SURFACE,'table_or_storage_zone','low',{forbiddenConditions:['loose sample block','unsupported heat, liquid, or food-contact performance']}),

    // Bedroom
    makeSlot('bedroom','bed.headboard_upholstery','bed','headboard upholstery facing',F,'sleep_zone','high',{forbiddenConditions:['unsupported abrasion, fire, or cleaning performance']}),
    makeSlot('bedroom','bed.base_fascia','bed','visible non-structural bed-base fascia',SURFACE,'sleep_zone','medium',{forbiddenConditions:['load-bearing or structural bed components','unsupported impact or cleaning performance']}),
    makeSlot('bedroom','bed.independent_cushion','bed','complete independent pillow or cushion cover',F,'sleep_zone','medium',{conflictKey:'bed.independent_cushion',parentElementId:'bedroom.bed'}),
    makeSlot('bedroom','nightstand.front','nightstand','cabinet door or drawer front',SURFACE,'bedside_zone','medium'),
    makeSlot('bedroom','wardrobe.front','wardrobe','visible wardrobe door front',SURFACE,'perimeter_storage','high'),
    makeSlot('bedroom','reading_chair.upholstery','reading chair','seat and back upholstery',F,'reading_zone','medium',{forbiddenConditions:['unsupported abrasion or fire performance']}),
    makeSlot('bedroom','window.drapery','window treatment','complete curtain or drapery panel',F,'window_edge','medium',{forbiddenConditions:['covering or altering window opening','unsupported fire or light-control performance']}),
    makeSlot('bedroom','wall.dry_integrated_finish','wall','integrated dry-zone wall finish',SURFACE,'perimeter','medium',{forbiddenConditions:['structural wall replacement','unverified fixing, moisture, or fire performance']}),
    makeSlot('bedroom','floor.rug_or_finish','floor','integrated rug or non-structural floor finish',SURFACE,'sleep_zone_perimeter','medium',{forbiddenConditions:['structural floor replacement','unverified slip, wear, or fire performance']}),
    makeSlot('bedroom','ceiling.nonstructural_inset','non-structural ceiling element','limited ceiling inset finish',SURFACE,'overhead','low',{forbiddenConditions:['structural ceiling replacement','unverified overhead fixing, weight, or fire performance'],compatibilityConstraints:['manual approval required for every use']}),

    // Tea Room
    makeSlot('tea-room','low_table.top','low tea table','tabletop finish',SURFACE,'tea_center','high',{compatibilityConstraints:['tabletop use needs rule support for contact, wear, and any heat or liquid exposure','no unsupported heat, water, or food-contact claims']}),
    makeSlot('tea-room','seating.main_surface','tea seating or floor bench','complete seat surface',SURFACE,'tea_center','high',{forbiddenConditions:['unsupported structural or load-bearing use']}),
    makeSlot('tea-room','seating.independent_cushion','tea seating','complete independent cushion cover',F,'tea_center','medium',{parentElementId:'tea-room.seating'}),
    makeSlot('tea-room','cabinet.front','tea storage cabinet','visible cabinet fascia or door front',SURFACE,'perimeter_storage','medium'),
    makeSlot('tea-room','screen.infill','shoji or non-structural screen','framed screen infill',SURFACE,'perimeter_transition','high',{forbiddenConditions:['blocking openings or circulation','unsupported frame stability']}),
    makeSlot('tea-room','wall.dry_integrated_finish','wall or alcove','integrated dry-zone wall finish',SURFACE,'alcove_or_perimeter','medium',{forbiddenConditions:['structural wall replacement','unverified fixing, fire, or moisture performance']}),
    makeSlot('tea-room','floor.removable_mat_or_finish','floor','complete removable floor mat or non-structural finish',SURFACE,'tea_center','medium',{forbiddenConditions:['structural floor replacement','unverified slip, wear, or moisture performance']}),
    makeSlot('tea-room','alcove.back_surface','alcove','integrated alcove back surface',SURFACE,'tokonoma_or_display_niche','low',{forbiddenConditions:['isolated sample board or display swatch']}),
    makeSlot('tea-room','window.panel_or_drapery','window treatment','complete framed infill or drapery',SURFACE,'window_edge','medium',{forbiddenConditions:['covering or altering window opening','unsupported fire or light-control performance']}),
    makeSlot('tea-room','ceiling.nonstructural_inset','non-structural ceiling element','limited ceiling inset finish',SURFACE,'overhead','low',{forbiddenConditions:['structural ceiling replacement','unverified overhead fixing, weight, or fire performance'],compatibilityConstraints:['manual approval required for every use']}),

    // Personal Lounge
    makeSlot('personal-lounge','lounge_chair.upholstery','lounge chair','main seat and back upholstery',F,'lounge_center','high',{forbiddenConditions:['unsupported abrasion or fire performance']}),
    makeSlot('personal-lounge','chaise.main_upholstery','chaise or compact personal sofa','main upholstery surface',F,'lounge_center','high',{forbiddenConditions:['unsupported abrasion or fire performance']}),
    makeSlot('personal-lounge','seating.independent_cushion','lounge seating','complete independent cushion cover',F,'lounge_center','medium'),
    makeSlot('personal-lounge','side_table.top','side table','tabletop finish',SURFACE,'lounge_center','medium',{compatibilityConstraints:['tabletop use needs rule support for wear and any heat or liquid exposure']}),
    makeSlot('personal-lounge','bookcase.front','bookcase','visible cabinet fascia or door front',SURFACE,'reading_zone_perimeter','medium'),
    makeSlot('personal-lounge','audio_cabinet.front','audio storage cabinet','visible cabinet fascia or door front',SURFACE,'listening_zone_perimeter','medium',{forbiddenConditions:['unsupported heat or acoustic performance']}),
    makeSlot('personal-lounge','wall.reading_zone_finish','wall','integrated dry reading-zone wall finish',SURFACE,'reading_zone_perimeter','medium',{forbiddenConditions:['structural wall replacement','unverified fixing or fire performance']}),
    makeSlot('personal-lounge','floor.rug_or_finish','floor','integrated rug or non-structural floor finish',SURFACE,'lounge_center_perimeter','medium',{forbiddenConditions:['structural floor replacement','unverified slip, wear, or fire performance']}),
    makeSlot('personal-lounge','screen.infill','non-structural screen or divider','backed screen infill',SURFACE,'perimeter_transition','low',{forbiddenConditions:['blocking openings or circulation','unsupported stability']}),
    makeSlot('personal-lounge','window.drapery','window treatment','complete curtain or drapery panel',F,'window_edge','medium',{forbiddenConditions:['covering or altering window opening','unsupported fire performance']}),

    // Studio
    makeSlot('studio','workbench.top','workbench','main working surface finish',SURFACE,'work_center','high',{forbiddenConditions:['unsupported load, abrasion, chemical, heat, or cleaning performance'],compatibilityConstraints:['manual review required unless exact rule and use conditions cover workbench contact']}),
    makeSlot('studio','workbench.apron_front','workbench','non-structural apron or front fascia',SURFACE,'work_center','medium',{forbiddenConditions:['structural or load-bearing components']}),
    makeSlot('studio','stool.seat','working stool','complete seat surface or upholstery',SURFACE,'work_zone','medium',{forbiddenConditions:['unsupported load, abrasion, or fire performance']}),
    makeSlot('studio','storage.cabinet_front','tool or project cabinet','visible cabinet fascia or door front',SURFACE,'perimeter_storage','medium'),
    makeSlot('studio','shelf.front','storage shelving','visible shelf fascia or supported panel',SURFACE,'perimeter_storage','medium',{forbiddenConditions:['unsupported load-bearing shelf structure']}),
    makeSlot('studio','organizer.functional_panel','functional wall organizer','integrated backed organizer surface',SURFACE,'work_zone_perimeter','medium',{forbiddenConditions:['isolated material samples','blocking windows or circulation']}),
    makeSlot('studio','wall.dry_integrated_finish','wall','integrated dry-zone wall finish',SURFACE,'perimeter','low',{forbiddenConditions:['structural wall replacement','unverified fixing, fire, or chemical performance']}),
    makeSlot('studio','floor.rug_or_finish','floor','integrated floor finish or mat',SURFACE,'work_zone','medium',{forbiddenConditions:['structural floor replacement','unverified slip, wear, chemical, or fire performance']}),
    makeSlot('studio','partition.infill','non-structural partition','backed partition infill',SURFACE,'perimeter_transition','low',{forbiddenConditions:['blocking openings or circulation','unsupported stability']}),
    makeSlot('studio','ceiling.nonstructural_inset','non-structural ceiling element','limited ceiling inset finish',SURFACE,'overhead','low',{forbiddenConditions:['structural ceiling replacement','unverified overhead fixing, weight, or fire performance'],compatibilityConstraints:['manual approval required for every use']}),

    // Bathroom: all slots are dry-zone by default, except deliberately blocked wet/exposed slots.
    makeSlot('bathroom','dry_storage.cabinet_front','dry-zone storage cabinet','visible cabinet fascia or door front',SURFACE,'dry_zone','high',{forbiddenConditions:['continuous water exposure','unverified moisture, fixing, or fire performance']}),
    makeSlot('bathroom','vanity.front','dry-side vanity','non-wet cabinet fascia or door front',SURFACE,'dry_zone','high',{forbiddenConditions:['direct shower spray or continuous water exposure','unverified moisture performance']}),
    makeSlot('bathroom','mirror.frame','mirror surround','non-structural frame finish',SURFACE,'dry_zone','medium',{forbiddenConditions:['direct wet-zone exposure','unverified moisture or fixing performance']}),
    makeSlot('bathroom','dry_shelf.surface','protected dry-side shelf','integrated shelf facing',SURFACE,'dry_zone','medium',{forbiddenConditions:['direct water contact','unsupported load-bearing or moisture performance']}),
    makeSlot('bathroom','wall.dry_integrated_finish','dry-side wall','integrated dry-zone finish outside splash area',SURFACE,'dry_zone','medium',{forbiddenConditions:['wet or splash zone','structural wall replacement','unverified moisture or fire performance']}),
    makeSlot('bathroom','tub_apron.outer_facing','bathtub outer apron','non-structural outer facing outside splash zone',SURFACE,'wet_dry_boundary','medium',{forbiddenConditions:['wet or splash exposure without verified performance','bathtub structural or water-containing surface'],compatibilityConstraints:['manual review required for every use']}),
    makeSlot('bathroom','stool.seat','removable bathroom stool','complete seat surface',SURFACE,'dry_zone','low',{forbiddenConditions:['wet-zone storage or continuous water exposure','unsupported load or moisture performance']}),
    makeSlot('bathroom','partition.dry_infill','dry-side non-structural partition','backed partition infill',SURFACE,'dry_zone','low',{forbiddenConditions:['wet-zone exposure','blocking openings or circulation','unsupported stability']}),
    makeSlot('bathroom','floor.finish','bathroom floor','non-structural floor finish',SURFACE,'wet_zone','medium',{forbiddenConditions:['use without verified water, slip, wear, and cleaning suitability'],compatibilityConstraints:['blocked unless exact rule and physical evidence support bathroom floor use']}),
    makeSlot('bathroom','ceiling.nonstructural_finish','bathroom ceiling','non-structural ceiling finish',SURFACE,'overhead_humid_zone','low',{forbiddenConditions:['structural ceiling replacement','use without verified humidity, fixing, weight, and fire suitability'],compatibilityConstraints:['blocked unless exact rule and physical evidence support ceiling use']}),
  ]),
});

const retired = {
  'living-room.ceiling.nonstructural_inset': null, 'living-room.cabinet.functional_tray': null,
  'bedroom.reading_chair.upholstery': null, 'bedroom.window.drapery': null, 'bedroom.ceiling.nonstructural_inset': null,
  'tea-room.seating.independent_cushion': 'tea-room.seating.main_surface',
  'tea-room.wall.dry_integrated_finish': 'tea-room.alcove.back_surface',
  'tea-room.window.panel_or_drapery': null, 'tea-room.ceiling.nonstructural_inset': null,
  'personal-lounge.chaise.main_upholstery': null, 'personal-lounge.screen.infill': null, 'personal-lounge.window.drapery': null,
  'studio.shelf.front': 'studio.storage.cabinet_front', 'studio.organizer.functional_panel': null,
  'studio.partition.infill': null, 'studio.ceiling.nonstructural_inset': null,
  'bathroom.vanity.front': null, 'bathroom.mirror.frame': null, 'bathroom.dry_shelf.surface': null,
  'bathroom.stool.seat': null, 'bathroom.partition.dry_infill': null,
  'bathroom.floor.finish': null, 'bathroom.ceiling.nonstructural_finish': null,
};
const modifications = {
  'living-room.lounge_chair.upholstery':'Optional compact chair only if circulation permits.',
  'living-room.floor.rug_or_finish':'Existing floor finish only; do not add a rug by default.',
  'living-room.screen.infill':'Existing shoji infill only; do not add a divider.',
  'bedroom.bed.base_fascia':'Visible non-structural fascia only.',
  'bedroom.wardrobe.front':'Optional storage only when the composition requires it.',
  'bedroom.floor.rug_or_finish':'Existing floor finish only; do not add a rug by default.',
  'tea-room.seating.main_surface':'Complete floor cushion or low-seat upholstery; do not add a platform solely for a slot.',
  'tea-room.cabinet.front':'Optional functional tea storage only if space permits.',
  'tea-room.floor.removable_mat_or_finish':'Existing tatami surface only; do not add a mat by default.',
  'personal-lounge.floor.rug_or_finish':'Existing floor finish only; do not add a rug by default.',
  'studio.workbench.apron_front':'Non-structural face; avoid concentrating materials on one workbench.',
  'studio.stool.seat':'Working chair or stool seat.',
  'studio.storage.cabinet_front':'Existing storage face; optional shelf only when independently present.',
  'studio.floor.rug_or_finish':'Existing floor finish only; no loose work-zone rug.',
  'bathroom.dry_storage.cabinet_front':'Optional functional dry storage only if layout permits; never add solely as a sample.',
};
export const SPACE_SLOT_MIGRATION_V1 = Object.freeze(Object.fromEntries(
  SPACE_SLOT_REGISTRY_V1_ORIGINAL.slots.map(slot => [slot.slotId, Object.freeze(
    Object.hasOwn(retired, slot.slotId)
      ? {action: retired[slot.slotId] ? 'merge' : 'retire', targetSlotId: retired[slot.slotId], reviewRequired: true}
      : {action: modifications[slot.slotId] ? 'modify' : 'retain', targetSlotId: slot.slotId, reviewRequired: true}
  )])
));
const architecture = {
  'living-room': ['tatami floor plane','shoji openings','timber frame','camera perspective'],
  bedroom: ['window and shoji','left opening','timber frame','floor plane','camera perspective'],
  'tea-room': ['tatami','shoji','alcove','timber frame','camera perspective'],
  'personal-lounge': ['window','door','radiators','floor plane','camera perspective'],
  studio: ['windows','existing cabinetry','structural shell','camera perspective'],
  bathroom: ['bathtub','shower','plumbing','window','wet-zone boundaries','camera perspective'],
};
const optional = {
  'living-room':['compact lounge chair'], bedroom:['wardrobe'], 'tea-room':['tea storage cabinet'],
  'personal-lounge':['independent cushion'], studio:['independent shelf'], bathroom:['dry storage cabinet'],
};
const atmosphereBySpace = {
  'living-room': ['calm neutral existing walls','retain tatami pattern and open floor','preserve timber ceiling and shoji daylight'],
  bedroom: ['quiet neutral bedroom walls','retain dark floor and bedside circulation','preserve timber ceiling and window light'],
  'tea-room': ['retain alcove and quiet wall appearance','retain tatami floor','preserve timber ceiling and shoji filtered light'],
  'personal-lounge': ['warm neutral reading-zone walls','retain parquet and circulation','retain ceiling and window light with reading task light'],
  studio: ['quiet existing walls and storage backdrop','retain work-zone floor','preserve high ceiling and daylight with neutral task lighting'],
  bathroom: ['retain existing wall finish and wet-zone boundaries','retain existing wet floor finish','preserve existing ceiling and window with neutral lighting'],
};
const atmosphere = Object.fromEntries(Object.keys(architecture).map(space => [space, Object.freeze({
  wall:atmosphereBySpace[space][0],
  floor:atmosphereBySpace[space][1],
  ceilingAndLight:atmosphereBySpace[space][2],
  ceilingConstraint:'Preserve the existing ceiling; non-structural changes require safety review.',
  furniture:'Supporting furniture colours may coordinate with verified selected material appearances.',
  lighting:'Preserve daylight openings and use neutral supporting light that does not recolour selected materials.',
  separation:'Supporting finishes are not selected material applications and never count toward the three materials.',
})]));
const activeSlots = SPACE_SLOT_REGISTRY_V1_ORIGINAL.slots.filter(slot => !Object.hasOwn(retired, slot.slotId)).map(slot => Object.freeze({
  ...slot,
  designStatus:'needs_review',
  automaticAllocationAllowed:false,
  designNote:modifications[slot.slotId] ?? 'Retained subject to material-specific rule and safety review.',
  ...(slot.slotId.endsWith('floor.rug_or_finish') ? {applicationSurface:'existing non-structural floor finish'} : {}),
  ...(slot.slotId === 'tea-room.floor.removable_mat_or_finish' ? {applicationSurface:'existing tatami surface'} : {}),
  ...(slot.slotId === 'tea-room.seating.main_surface' ? {applicationSurface:'complete floor cushion or low-seat upholstery'} : {}),
  ...(slot.slotId === 'living-room.screen.infill' ? {furnitureOrSurface:'existing shoji', applicationSurface:'existing shoji infill'} : {}),
}));
export const SPACE_SLOT_REGISTRY_V1 = Object.freeze({
  ...SPACE_SLOT_REGISTRY_V1_ORIGINAL,
  revision:'design-review-v1',
  status:'design_candidates_require_review',
  fixedArchitecture:Object.freeze(architecture),
  objectClassification:Object.freeze(Object.fromEntries(Object.keys(architecture).map(space => [space, Object.freeze({
    requiredObjects: space === 'bathroom' ? ['existing bathtub','existing shower','existing plumbing locations'] : SPACE_SLOT_REGISTRY_V1_ORIGINAL.requiredSpaceElements[space],
    optionalObjects:optional[space], existingArchitecturalSurfaces:architecture[space],
  })]))),
  supportingAtmosphere:Object.freeze(atmosphere),
  slots:Object.freeze(activeSlots),
});

export const SLOT_MAPPING_STATUSES_V1 = Object.freeze(['unmapped','needs_review','approved','rejected']);

export function getSlotsForSpace(spaceType) {
  return SPACE_SLOT_REGISTRY_V1.slots.filter(slot => slot.spaceType === spaceType);
}
