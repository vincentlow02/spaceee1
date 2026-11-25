import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';

const root='artifacts/region-guided-pilot-v1';
await mkdir(root,{recursive:true});
const prior=JSON.parse(await readFile('artifacts/furnished-neutral-pilot-v1/receipt.json','utf8'));
const allocation=JSON.parse(await readFile('artifacts/furnished-neutral-pilot-v1/allocation.json','utf8'));
const priorPrompt=await readFile('artifacts/furnished-neutral-pilot-v1/prompt.txt','utf8');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(Buffer.from(priorPrompt)),prior.promptSha256);
assert.equal(prior.promptSha256,'53f1e04e467c2ccea147fadb5e666ec6316606acd843fdddb09398abeae2afc6');
const input=[prior.base,...prior.references];
const bytes=[];
for(const item of input){
  const data=await readFile(item.path);assert.equal(sha(data),item.sha256);
  const decoder=sharp(data,{failOn:'error'});const meta=await decoder.metadata();await decoder.raw().toBuffer();
  assert.ok(['png','jpeg'].includes(meta.format));assert.equal(item.mime,'image/'+meta.format);
  assert.ok(data.length<=10_000_000);bytes.push(data);
}
assert.equal(prior.base.width,1536);assert.equal(prior.base.height,1024);
const regions=[
 {color:'RED',slot:'living-room.sofa.main_upholstery',paths:[
   'M 239 669 L 352 633 L 414 618 L 452 619 L 467 653 L 492 649 L 561 658 L 566 695 L 559 714 L 454 764 L 241 738 Z',
   'M 455 738 L 557 690 L 566 694 L 565 729 L 455 798 Z',
   'M 188 742 Q 188 736 200 736 L 444 736 Q 454 737 454 746 L 454 856 L 188 856 Z'
 ],holes:['M 327 665 L 354 647 L 384 658 L 423 727 L 401 743 L 372 735 Z','M 418 636 L 445 625 L 490 641 L 504 691 L 479 705 L 437 689 Z']},
 {color:'BLUE',slot:'living-room.sofa.independent_cushion',paths:[
   'M 327 665 L 354 647 L 384 658 L 423 727 L 401 743 L 372 735 Z',
   'M 418 636 L 445 625 L 490 641 L 504 691 L 479 705 L 437 689 Z'
 ],holes:[]},
 {color:'GREEN',slot:'living-room.sideboard.front',paths:['M 1118 626 L 1358 670 L 1358 838 L 1118 728 Z'],holes:[]},
];
const assignments=allocation.assignments;
assert.equal(assignments.length,3);
for(const region of regions){
 const match=assignments.filter(a=>a.slotId===region.slot);assert.equal(match.length,1);
 region.materialId=match[0].materialId;
 region.imageIndex=prior.references.findIndex(ref=>ref.materialId===region.materialId)+2;
 assert.ok(region.imageIndex>=2 && region.imageIndex<=4);
}
const svgFor=(region,color)=>`<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1024"><defs><mask id="cut"><rect width="1536" height="1024" fill="white"/>${region.holes.map(d=>`<path fill="black" d="${d}"/>`).join('')}</mask></defs><g mask="url(#cut)">${region.paths.map(d=>`<path fill="${color}" d="${d}"/>`).join('')}</g></svg>`;
const masks=[];
for(const region of regions){
 const {data,info}=await sharp(Buffer.from(svgFor(region,'white'))).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert.equal(info.channels,4);masks.push(data);
}
for(let i=0;i<1536*1024;i++){
 let count=0;for(const mask of masks)if(mask[i*4+3]>127)count++;
 assert.ok(count<=1,'Regions overlap');
}
const colors={RED:'#ff1818',BLUE:'#085dff',GREEN:'#12ce45'};
const overlays=regions.map(region=>({input:Buffer.from(svgFor(region,colors[region.color])),blend:'over',opacity:0.58}));
// SVG opacity is explicit so the photographic context remains visible.
for(const overlay of overlays)overlay.input=Buffer.from(overlay.input.toString().replace('<g mask=','<g opacity="0.58" mask='));
const guide=await sharp(bytes[0]).composite(overlays).png().toBuffer();
const guideMeta=await sharp(guide).metadata();assert.equal(guideMeta.width,1536);assert.equal(guideMeta.height,1024);assert.ok(guide.length<=10_000_000);
await writeFile(root+'/region-guide.png',guide);
const binding=regions.map(region=>`${region.color} = Image ${region.imageIndex} (${region.materialId}), allocated to ${region.slot}.`).join('\n');
const addition=`\n\nREGION GUIDANCE — Image 5 is a color-coded guide aligned to Image 1. Use the marked regions only to locate the corresponding allocated surfaces; the original base is Image 1.\n${binding}\nApply each referenced material to its allocated object and surface only. The colored regions are guide markings, not materials: do not reproduce red, blue or green markings in the final image. Preserve the original room and unmarked surroundings.`;
const prompt=priorPrompt+addition;
await writeFile(root+'/prompt.txt',prompt);
const request={model:prior.model,input:{messages:[{role:'user',content:[...input.map((item,index)=>({image:`data:${item.mime};base64,${bytes[index].toString('base64')}`})),{image:`data:image/png;base64,${guide.toString('base64')}`},{text:prompt}]}]},parameters:prior.parameters};
assert.equal(request.input.messages[0].content.filter(x=>x.image).length,5);
assert.equal(request.input.messages[0].content.filter(x=>x.text).length,1);
assert.equal(request.model,'qwen-image-2.1-turbo');
assert.deepEqual(request.parameters,{n:1,size:'1536*1024',prompt_extend:false,watermark:false});
const result={status:'PASS_LOCAL_PAYLOAD',input:[...input.map(({path,mime,sha256,materialId})=>({path,mime,sha256,materialId})),{path:root+'/region-guide.png',mime:'image/png',sha256:sha(guide),width:1536,height:1024}],regions:regions.map(({color,slot,materialId,imageIndex})=>({color,slot,materialId,imageIndex})),promptSha256:sha(Buffer.from(prompt)),baselinePromptSha256:prior.promptSha256,model:request.model,parameters:request.parameters,limitations:['Hand-drawn guide contours require visual inspection; this is not a segmentation or pixel-perfect object boundary guarantee.','Local payload validation does not guarantee provider acceptance or visual adherence.']};
await writeFile(root+'/manifest.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
