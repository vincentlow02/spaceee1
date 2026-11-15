import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {SPACE_SLOT_REGISTRY_V1, getSlotsForSpace, SLOT_MAPPING_STATUSES_V1} from './spaceSlotRegistryV1.mjs';
import {MATERIALS} from '../../lib/materials/materials.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SOURCE_RULES = path.join(root, 'features/exploration/materialSpaceRulesV11.json');
const SOURCE_V1_RULES = path.join(root, 'features/exploration/materialSpaceRulesV1.json');
const OUT = path.join(root, 'features/exploration/materialCandidateSlotMapV1.json');
const LR_AUDIT_OUT = path.join(root, 'features/exploration/livingRoom15CandidateSlotAuditV1.md');

function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function stableJson(value) { return JSON.stringify(value); }

export function fingerprintCandidateSource(rule, candidate) {
  return sha256(stableJson({
    materialId: rule.material_id,
    spaceType: rule.space_type,
    ruleVersion: rule.source_rule_version ?? rule.rule_version,
    suitability: rule.suitability,
    sourceField: candidate.source_field,
    sourceIndex: candidate.source_index,
    description: candidate.description,
    avoid: rule.avoid ?? [],
    requiredConditions: candidate.required_conditions ?? [],
    prohibitedConditions: candidate.prohibited_conditions ?? [],
  }));
}

function suggestSlots(candidate, spaceType) {
  const text = candidate.description.toLowerCase();
  const slots = getSlotsForSpace(spaceType);
  const find = suffix => slots.filter(slot => slot.slotId.endsWith(suffix)).map(slot => slot.slotId);
  const suggestions = [];
  const add = (...ids) => suggestions.push(...ids.flat());

  if (/sample board|sample tile|framed sample|isolated sample|decorative patch|swatch/.test(text)) return [];
  if (/ceiling/.test(text)) add(find('.ceiling.nonstructural_inset'), find('.ceiling.nonstructural_finish'));
  else if (/tatami|floor|rug|floor mat|floor textile|ground surface/.test(text)) add(find('.floor.rug_or_finish'), find('.floor.removable_mat_or_finish'), find('.floor.finish'));
  else if (/screen|partition|divider|room-divider|sliding divider|screen insert|screen panel/.test(text)) add(find('.screen.infill'), find('.partition.infill'), find('.partition.dry_infill'), find('.window.panel_or_drapery'));
  else if (/curtain|drapery|draping|privacy curtain|window treatment/.test(text)) add(find('.window.drapery'), find('.window.panel_or_drapery'));
  else if (/wall|wall-feature|wall feature|wall panel|wall finish|wall cladding/.test(text)) add(find('.wall.dry_integrated_finish'), find('.wall.reading_zone_finish'));
  else if (/headboard/.test(text)) add(find('.bed.headboard_upholstery'));
  else if (/wardrobe/.test(text)) add(find('.wardrobe.front'));
  else if (/bed base|bed-frame|bed frame/.test(text)) add(find('.bed.base_fascia'));
  else if (/\bbed\b/.test(text)) add(find('.bed.headboard_upholstery'), find('.bed.base_fascia'));
  else if (/independent cushion|pillow|seat cushion|large cushion|cushion cover/.test(text)) add(find('.sofa.independent_cushion'), find('.bed.independent_cushion'), find('.seating.independent_cushion'));
  else if (/chaise/.test(text)) add(find('.chaise.main_upholstery'), find('.sofa.main_upholstery'));
  else if (/sofa|upholster|upholstered seating/.test(text)) add(find('.sofa.main_upholstery'), find('.lounge_chair.upholstery'), find('.lounge_chair.upholstery'));
  else if (/workbench|worktable|work table/.test(text)) add(/front|apron|fascia/.test(text) ? find('.workbench.apron_front') : find('.workbench.top'));
  else if (/stool/.test(text)) add(find('.stool.seat'));
  else if (/chair|armchair|lounge chair|reading chair/.test(text)) add(find('.lounge_chair.upholstery'), find('.reading_chair.upholstery'), find('.stool.seat'));
  else if (/cushion/.test(text)) add(find('.sofa.independent_cushion'), find('.bed.independent_cushion'), find('.seating.independent_cushion'));
  else if (/side[- ]table|coffee table|low table|tabletop|table surface|table facing/.test(text)) add(find('.coffee_table.top'), find('.side_table.top'), find('.low_table.top'));
  else if (/tray/.test(text)) add(find('.cabinet.functional_tray'));
  else if (/cabinet|cabinetry|storage|bookcase|shelf|shelving|drawer|sideboard|fascia|door front|door panel|cabinet front/.test(text)) add(find('.sideboard.front'), find('.nightstand.front'), find('.wardrobe.front'), find('.cabinet.front'), find('.bookcase.front'), find('.audio_cabinet.front'), find('.storage.cabinet_front'), find('.dry_storage.cabinet_front'), find('.vanity.front'), find('.dry_shelf.surface'));
  else if (/bench|daybed|platform/.test(text)) add(find('.bed.base_fascia'), find('.seating.main_surface'));

  return [...new Set(suggestions)].filter(id => id);
}

