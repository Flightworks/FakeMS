import {useEffect,useRef,useState,type RefObject} from 'react';
import {listenForMeasurement} from './gesture';
import {formatMeasurement,layout,measure,separation,type Pair,type Point,type Geodesy} from './model';

type Props={
  viewport:RefObject<HTMLElement|null>;
  project:(x:number,y:number)=>{lat:number;lon:number}|undefined;
  geo:Geodesy;
  format?:typeof formatMeasurement;
  settings?:Parameters<typeof listenForMeasurement>[2];
};
export function Ruler({viewport,project,geo,format=formatMeasurement,settings}:Props){
  const [pair,setPair]=useState<Pair|null>(null);
  const current=useRef<Pair>(null);
  useEffect(()=>{
    let frame=0;
    function draw(){
      if(!current.current)return;
      setPair([...current.current]);
      frame=requestAnimationFrame(draw);
    }
    const dispose=listenForMeasurement(viewport.current,next=>{
      const active=!!current.current;
      current.current=next;
      if(!next){cancelAnimationFrame(frame);setPair(null)}
      else if(!active)draw();
    },settings);
    return ()=>{dispose();cancelAnimationFrame(frame);current.current=null};
  },[viewport,settings]);
  if(!pair||!viewport.current)return null;
  const [from,to]=pair.map(p=>project(p.x,p.y));
  const reading=from&&to&&measure(from,to,geo);
  if(!reading)return null;
  const bounds=viewport.current.getBoundingClientRect();
  const [a,b]=pair.map(p=>({x:p.x-bounds.left,y:p.y-bounds.top}));
  const {angle,flip,distance,bearings}=layout([a,b],bounds.width,bounds.height);
  const labels=format(reading,flip);
  const span=separation(a,b);
  const count=Math.max(1,Math.min(10,Math.floor(span/40)));
  const text=(p:Point,label:string,size:number)=><text transform={`translate(${p.x} ${p.y}) rotate(${angle})`}
    textAnchor="middle" dominantBaseline="central" strokeWidth="3" fontSize={size}>{label}</text>;
  return <svg className="map-ruler" aria-label="Map measurement" role="img" width="100%" height="100%">
    <g transform={`translate(${a.x} ${a.y}) rotate(${angle+(flip?180:0)})`}>
      {[true,false].map(halo=><path key={String(halo)} stroke={halo?'#07111d':'#fff'} strokeWidth={halo?3.5:1.5}
        d={'M0 0 H'+span+Array.from({length:count-1},(_,i)=>' M'+span*(i+1)/count+' -4 v8').join('')}/>)}
    </g>
    <circle cx={a.x} cy={a.y} r={4}/><circle cx={b.x} cy={b.y} r={4}/>
    {text(distance,labels.distance,18)}
    {text(bearings,labels.bearings,14)}
  </svg>;
}
