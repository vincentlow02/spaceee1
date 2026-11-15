import {readFile, writeFile} from 'node:fs/promises';

// This is a draft transcription. Every candidate needs design review before use.
const source=JSON.parse(await readFile(new URL('../features/exploration/materialSpaceRulesV1.json',import.meta.url),'utf8'));
const patterns=[
  [/\bsofa upholstery\b/i,'sofa','main_upholstery'],
  [/\b(?:seat cushion|cushion cover|cushion facing|cushion upholstery)\b/i,'cushion','upholstery'],
  [/\bwall upholstery panel\b/i,'wall','upholstery'],
  [/\bcabinet door\b/i,'cabinet','door'],
  [/\bside-table facing\b/i,'side_table','facing'],
  [/\bstorage tray\b/i,'storage_tray','surface'],
  [/\b(?:bed headboard|bedhead)\b/i,'bed','headboard'],
];
const fields=['primary_candidates','secondary_candidates','detail_candidates'];
const rules=source.rules.map(rule=>({
  ...rule,rule_version:'v1.1',source_rule_version:rule.rule_version,is_enabled:false,
  candidates:fields.flatMap((field,index)=>rule[field].map((description,ordinal)=>{
    const matches=patterns.filter(([pattern])=>pattern.test(description));
    const match=matches.length===1 ? matches[0] : null;
    return {description,source_field:field,source_index:ordinal,
      element_type:match?.[1] ?? null,
      parent_element_id:match ? `${rule.space_type}.${match[1]}` : null,
      surface_id:match ? `${rule.space_type}.${match[1]}.${match[2]}` : null,
      zone:null,priority:['primary','secondary','detail'][index],
      required_conditions:/\b(?:if|only|where|unless|provided|protected|away from|outside|dry zone|dry-side|dry side|backed|with backing)\b/i.test(description) ? [description] : [],
      prohibited_conditions:[...rule.avoid],
      review_required:true};
  }))
}));
await writeFile(new URL('../features/exploration/materialSpaceRulesV11.json',import.meta.url),JSON.stringify({metadata:{rule_version:'v1.1',source_rule_version:'v1.0',status:'draft_requires_review'},rules},null,2)+'\n');
