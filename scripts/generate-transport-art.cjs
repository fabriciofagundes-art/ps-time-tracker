// Generate 85 x 32 transparent, supersampled transport artwork.
const H=32,S=8;
const wideKinds=["wide-primary","wide-secondary","wide-danger","wide-disabled","wide-progress"];
const width=kind=>wideKinds.includes(kind)?180:85;
const blue=[20,115,230],gray=[179,179,179],white=[255,255,255];
function distance(x,y,x1,y1,x2,y2){
  const dx=x2-x1,dy=y2-y1,t=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy)));
  return Math.hypot(x-x1-t*dx,y-y1-t*dy);
}
function pixel(kind,x,y){
  if(wideKinds.includes(kind)){
    const r=distance(x,y,16,16,width(kind)-16,16);
    const outline=kind==="wide-danger"||kind==="wide-disabled";
    if(r>15.75||(outline&&r<=14.35))return null;
    return kind==="wide-primary"?blue:kind==="wide-danger"?[210,61,78]:kind==="wide-progress"?[181,47,64]:gray;
  }
  const disabled=kind.endsWith("-disabled"), outlined=disabled,r=distance(x,y,16,16,69,16);
  let color=r<=15.75&&(!outlined||r>14.35)?(outlined||kind==="skip"?gray:blue):null;
  if(kind==="pause"&&y>=9&&y<23&&((x>=37&&x<41)||(x>=44&&x<48)))color=white;
  if(kind.startsWith("play")&&x>=37.5&&x<=49.5&&Math.abs(y-16)<=7*(49.5-x)/12)color=disabled?gray:white;
  if(kind.startsWith("skip")&&((x>=34&&x<=45&&Math.abs(y-16)<=7*(45-x)/11)||(x>=47&&x<50&&y>=9&&y<23)))color=disabled?[128,128,128]:[83,83,83];
  if(kind.startsWith("check")&&Math.min(distance(x,y,32.5,16,39.5,23),distance(x,y,39.5,23,52.5,10))<=1.5)color=disabled?gray:white;
  return color;
}
function u32(n){return [(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]}
function crc(bytes){let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0)}return (n^0xffffffff)>>>0}
function chunk(name,data){const body=[...name].map(c=>c.charCodeAt(0)).concat(data);return [...u32(data.length),...body,...u32(crc(body))]}
function png(kind){
  const W=width(kind);
  const raw=[];
  for(let y=0;y<H;y++){raw.push(0);for(let x=0;x<W;x++){
    let a=0,r=0,g=0,b=0;
    for(let j=0;j<S;j++)for(let i=0;i<S;i++){const c=pixel(kind,x+(i+.5)/S,y+(j+.5)/S);if(c){a++;r+=c[0];g+=c[1];b+=c[2]}}
    raw.push(a?Math.round(r/a):0,a?Math.round(g/a):0,a?Math.round(b/a):0,Math.round(255*a/(S*S)));
  }}
  let a=1,b=0;for(const n of raw){a=(a+n)%65521;b=(b+a)%65521}
  const len=raw.length,inv=(~len)&65535,z=[0x78,1,1,len&255,len>>>8,inv&255,inv>>>8,...raw,...u32((b<<16)|a)];
  return Uint8Array.from([137,80,78,71,13,10,26,10,...chunk("IHDR",[...u32(W),...u32(H),8,6,0,0,0]),...chunk("IDAT",z),...chunk("IEND",[])]);
}
const kinds=["pause","play","check","check-disabled","play-disabled","skip","skip-disabled",...wideKinds];
module.exports={png,kinds};
if(typeof require!=="undefined"&&require.main===module){
  const fs=require("node:fs"),path=require("node:path"),dir=path.join(__dirname,"../plugin/assets/transport");
  fs.mkdirSync(dir,{recursive:true});
  for(const kind of kinds)fs.writeFileSync(path.join(dir,kind+".png"),png(kind));
}
