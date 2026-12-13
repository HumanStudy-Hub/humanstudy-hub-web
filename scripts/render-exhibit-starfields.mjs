// Each spine is a cubic Bézier in plate coordinates. The transverse coordinate
// is shared by a diffuse dust lane and a family of thin, folding filaments.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const designs = {
  representativeness: [[-.9,.35,-.6,-1,.2,-.6,-.18,.28],[-.2,.28,.16,-.65,.65,-.6,.88,-.08]],
  framing: [[-.85,.42,-.9,-.85,.18,-.86,.28,.02],[.85,-.42,.9,.85,-.18,.86,-.28,-.02]],
  anchoring: [[-.94,-.34,-.24,-.46,.83,.85,.37,.04],[.37,.04,-.02,-.5,.96,-.8,.8,-.47]],
  groups: [[-.78,.65,-1,-.46,-.1,-.64,.1,-.34],[-.13,.36,.24,.64,1,.32,.72,-.65]],
  fairness: [[-.92,.28,-.5,-.58,.08,-.44,.19,-.19],[.21,.03,.4,.55,.65,.38,.88,-.18]],
  trust: [[-.9,.37,-.4,-.88,.25,.88,.88,-.38],[-.9,-.22,-.29,.73,.42,-.65,.85,.15]],
  opportunity: [[-.89,.32,-.5,.16,.12,.33,.86,-.55],[-.25,.22,.13,.15,.58,.62,.86,.37]],
  auction: [[-.89,.47,-.46,.41,-.1,.35,.08,-.1],[-.13,.07,.22,.04,.52,-.05,.78,-.62]],
  prices: [[-.9,.35,-.6,.34,-.26,-.88,.13,-.06],[-.22,.42,.19,.62,.54,-.72,.85,-.35]],
  consensus: [[-.83,.44,-1,-.52,-.26,-.78,.03,-.19],[-.2,.32,-.15,-.27,.53,-.58,.78,.01],[.18,.53,.28,.15,.72,-.12,.9,.18]],
  headlines: [[-.89,-.52,-.52,.81,-.31,-.48,.87,.08],[-.87,.48,-.38,.64,-.12,-.34,.87,.08]],
  writing: [[-.88,.39,-.44,.62,-.2,-.58,.82,-.32],[-.79,.56,-.12,.66,.01,-.26,.89,-.08]],
  games: [[-.88,.07,-.46,-1,.29,.96,.86,.01],[-.88,.07,-.45,.94,.3,-1,.86,.01]],
  risk: [[-.89,.22,-.09,.34,.36,-.3,.84,-.64],[-.42,.24,.0,.2,.63,.39,.82,.56],[-.2,.21,.2,.15,.53,-.09,.88,-.13]],
  moral: [[-.87,-.39,-.53,-.46,.12,.55,.84,.36],[-.65,.51,-.08,.65,.22,-.48,.78,-.42]],
  'baseline-cover': [[-.85,.41,-.97,-.67,.02,-.79,.3,-.14],[-.48,.55,-.46,-.35,.39,-.63,.62,-.02],[-.02,.51,.04,-.04,.6,-.38,.84,-.07]],
  'bench-cover': [[-.83,.37,-.38,-.96,.4,-.45,.85,.25],[-.86,.06,-.49,.88,.45,.53,.79,-.4]],
  'program-cover': [[-.9,.44,-.58,.56,-.65,-.41,-.21,-.3],[-.37,-.2,.1,-.53,-.02,.53,.32,.2],[.21,.27,.56,.23,.43,-.61,.88,-.48]],
};

