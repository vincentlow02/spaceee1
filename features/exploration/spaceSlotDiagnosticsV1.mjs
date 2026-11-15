import {fingerprintCandidateSource} from './buildSpaceSlotCandidateMapV1.mjs';
import {SPACE_SLOT_REGISTRY_V1} from './spaceSlotRegistryV1.mjs';
import {MATERIALS} from '../../lib/materials/materials.js';

const SPACE_TYPES = SPACE_SLOT_REGISTRY_V1.slots.reduce((all, slot) => all.includes(slot.spaceType) ? all : [...all, slot.spaceType], []);
const MATERIAL_IDS = Object.keys(MATERIALS).sort();
const COMBINATIONS = MATERIAL_IDS.flatMap((a, i) => MATERIAL_IDS.slice(i + 1).flatMap((b, j) => MATERIAL_IDS.slice(i + j + 2).map(c => [a,b,c])));

export function auditCandidateMapV1({rules, candidateMap, enabledRuleKeys = []}) {
  const enabled = new Set(enabledRuleKeys);
  const slotsById = new Map(SPACE_SLOT_REGISTRY_V1.slots.map(slot => [slot.slotId, slot]));
  const slotCounts = Object.fromEntries(SPACE_TYPES.map(space => [space, SPACE_SLOT_REGISTRY_V1.slots.filter(slot => slot.spaceType === space).length]));
  const mapping = Object.fromEntries(SPACE_TYPES.map(space => {
    const rows = candidateMap.entries.filter(row => row.spaceType === space);
    return [space, {
      candidateCount: rows.length,
      approved: rows.filter(row => row.reviewStatus === 'approved').length,
      needsReview: rows.filter(row => row.reviewStatus === 'needs_review').length,
      unmapped: rows.filter(row => row.reviewStatus === 'unmapped').length,
      rejected: rows.filter(row => row.reviewStatus === 'rejected').length,
      staleFingerprint: rows.filter(row => {
        const rule = rules.find(r => r.material_id === row.materialId && r.space_type === space);
        const c = rule?.candidates?.find(item => item.source_field === row.sourceField && item.source_index === row.sourceIndex);
        return !c || c.description !== row.sourceText || fingerprintCandidateSource(rule, c) !== row.sourceFingerprint;
      }).length,
    }];
  }));
  const perSpaceCombinations = Object.fromEntries(SPACE_TYPES.map(space => {
    const possible = new Set();
    const strongPossible = new Set();
    const strongVisible = new Set();
    const conditionalPossible = new Set();
    const conditionalVisible = new Set();
    const noCandidate = new Set();
    const slotConflict = new Set();
    const lowVisibilityOnly = new Set();
    const runtime = new Set();
    for (const combo of COMBINATIONS) {
      const eligible = combo.map(materialId => candidateMap.entries.filter(row =>
        row.materialId === materialId && row.spaceType === space && row.proposedSlotIds.length && row.reviewStatus !== 'rejected'));
      const hasThreeDesignCandidates = eligible.every(rows => rows.length > 0);
      if (!hasThreeDesignCandidates) { noCandidate.add(combo.join('|')); continue; }
      const findPlan = ({visibleOnly = false, suitability = 'any', requireApproved = false} = {}) => {
        const assignedConflicts = [];
        const search = index => {
          if (index === eligible.length) return true;
          const rows = eligible[index].filter(row => {
            const value = rules.find(rule => rule.material_id === row.materialId && rule.space_type === space)?.suitability;
            if (suitability === 'strong') return value === 'strong';
            if (suitability === 'non_limited') return value === 'strong' || value === 'conditional';
            return true;
          });
          for (const row of rows) {
            if (requireApproved && (row.reviewStatus !== 'approved' || !enabled.has(`${row.materialId}|${space}`))) continue;
            for (const slotId of row.proposedSlotIds) {
              const slot = slotsById.get(slotId);
              const conflictKey = slot?.conflictKey;
              if (!conflictKey || assignedConflicts.includes(conflictKey) || (requireApproved && (slot.designStatus !== 'approved' || !slot.automaticAllocationAllowed)) || (visibleOnly && !['high','medium'].includes(slot.approximateVisualProminence))) continue;
              assignedConflicts.push(conflictKey);
              if (search(index + 1)) return true;
              assignedConflicts.pop();
            }
          }
          return false;
        };
        return search(0);
      };
      const key = combo.join('|');
      const uniqueSlotPlan = findPlan();
      const strongPlan = findPlan({suitability:'strong'});
      const strongVisiblePlan = findPlan({visibleOnly:true,suitability:'strong'});
      const conditionalPlan = findPlan({suitability:'non_limited'});
      const conditionalVisiblePlan = findPlan({visibleOnly:true,suitability:'non_limited'});
      if (uniqueSlotPlan) possible.add(key);
      else slotConflict.add(key);
      if (strongPlan) strongPossible.add(key);
      if (strongVisiblePlan) strongVisible.add(key);
      if (conditionalPlan) conditionalPossible.add(key);
      if (conditionalVisiblePlan) conditionalVisible.add(key);
      if (conditionalPlan && !conditionalVisiblePlan) lowVisibilityOnly.add(key);
      if (findPlan({visibleOnly:true,suitability:'non_limited',requireApproved:true})) runtime.add(key);
    }
    return [space, {
      total: COMBINATIONS.length,
      rawTextCandidatePotential: possible.size,
      strongRuleSlotPotential: strongPossible.size,
      strongRuleVisiblePotential: strongVisible.size,
      strongOrConditionalSlotPotential: conditionalPossible.size,
      strongOrConditionalVisiblePotential: conditionalVisible.size,
      missingSuggestedCandidates: noCandidate.size,
      noUniqueSlotPlanOrSlotConflict: slotConflict.size,
      lowVisibilityOnly: lowVisibilityOnly.size,
      formalRuntimeEnabled: runtime.size,
      caveat: 'All design counts use unapproved text-match suggestions. Strong counts still need candidate and safety review. Conditional counts include unresolved conditions. None prove visual success.',
    }];
  }));
  const byStatus = Object.fromEntries(['approved','needs_review','unmapped','rejected'].map(status => [status, candidateMap.entries.filter(row => row.reviewStatus === status).length]));
  const limited = rules.filter(rule => rule.suitability === 'limited').length;
  const conditional = rules.filter(rule => rule.suitability === 'conditional').length;
  const allProposalsRequireReview = candidateMap.entries.every(row => row.reviewRequired && row.reviewStatus !== 'approved');
  const slotCoverage = Object.fromEntries(SPACE_SLOT_REGISTRY_V1.slots.map(slot => [slot.slotId, candidateMap.entries.filter(row => row.proposedSlotIds.includes(slot.slotId)).length]));
  return {
    version: 'space-slot-diagnostics-v1',
    design: {
      slotCounts,
      candidateCount: candidateMap.entries.length,
      mappingCoverage: candidateMap.entries.filter(row => row.proposedSlotIds.length).length,
      mappingCoverageRate: candidateMap.entries.length ? candidateMap.entries.filter(row => row.proposedSlotIds.length).length / candidateMap.entries.length : 0,
      mappingStatusCounts: byStatus,
      candidateMappingBySpace: mapping,
      candidateSuggestionsBySlot: slotCoverage,
      slotsWithoutSuggestions: Object.keys(slotCoverage).filter(slotId => slotCoverage[slotId] === 0),
      candidatesWithUnreviewedConditions: candidateMap.entries.filter(row => row.reviewStatus !== 'approved' && (row.sourceRequiredConditions?.length > 0 || row.sourceProhibitedConditions?.length > 0 || row.sourceAvoid?.length > 0)).length,
      rulesBySuitability: {strong: rules.filter(r => r.suitability === 'strong').length, conditional, limited},
      perSpaceCombinations,
    },
    runtime: {
      approvedCandidates: byStatus.approved,
      formalRuntimeCombinations: Object.values(perSpaceCombinations).reduce((sum, row) => sum + row.formalRuntimeEnabled, 0),
      enabledRuleCount: enabled.size,
      allProposalsRequireReview,
      note: 'No unapproved mapping is counted as runtime eligible. Rule enablement is supplied separately from a read-only status snapshot.',
    },
  };
}

export {COMBINATIONS as MATERIAL_COMBINATIONS_V1, MATERIAL_IDS as MATERIAL_IDS_V1, SPACE_TYPES as SPACE_TYPES_V1};
