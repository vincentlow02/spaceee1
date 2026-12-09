import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';

const target='artifacts/combined-material-atmosphere-pilot-v1';
await mkdir(target,{recursive:true});
const manifest=JSON.parse(await readFile('artifacts/region-guided-pilot-v1/manifest.json','utf8'));
const receipt=JSON.parse(await readFile('artifacts/furnished-neutral-pilot-v1/receipt.json','utf8'));
const allocation=JSON.parse(await readFile('artifacts/furnished-neutral-pilot-v1/allocation.json','utf8'));
const atmosphere=JSON.parse(await readFile('artifacts/furnished-neutral-pilot-v1/atmosphere.json','utf8'));
let prompt=await readFile('artifacts/furnished-neutral-pilot-v1/prompt.txt','utf8');
const hash=data=>createHash('sha256').update(data).digest('hex');
assert.equal(hash(Buffer.from(prompt)),receipt.promptSha256);
assert.equal(receipt.promptSha256,manifest.baselinePromptSha256);
assert.equal(allocation.status,'allocated');
assert.equal(manifest.input.length,5);
const content=[];
for(const item of manifest.input){
 const data=await readFile(item.path);assert.equal(hash(data),item.sha256);
 const decoder=sharp(data,{failOn:'error'});const meta=await decoder.metadata();await decoder.raw().toBuffer();
 assert.equal('image/'+meta.format,item.mime);assert.ok(data.length<=10_000_000);
 if(item===manifest.input[0] || item===manifest.input[4]){assert.equal(meta.width,1536);assert.equal(meta.height,1024);}
 content.push({image:`data:${item.mime};base64,${data.toString('base64')}`});
}
assert.deepEqual(manifest.input.slice(0,4).map(x=>x.sha256),[receipt.base,...receipt.references].map(x=>x.sha256));
assert.equal(manifest.input[4].width,1536);assert.equal(manifest.input[4].height,1024);
assert.deepEqual(new Set(atmosphere.coordinatedSlots),new Set(allocation.assignments.map(x=>x.slotId)));
assert.equal(new Set(manifest.regions.map(x=>x.color)).size,3);
assert.equal(new Set(manifest.regions.map(x=>x.slot)).size,3);
const opening='Image 1 fixes the shell: tatami floor plane, shoji openings, timber frame, camera perspective.';
assert.ok(prompt.includes(opening));
prompt=prompt.replace(opening,`${opening} Image 5 is a color-coded location guide aligned with Image 1; its colors and markings must not appear in the final image.`);
for(const region of manifest.regions){
 const assignment=allocation.assignments.find(x=>x.slotId===region.slot);
 assert.equal(assignment?.materialId,region.materialId);
 assert.equal(manifest.input[region.imageIndex-1]?.materialId,region.materialId);
 const marker=`(Material ID: ${region.materialId}).`;
 assert.equal(prompt.split(marker).length,2);
 prompt=prompt.replace(marker,`${marker} The ${region.color} area in Image 5 identifies this allocated surface; use Image ${region.imageIndex} for the material appearance.`);
}
const priorAtmosphere=prompt.match(/^Atmosphere: .*$/m);
assert.ok(priorAtmosphere);
const revisedAtmosphere=`Atmosphere: ${atmosphere.description} Use ${atmosphere.supportingPalette.join(' and ')} as starting points, adapting supporting wall colors, nonstructural finishes, furniture accents, lighting, brightness and overall contrast to create a visibly coordinated contemporary Japanese residential interior. Preserve tatami pattern, timber structure, shoji and daylight; maintain a clear, open floor. Use broad diffuse light and restrained highlights, and keep dark materials readable. Supporting finishes are separate from the three selected materials and must not cover or override their assigned surfaces. Change only permitted nonstructural finishes; retain architectural geometry, windows, doors, camera perspective, main furniture positions and circulation.`;
prompt=prompt.replace(priorAtmosphere[0],revisedAtmosphere);
assert.ok(!prompt.includes('Preserve the original room and unmarked surroundings'));
assert.ok(prompt.includes('No isolated samples'));
const request={model:receipt.model,input:{messages:[{role:'user',content:[...content,{text:prompt}]}]},parameters:receipt.parameters};
assert.equal(request.model,'qwen-image-2.1-turbo');
assert.deepEqual(request.parameters,{n:1,size:'1536*1024',prompt_extend:false,watermark:false});
assert.equal(request.input.messages[0].content.filter(x=>x.image).length,5);
assert.equal(request.input.messages[0].content.filter(x=>x.text).length,1);
const result={status:'PASS_LOCAL_PAYLOAD',model:request.model,parameters:request.parameters,promptSha256:hash(Buffer.from(prompt)),basePromptSha256:receipt.promptSha256,images:manifest.input,assignments:manifest.regions,atmosphereSource:'artifacts/furnished-neutral-pilot-v1/atmosphere.json',allocationSource:'artifacts/furnished-neutral-pilot-v1/allocation.json',scope:'isolated experiment; no production change',limitations:['Region boundaries are manually drawn approximations.','Local payload validation cannot establish model compliance or provider acceptance.']};
await writeFile(target+'/prompt.txt',prompt);
await writeFile(target+'/manifest.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