export function buildCandidateSlotMapV1(rules) {
  const expectedRuleKeys = new Set(Object.keys(MATERIALS).flatMap(materialId =>
    SPACE_SLOT_REGISTRY_V1.slots.map(slot => `${materialId}|${slot.spaceType}`)));
  const suppliedRuleKeys = new Set(rules.map(rule => `${rule.material_id}|${rule.space_type}`));
  if (rules.some(rule => !Object.hasOwn(MATERIALS, rule.material_id))) throw new Error('Candidate source contains a material outside the active Material Registry.');
  if (rules.some(rule => !SPACE_SLOT_REGISTRY_V1.slots.some(slot => slot.spaceType === rule.space_type))) throw new Error('Candidate source contains an unknown spaceType.');
  if (suppliedRuleKeys.size !== rules.length) throw new Error('Candidate source contains duplicate material-space rules.');
  if (suppliedRuleKeys.size !== expectedRuleKeys.size || [...expectedRuleKeys].some(key => !suppliedRuleKeys.has(key))) throw new Error('Candidate source does not cover exactly 15 active materials x 6 spaces.');
  const entries = [];
  for (const rule of rules) {
    for (const candidate of rule.candidates ?? []) {
      const proposedSlotIds = suggestSlots(candidate, rule.space_type);
      const mappingStatus = proposedSlotIds.length ? 'needs_review' : 'unmapped';
      entries.push({
        candidateId: `${rule.material_id}.${rule.space_type}.${candidate.source_field}.${candidate.source_index}`,
        materialId: rule.material_id,
        spaceType: rule.space_type,
        sourceRuleVersion: rule.source_rule_version ?? rule.rule_version,
        sourceRuleTransformVersion: rule.rule_version,
        sourceSuitability: rule.suitability,
        sourceField: candidate.source_field,
        sourceIndex: candidate.source_index,
        sourceText: candidate.description,
        sourceAvoid: [...(rule.avoid ?? [])],
        sourceRequiredConditions: [...(candidate.required_conditions ?? [])],
        sourceProhibitedConditions: [...(candidate.prohibited_conditions ?? [])],
        sourceFingerprint: fingerprintCandidateSource(rule, candidate),
        sourceSemanticType: candidate.element_type ?? null,
        sourcePriority: candidate.priority ?? candidate.source_field.replace('_candidates',''),
        proposedSlotIds,
        rationale: proposedSlotIds.length
          ? 'Automatic text/semantic suggestion only; exact slot, Avoid, conditions, and physical suitability require human review.'
          : 'No reliable fixed slot match; retain original text and leave unmapped.',
        reviewStatus: mappingStatus,
        reviewRequired: true,
        approval: null,
      });
    }
  }
  return {
    version: 'material-candidate-slot-map-v1',
    sourceRuleSet: 'materialSpaceRulesV1.1.json',
    sourceRuleVersion: 'v1.0',
    slotRegistryVersion: SPACE_SLOT_REGISTRY_V1.version,
    mappingStatuses: SLOT_MAPPING_STATUSES_V1,
    policy: 'All generated proposals require review. No entry is approved or eligible for automatic allocation.',
    candidateCount: entries.length,
    entries,
  };
}

export async function generateCandidateSlotMapFile() {
  const source = JSON.parse(await readFile(SOURCE_RULES, 'utf8'));
  const sourceV1 = JSON.parse(await readFile(SOURCE_V1_RULES, 'utf8'));
  const map = buildCandidateSlotMapV1(source.rules);
  await writeFile(OUT, `${JSON.stringify(map, null, 2)}\n`, 'utf8');
  const lrRules = source.rules.filter(rule => rule.space_type === 'living-room');
  const markdown = [
    '# Living Room — 15-Material Candidate Slot Audit V1',
    '',
    'Draft only. Every suggested mapping remains `needs_review`; unmapped candidates remain unmapped. No row is approved for automatic allocation.',
    '',
    'Rule suitability comes from local V1.0 rules. Database enabled state is intentionally reported separately and is not approval of a slot mapping.',
    '',
    '| Material ID | Suitability | Candidate count | Suggested | Unmapped | Proposed slot IDs | Review |',
    '|---|---:|---:|---:|---:|---|---|',
  ];
  for (const rule of lrRules) {
    const rows = map.entries.filter(row => row.spaceType === 'living-room' && row.materialId === rule.material_id);
    const suggestions = [...new Set(rows.flatMap(row => row.proposedSlotIds))].sort();
    markdown.push(`| ${rule.material_id} | ${rule.suitability} | ${rows.length} | ${rows.filter(row => row.proposedSlotIds.length).length} | ${rows.filter(row => !row.proposedSlotIds.length).length} | ${suggestions.length ? suggestions.map(id => `\`${id}\``).join('<br>') : '—'} | Needs review |`);
  }
  const localRules = sourceV1.rules.filter(rule => rule.space_type === 'living-room');
  markdown.push('', `Local effective rules: ${localRules.length}/15. Candidate details and source fingerprints: [materialCandidateSlotMapV1.json](./materialCandidateSlotMapV1.json).`, '');
  await writeFile(LR_AUDIT_OUT, markdown.join('\n'), 'utf8');
  return map;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = await generateCandidateSlotMapFile();
  const counts = Object.fromEntries(SLOT_MAPPING_STATUSES_V1.map(status => [status, map.entries.filter(row => row.reviewStatus === status).length]));
  console.log(JSON.stringify({output: path.relative(root, OUT), audit: path.relative(root, LR_AUDIT_OUT), candidateCount: map.candidateCount, statuses: counts}));
}
