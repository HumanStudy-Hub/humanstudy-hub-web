(() => {
  if (customElements.get('hs-exhibit')) return;
  const tau = Math.PI * 2;
  function surface(u, v) {
    const radius = 1 + v * Math.cos(u / 2);
    return [radius * Math.cos(u), radius * Math.sin(u), v * Math.sin(u / 2)];
  }

  class StudyExhibit extends HTMLElement {
    connectedCallback() {
      if (!this.querySelector('.study-slide')) {
        this.pending = requestAnimationFrame(() => this.connectedCallback());
        return;
      }
      const slides = [...this.querySelectorAll('.study-slide')];
      slides.forEach((slide,index)=>{slide.hidden=index!==0;});
      const art = this.querySelector('.orbit-art');
      const canvas = art.querySelector('canvas');
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const events = new AbortController(), options = {signal: events.signal};
      const ctx = canvas.getContext('2d');
      const year=this.querySelector(".study-year");
      const catalog=JSON.parse(this.dataset.catalog || '[]');
      const catalogSlide=slides[0].cloneNode(true);
      catalogSlide.hidden=true;
      catalogSlide.classList.add('catalog-slide');
      this.append(catalogSlide);
      const entries=[
        ...slides.map((slide,index)=>({slide, year:Number(slide.dataset.year), index})),
        ...catalog.map(record=>({slide:catalogSlide, year:record.year, record}))
      ].sort((a,b)=>(a.year??Infinity)-(b.year??Infinity));
      const lanes=Math.max(1,Math.round(Math.sqrt(entries.length/12)));
      const bands=Math.ceil(entries.length/lanes);
      const columns=Math.max(216,bands*3),rows=30,stride=rows+1;
      const vertices=[];
      for(let col=0;col<=columns;col++){
        for(let row=0;row<=rows;row++){
          vertices.push({point:surface(tau*col/columns-.72,.74*(row/rows-.5)),x:0,y:0,depth:0});
        }
      }
      // Stable variations travel with the surface as it turns.
      let seed=7819;
      const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const cells=[], tiles=[];
      for(let band=0;band<bands;band++){
        const count=Math.min(lanes,entries.length-band*lanes);
        for(let lane=0;lane<count;lane++){
          tiles.push({study:band*lanes+lane,center:surface(tau*(band+.5)/bands-.72,.74*((lane+.5)/count-.5)),x:0,y:0,depth:0});
        }
      }
      for(let col=0;col<columns;col++){
        const bandPos=(col+.5)/columns*bands, band=Math.floor(bandPos);
        const count=Math.min(lanes,entries.length-band*lanes);
        for(let row=0;row<rows;row++){
          const lanePos=(row+.5)/rows*count, lane=Math.floor(lanePos);
          const n=col*stride+row;
          cells.push({corners:[vertices[n],vertices[n+stride],vertices[n+stride+1],vertices[n+1]],
            study:band*lanes+lane,
            weight:Math.exp(-3*((bandPos-band-.5)**2+(lanePos-lane-.5)**2)),
            grain:(random()-.48)*8+2.4*Math.cos(row*.63+2*Math.sin(tau*col/columns*3)),
            size:.34+.40*random(), fleck:random()<.035});
        }
      }
      const shades=Array.from({length:14},(_,i)=>
        `rgba(${70+i*13},${95+i*11},${103+i*10},${.23+i*.052})`);
      let phase=.48,width=1,height=1,scaleX=1,scaleY=1,ratio=1,selected=entries.findIndex(entry=>entry.index===0),last=0,elapsed=0,frame=0;
      let hovered=false,focused=false,pinned=false,visible=false,activeTile=null;
      const project=(point,target,c,s)=>{
        const [x,y,z]=point,a=c*x-s*y,b=s*x+c*y;
        target.depth=.78*b+.625*z;
        const k=1+.075*target.depth;
        target.x=width/2+(a+.12*b)*k*scaleX*1.12;
        target.y=height/2+(.625*b-.78*z-.13*a)*k*scaleY*.67;
      };
      function draw(){
        const c=Math.cos(phase),s=Math.sin(phase);
        ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,width,height);
        for(const v of vertices)project(v.point,v,c,s);
        for(const tile of tiles)project(tile.center,tile,c,s);
        const paths=shades.map(()=>new Path2D()), glow=Array.from({length:5},()=>new Path2D());
        for(const cell of cells){
          const [a,b,e,d]=cell.corners;
          const x=(a.x+e.x)*.5,y=(a.y+e.y)*.5;
          const bucket=Math.min(13,Math.max(0,Math.round(5+3.8*a.depth+cell.grain+(cell.fleck?5:0))));
          const marked=cell.study===selected;
          const path=marked?glow[Math.round(cell.weight*4)]:paths[bucket];
          const k=cell.size*(marked ? 1+cell.weight*(activeTile?.study===selected ? .72 : .34) : 1);
          path.moveTo(x+(a.x-x)*k,y+(a.y-y)*k);
          path.lineTo(x+(b.x-x)*k,y+(b.y-y)*k);
          path.lineTo(x+(e.x-x)*k,y+(e.y-y)*k);
          path.lineTo(x+(d.x-x)*k,y+(d.y-y)*k);
          path.closePath();
        }
        paths.forEach((path,i)=>{ctx.fillStyle=shades[i];ctx.fill(path);});
        glow.forEach((path,i)=>{
          ctx.fillStyle='rgba(181,246,218,'+(.30+i*.16)+')';
          if(activeTile && i>1){ctx.shadowColor='#92ebcc';ctx.shadowBlur=i;}
          ctx.fill(path);ctx.shadowBlur=0;
        });
        const marker=tiles[selected];
        year.textContent=entries[selected].year || '';
        year.style.transform='translate('+marker.x+'px,'+marker.y+'px) translate(-50%,-145%)';

      }
      function resize(){
        width=canvas.clientWidth;height=canvas.clientHeight;ratio=Math.min(devicePixelRatio||1,2);
        // Conservative projection bounds over a complete turn, including the twist.
        scaleX=Math.max(0,Math.min((width/2-5)/1.58, height*.79));
        scaleY=Math.max(0,Math.min((height/2-18)/.73, scaleX*1.23));
        canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);draw();
      }
      const show=(i,origin)=>{
        if(i===selected){if(origin && !activeTile){activeTile=tiles[i];draw();}return;}
        entries[selected].slide.hidden=true;
        selected=i;elapsed=0;
        const {slide,record}=entries[i];
        const plate=slide.querySelector('img');
        if(record){
          slide.dataset.paper=record.id;
          slide.querySelector('small').textContent=[record.year,record.field].filter(Boolean).join(' · ');
          slide.querySelector('h2').textContent=record.title;
          slide.querySelector('p').textContent=record.subject;
          plate.src='/exhibit/starfields/'+record.art+'.webp';
          plate.alt='';
        }
        slide.hidden=false;
        activeTile=origin ? tiles[i] : null;
        draw();
        if(motion.matches)return;
        plate.getAnimations().forEach(animation=>animation.cancel());
        plate.animate([{opacity:0,transform:'translate(-50%,-50%) scale(.94)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)'}],{duration:520,easing:'ease-out'});
      };
      function tick(t) {
        const dt=last?Math.min(t-last,80):0;last=t;elapsed+=dt;phase+=dt*.00019;
        if(elapsed>=4300)show((selected+1)%entries.length);
        draw();frame=requestAnimationFrame(tick);
      }
      const sync=()=>{
        cancelAnimationFrame(frame);last=0;
        const playing=visible&&!hovered&&!focused&&!pinned&&!motion.matches&&!document.hidden;
        this.dataset.rotating=String(playing);
        if(playing)frame=requestAnimationFrame(tick);
      };
      function pick(event) {
        const bounds=canvas.getBoundingClientRect(),x=event.clientX-bounds.left,y=event.clientY-bounds.top;
        // Test the actual projected mesh. At a crossing the front surface owns the hit.
        let hit=null, depth=-Infinity;
        for(const cell of cells){
          const points=cell.corners;
          const [a,b,c,d]=points;
          if(x<Math.min(a.x,b.x,c.x,d.x)||x>Math.max(a.x,b.x,c.x,d.x)||
             y<Math.min(a.y,b.y,c.y,d.y)||y>Math.max(a.y,b.y,c.y,d.y))continue;
          let negative=false,positive=false;
          for(let i=0;i<4;i++){
            const p=points[i],q=points[(i+1)%4];
            const cross=(q.x-p.x)*(y-p.y)-(q.y-p.y)*(x-p.x);
            negative ||= cross<0;positive ||= cross>0;
          }
          const z=(a.depth+c.depth)/2;
          if(!(negative && positive) && z>depth){depth=z;hit=tiles[cell.study];}
        }
        if(hit)show(hit.study,hit);
        return hit;
      }
      function leave(){
        hovered=false;pinned=false;activeTile=null;draw();sync();
      }
      canvas.addEventListener('pointermove',e=>{
        if(pinned||e.pointerType==='touch')return;
        const hit=pick(e);
        if(Boolean(hit)!==hovered){
          hovered=Boolean(hit);
          if(!hit){activeTile=null;draw();}
          sync();
        }
      },options);
      canvas.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')leave();},options);
      canvas.addEventListener('click',e=>{const tile=pick(e);pinned=Boolean(tile)&&!pinned;sync();},options);
      this.addEventListener('focusin',()=>{focused=this.matches(':focus-visible');sync();},options);
      this.addEventListener('focusout',e=>{if(!this.contains(e.relatedTarget)){focused=false;pinned=false;sync();}},options);
      this.addEventListener('keydown',e=>{
        if(e.key==='Escape'){pinned=false;activeTile=null;sync();}
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();show((selected+(e.key==='ArrowRight'?1:-1)+entries.length)%entries.length);}
      },options);
      document.addEventListener('visibilitychange',sync,options);motion.addEventListener('change',sync,options);
      window.addEventListener('beforeprint',resize,options);
      const size=new ResizeObserver(resize);size.observe(canvas);
      const observer=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync();});observer.observe(this);
      resize();sync();
      this.release=()=>{catalogSlide.remove();events.abort();observer.disconnect();size.disconnect();cancelAnimationFrame(frame);};
    }
    disconnectedCallback(){cancelAnimationFrame(this.pending);this.release?.();}
  }
  customElements.define('hs-exhibit',StudyExhibit);
})();
