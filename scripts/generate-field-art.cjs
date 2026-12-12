// Regenerate field frames: node scripts/generate-field-art.cjs
const H=26,S=8;
const states={normal:[131,131,131],focused:[143,189,255],invalid:[255,129,144]};
const parts=["left","middle","right"];
function inside(x,y,w,h,r){
  const cx=Math.max(r,Math.min(w-r,x)),cy=Math.max(r,Math.min(h-r,y));
  return x>=0&&y>=0&&x<=w&&y<=h&&Math.hypot(x-cx,y-cy)<=r;
}
function u32(n){return [(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]}
function crc(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0}
function chunk(name,data){const body=[...name].map(c=>c.charCodeAt(0)).concat(data);return [...u32(data.length),...body,...u32(crc(body))]}
function png(state,part){
  const W=part==="middle"?1:5, raw=[],color=states[state];
  for(let y=0;y<H;y++){raw.push(0);for(let x=0;x<W;x++){
    let a=0;for(let j=0;j<S;j++)for(let i=0;i<S;i++){
      const xx=x+(i+.5)/S,yy=y+(j+.5)/S;
      const px=part==="left"?xx:part==="right"?xx+15:10+xx;
      if(inside(px,yy,20,26,3)&&!inside(px-1,yy-1,18,24,2))a++;
    }
    raw.push(...color,Math.round(255*a/(S*S)));
  }}
  let a=1,b=0;for(const n of raw){a=(a+n)%65521;b=(b+a)%65521}
  const len=raw.length,inv=(~len)&65535,z=[0x78,1,1,len&255,len>>>8,inv&255,inv>>>8,...raw,...u32((b<<16)|a)];
  return Uint8Array.from([137,80,78,71,13,10,26,10,...chunk("IHDR",[...u32(W),...u32(H),8,6,0,0,0]),...chunk("IDAT",z),...chunk("IEND",[])]);
}
module.exports={png,states,parts};
if(typeof require!=="undefined"&&require.main===module){
  const fs=require("node:fs"),path=require("node:path"),dir=path.join(__dirname,"../plugin/assets/fields");
  fs.mkdirSync(dir,{recursive:true});
  for(const state of Object.keys(states))for(const part of parts)fs.writeFileSync(path.join(dir,state+"-"+part+".png"),png(state,part));
}
