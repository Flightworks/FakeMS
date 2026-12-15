import {moved,separation,type Point,type Pair} from './model';

export function listenForMeasurement(surface:HTMLElement,update:(pair:Pair|null)=>void,
  {delay=450,tolerance=10,gap=250}={}){
  const contacts=new Map<number,Point>();
  let phase:'idle'|'candidate'|'navigation'|'measure'|'ending'='idle';
  let firstTime=0;
  let start:Pair;
  let timer:number;
  const pair=()=>Array.from(contacts.values()) as Pair;
  const point=(e:PointerEvent)=>({x:e.clientX,y:e.clientY});
  function stop(){
    clearTimeout(timer);
    if(phase==='measure')update(null);
    phase=contacts.size?'ending':'idle';
  }
  function down(e:PointerEvent){
    if(e.pointerType!=='touch')return;
    const target=e.target;
    const eligible=target instanceof Element&&surface.contains(target)&&target.closest('.leaflet-container')&&
      !target.closest('button,a,input,select,.leaflet-marker-icon,[role=dialog]')&&
      surface.dataset.placing!=='true'&&!document.querySelector('.sigma-pie-menu');
    contacts.set(e.pointerId,point(e));
    if(!eligible||contacts.size>2){stop();return}
    if(phase!=='idle')return;
    if(contacts.size===1){firstTime=e.timeStamp;return}
    if(e.timeStamp-firstTime>gap){phase='navigation';return}
    start=pair();
    phase='candidate';
    timer=window.setTimeout(()=>{
      if(phase!=='candidate')return;
      phase='measure';
      update(pair());
    },delay);
  }
  function move(e:PointerEvent){
    const previous=contacts.get(e.pointerId);
    if(!previous)return;
    const next=point(e);
    if(phase==='idle'){
      if(separation(previous,next)>tolerance)phase='navigation';
      else return;
    }
    contacts.set(e.pointerId,next);
    if(phase==='candidate'&&moved(start,pair(),tolerance)){
      clearTimeout(timer);
      phase='navigation';
    }
    if(phase==='measure')update(pair());
  }
  function end(e:PointerEvent){
    if(contacts.delete(e.pointerId))stop();
  }
  function interrupt(){contacts.clear();stop()}
  // Leaflet registers document touchmove at the second touchstart. Allow
  // start/end through for its normal setup and teardown. Suppress jitter
  // before the decision, then let a real pinch use the original two points.
  function touch(e:TouchEvent){
    if((phase==='measure'||phase==='candidate'||phase==='ending')&&e.touches.length>=2&&
       e.target instanceof Node&&surface.contains(e.target)){
      if(e.cancelable)e.preventDefault();
      e.stopPropagation();
    }
  }
  const controller=new AbortController();
  const options={capture:true,signal:controller.signal};
  window.addEventListener('pointerdown',down,options);
  window.addEventListener('pointermove',move,options);
  window.addEventListener('pointerup',end,options);
  window.addEventListener('pointercancel',end,options);
  window.addEventListener('lostpointercapture',end,options);
  window.addEventListener('touchmove',touch,{...options,passive:false});
  window.addEventListener('blur',interrupt,options);
  window.addEventListener('pagehide',interrupt,options);
  document.addEventListener('visibilitychange',interrupt,options);
  return ()=>{clearTimeout(timer);controller.abort()};
}
