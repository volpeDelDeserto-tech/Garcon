// Grafici locali, leggeri, senza CDN, librerie di terze parti o chiamate di rete.
// Tutti i dati dei grafici sono accompagnati dalle liste/tabelle nel DOM.
const COLORS=['#becb91','#d29a69','#e2c998'];
const GRID='#594a3a',TEXT='#f2e4c9',MUTED='#c5b7a4';
export function niceMax(value){
  if(!(value>0)||!Number.isFinite(value))return 1;
  const pow=10**Math.floor(Math.log10(value));
  for(const n of [1,2,2.5,5,10])if(n*pow>=value)return n*pow;
  return 10*pow;
}
export function scaleTicks(max,steps=4,integer=false){
  if(integer){const step=Math.max(1,Math.ceil(max/steps)),out=[];for(let i=0;i<max;i+=step)out.push(i);if(out.at(-1)!==max)out.push(max);return out;}
  return Array.from({length:steps+1},(_,i)=>i*max/steps);
}
function fNum(x,dec=2){return Number(x).toLocaleString('it-IT',{maximumFractionDigits:dec});}
function fit(ctx,text,width){let s=String(text);if(ctx.measureText(s).width<=width)return s;while(s.length>1&&ctx.measureText(s+'…').width>width)s=s.slice(0,-1);return s+'…';}
function font(ctx,size=12,bold=false){ctx.font=(bold?'600 ':'')+size+'px system-ui, sans-serif';ctx.textBaseline='middle';}
function text(ctx,value,x,y,align='left',color=TEXT,size=12,bold=false){
  font(ctx,size,bold);ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(String(value),x,y);
}
function line(ctx,x1,y1,x2,y2,color=GRID,thick=1){ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=thick;ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();}
function dot(ctx,x,y,color,r=3.4){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();}
function bars(ctx,w,h,spec){
  const rows=spec.rows,rawMax=spec.max||niceMax(Math.max(0,...rows.map(r=>r.value))),max=spec.integer?Math.ceil(rawMax):rawMax;
  const left=Math.round(Math.min(w*.38,150)),right=Math.min(62,Math.max(46,w*.17));
  const plot=Math.max(40,w-left-right-6),top=18,bottom=h-28,rowH=(bottom-top)/rows.length;
  for(const tick of scaleTicks(max,4,spec.integer)){
    const x=left+tick/max*plot;
    line(ctx,x,top-5,x,bottom,GRID);text(ctx,fNum(tick,spec.tickDecimals??2),x,h-12,'center',MUTED,10);
  }
  rows.forEach((r,i)=>{
    const y=top+i*rowH+rowH/2;
    font(ctx,11,true);const label=fit(ctx,r.label,left-7);
    text(ctx,label,left-7,y,'right',TEXT,11,true);
    const height=Math.min(20,rowH-10);
    if(Array.isArray(r.segments)){
      let start=0;
      r.segments.forEach((v,j)=>{if(v>0){ctx.fillStyle=COLORS[j%COLORS.length];ctx.fillRect(left+start/max*plot,y-height/2,Math.max(0,v/max*plot),height);start+=v;}});
    }else{
      ctx.fillStyle=COLORS[0];ctx.fillRect(left,y-height/2,Math.max(0,r.value/max*plot),height);
    }
    text(ctx,spec.format?spec.format(r.value):fNum(r.value,3),left+plot+7,y,'left',TEXT,11,true);
  });
}
function timeline(ctx,w,h,spec){
  const labels=spec.labels,series=spec.series,rawMax=spec.max||niceMax(Math.max(0,...series.flatMap(s=>s.values.filter(Number.isFinite)))),max=spec.integer?Math.ceil(rawMax):rawMax;
  const left=43,right=13,top=18,bottom=h-42,ph=bottom-top,pw=w-left-right;
  const y=v=>bottom-v/max*ph;
  const x=i=>labels.length===1?left+pw/2:left+i*pw/(labels.length-1);
  scaleTicks(max,4,spec.integer).forEach(t=>{const yy=y(t);line(ctx,left,yy,w-right,yy,GRID);text(ctx,fNum(t,spec.tickDecimals??2),left-6,yy,'right',MUTED,10);});
  const labelStep=Math.max(1,Math.ceil(labels.length/Math.max(2,Math.floor(pw/46))));
  if(spec.type==='columns'){
    const band=pw/Math.max(1,labels.length),bw=Math.min(34,band*.62);
    labels.forEach((l,i)=>{
      const xx=left+band*(i+.5),v=series[0].values[i];
      if(Number.isFinite(v)){ctx.fillStyle=COLORS[0];ctx.fillRect(xx-bw/2,y(v),bw,bottom-y(v));if(labels.length<=8)text(ctx,fNum(v,2),xx,Math.max(9,y(v)-9),'center',TEXT,10,true);}
      if(i%labelStep===0||i===labels.length-1)text(ctx,l,xx,bottom+17,'center',MUTED,10);
    });
  }else{
    series.forEach((s,j)=>{
      const color=COLORS[j%COLORS.length];let last=null;
      s.values.forEach((v,i)=>{
        if(!Number.isFinite(v)){last=null;return;}
        const xx=x(i),yy=y(v);if(last)line(ctx,last.x,last.y,xx,yy,color,2.4);dot(ctx,xx,yy,color,3.8);last={x:xx,y:yy};
      });
    });
    labels.forEach((l,i)=>{if(i%labelStep===0||i===labels.length-1)text(ctx,l,x(i),bottom+18,labels.length===1?'center':i===0?'left':i===labels.length-1?'right':'center',MUTED,10);});
  }
}
export function mountChart(canvas,spec){
  if(!canvas?.getContext||!spec)return ()=>{};
  let lastWidth=0,observer;
  const draw=()=>{
    const w=Math.max(230,Math.floor(canvas.parentElement?.clientWidth||canvas.clientWidth||340));
    if(w===lastWidth)return;lastWidth=w;
    const h=spec.type==='bars'?Math.max(115,(spec.rows?.length||1)*36+46):235;
    const dpr=Math.min(3,globalThis.devicePixelRatio||1);
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    const ctx=canvas.getContext('2d');if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    if(spec.type==='bars'&&spec.rows?.length)bars(ctx,w,h,spec);
    if((spec.type==='line'||spec.type==='columns')&&spec.labels?.length)timeline(ctx,w,h,spec);
  };
  draw();
  if(typeof ResizeObserver==='function'){observer=new ResizeObserver(draw);observer.observe(canvas.parentElement||canvas);}
  return ()=>observer?.disconnect();
}