const width=1050, height=700;
const dir=new URL('../public/exhibit/starfields/',import.meta.url);
await mkdir(dir,{recursive:true});
for (const [name,spines] of Object.entries(designs)) {
  let seed=[...name].reduce((s,c)=>Math.imul(s,31)+c.charCodeAt(0)|0,1);
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
  const normal=()=>Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
  const pixels=new Float32Array(width*height);
  const splat=(x,y,power)=>{
    const i=Math.floor(x),j=Math.floor(y);
    if(i<0||i>=width-1||j<0||j>=height-1)return;
    const dx=x-i,dy=y-j,k=j*width+i;
    pixels[k]+=(1-dx)*(1-dy)*power; pixels[k+1]+=dx*(1-dy)*power;
    pixels[k+width]+=(1-dx)*dy*power; pixels[k+width+1]+=dx*dy*power;
  };
  for(const points of spines){
    const [ax,ay,bx,by,cx,cy,dx,dy]=points;
    const twist=random()*6, nodes=[.22+random()*.15,.55+random()*.21];
    // Satellite clusters shed a sparse, wider halo around the fine lanes.
    for(let j=0;j<19;j++){
      const t=.08+.84*random(),u=1-t;
      const cx0=u**3*ax+3*u*u*t*bx+3*u*t*t*cx+t**3*dx;
      const cy0=u**3*ay+3*u*u*t*by+3*u*t*t*cy+t**3*dy;
      const x0=width*(.5+.45*cx0)+normal()*31;
      const y0=height*(.5+.48*cy0)+normal()*30;
      const radius=4+random()**2*32, tilt=random()*6;
      for(let k=0;k<1000/spines.length;k++){
        const a=normal()*radius,b=normal()*radius*.53;
        const x=x0+a*Math.cos(tilt)-b*Math.sin(tilt);
        const y=y0+a*Math.sin(tilt)+b*Math.cos(tilt);
        const bright=random()**8;
        splat(x,y,.1+bright*3);
        if(bright>.965){
          for(let v=-3;v<=3;v++)for(let h=-3;h<=3;h++)splat(x+h,y+v,2*Math.exp(-(v*v+h*h)/2.3));
        }
      }
    }
    for(let n=0;n<185000/spines.length;n++){
      const t=random()<.38?nodes[n%2]+normal()*.067:random();
      if(t<=0||t>=1)continue;
      const u=1-t;
      const x=u**3*ax+3*u*u*t*bx+3*u*t*t*cx+t**3*dx;
      const y=u**3*ay+3*u*u*t*by+3*u*t*t*cy+t**3*dy;
      const vx=u*u*(bx-ax)+2*u*t*(cx-bx)+t*t*(dx-cx);
      const vy=u*u*(by-ay)+2*u*t*(cy-by)+t*t*(dy-cy);
      const length=Math.hypot(vx,vy)||1;
      const veil=random()<.47, strand=Math.floor(random()*16)/15-.5;
      const breadth=Math.sin(Math.PI*t)**.63*(.15+.12*(1+Math.sin(t*8+twist)));
      const offset=breadth*(veil?normal()*.74:strand*(1.6+.63*Math.cos(8*t+strand*6))+Math.sin(t*13+strand*5+twist)*.25+normal()*.025);
      const px=width*(.5+.45*(x-offset*vy/length)),py=height*(.5+.48*(y+offset*vx/length));
      const power=(veil?.48:.95)*Math.sin(t*Math.PI)**.5*(.12+random()**4*3);
      splat(px,py,power);
      if(random()<.008){
        for(let yy=-2;yy<=2;yy++)for(let xx=-2;xx<=2;xx++)splat(px+xx,py+yy,power*1.5*Math.exp(-(xx*xx+yy*yy)/1.8));
      }
    }
  }
  const rgba=Buffer.alloc(width*height*4);
  for(let i=0;i<pixels.length;i++){
    const light=1-Math.exp(-pixels[i]*1.3),k=i*4;
    rgba[k]=143+103*light;rgba[k+1]=178+66*light;rgba[k+2]=179+51*light;rgba[k+3]=255*light;
  }
  await sharp(rgba,{raw:{width,height,channels:4}}).webp({quality:87,alphaQuality:95}).toFile(new URL(name+'.webp',dir).pathname);
}
