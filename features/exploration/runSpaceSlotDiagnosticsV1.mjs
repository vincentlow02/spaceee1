import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {auditCandidateMapV1} from './spaceSlotDiagnosticsV1.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rulesV1 = JSON.parse(await readFile(path.join(root, 'features/exploration/materialSpaceRulesV11.json'), 'utf8'));
const map = JSON.parse(await readFile(path.join(root, 'features/exploration/materialCandidateSlotMapV1.json'), 'utf8'));
const enabledRuleKeys = process.argv.slice(2).filter(arg => arg.startsWith('--enabled-rule='))
  .map(arg => arg.slice('--enabled-rule='.length));
const diag = auditCandidateMapV1({rules: rulesV1.rules, candidateMap: map, enabledRuleKeys});
console.log(JSON.stringify(diag, null, 2));
