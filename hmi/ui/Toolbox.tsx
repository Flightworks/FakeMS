import {useLayoutEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {SigmaButton} from '@flightworks/sigma-ui';
import {GripHorizontal,X} from 'lucide-react';

export function Toolbox({title,onClose,children,tapOut=false,closeLabel='Close',name=title}:{
  title:string;onClose:()=>void;children:ReactNode;tapOut?:boolean;closeLabel?:string;name?:string;
}) {
  const box=useRef<HTMLElement>(null);
  const drag=useRef<{id:number;x:number;y:number;left:number;top:number}>(null);
  function place(left:number,top:number) {
    const node=box.current!;
    node.style.left=Math.max(0,Math.min(innerWidth-node.offsetWidth,left))+'px';
    node.style.top=Math.max(0,Math.min(innerHeight-node.offsetHeight,top))+'px';
  }
  useLayoutEffect(()=>{
    const node=box.current!;
    const opener=document.activeElement;
    const clamp=()=>place(node.offsetLeft,node.offsetTop);
    const observer=new ResizeObserver(clamp);
    observer.observe(node);
    window.addEventListener('resize',clamp);
    return ()=>{
      observer.disconnect();
      window.removeEventListener('resize',clamp);
      if(node.contains(document.activeElement)&&opener instanceof HTMLElement) opener.focus({preventScroll:true});
    };
  },[]);
  function cancel(){
    const d=drag.current;
    if(d)place(d.left,d.top);
    drag.current=null;
  }
  useLayoutEffect(()=>{
    window.addEventListener('blur',cancel);
    return ()=>window.removeEventListener('blur',cancel);
  },[]);
  return createPortal(<>
    {tapOut&&<div className="tap-out" onClick={onClose}/>}
    <section ref={box} aria-label={name} className="sigma-panel map-inspector toolbox">
      <header>
        <h2 tabIndex={0} aria-label={title} title="Drag or use arrow keys"
          onKeyDown={e=>{
            if(e.key==='Escape'&&drag.current){e.stopPropagation();cancel();return;}
            if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
            e.preventDefault();
            const node=box.current!;
            place(node.offsetLeft+(e.key==='ArrowRight'?12:e.key==='ArrowLeft'?-12:0),
              node.offsetTop+(e.key==='ArrowDown'?12:e.key==='ArrowUp'?-12:0));
          }}
          onPointerDown={e=>{
            if(!e.isPrimary||e.button!==0||drag.current)return;
            const node=box.current!;
            drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:node.offsetLeft,top:node.offsetTop};
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={e=>{
            const d=drag.current;
            if(d?.id===e.pointerId)place(d.left+e.clientX-d.x,d.top+e.clientY-d.y);
          }}
          onPointerUp={e=>{if(drag.current?.id===e.pointerId)drag.current=null;}}
          onPointerCancel={cancel} onLostPointerCapture={cancel}>
          <GripHorizontal size={18}/>{title}
        </h2>
        <SigmaButton aria-label={closeLabel} onClick={onClose}><X size={18}/></SigmaButton>
      </header>
      <div className="tool-content">{children}</div>
    </section>
  </>,document.body);
}
