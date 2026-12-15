import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {GripVertical, ChevronUp, ChevronDown} from 'lucide-react';

type Entry = {id:string; key:string};
function reconcile(items:readonly string[], previous:Entry[]){
  const remaining=previous.slice();
  return items.map(id=>{
    const index=remaining.findIndex(item=>item.id===id);
    return index<0?{id,key:crypto.randomUUID()}:remaining.splice(index,1)[0];
  });
}
export function ReorderableList({items,onMove,labelFor,name,children,onRemove}:{
 items:readonly string[];onMove:(from:number,to:number)=>void;name:string;
 labelFor:(id:string)=>string;children:(id:string,index:number)=>ReactNode;onRemove:(index:number)=>void;
}){
  // The host may repeat a value. Carry an occurrence key through each accepted edit.
  const [entries,setEntries]=useState(()=>reconcile(items,[]));
  if(items.length!==entries.length||entries.some((entry,i)=>entry.id!==items[i]))setEntries(reconcile(items,entries));
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{from:number; pointer:number; start:number; y:number; frame:number; to:number} | null>(null);
  const [message,setMessage] = useState('');

  function move(from:number,to:number) {
    if (from === to || to < 0 || to >= items.length) return;
    const next = entries.slice();
    next.splice(to,0,...next.splice(from,1));
    setEntries(next);
    onMove(from,to);
    setMessage('Moved to position ' + (to + 1));
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLButtonElement>('.route-grip')[to]?.focus());
  }

  function finish(commit:boolean) {
    const current = drag.current;
    if (!current) return;
    cancelAnimationFrame(current.frame);
    drag.current = null;
    const ol = list.current;
    if (ol) {
      for (const row of Array.from(ol.children) as HTMLElement[]) {
        row.style.transform = '';
        row.classList.remove('lifted');
      }
    }
    if (commit) move(current.from,current.to);
  }

  useLayoutEffect(() => {
    const abort=()=>finish(false);
    window.addEventListener('blur',abort);
    return ()=>{window.removeEventListener('blur',abort);abort()};
  }, [items]);

  // Keep the DOM order stable under pointer capture. Move neighbours to
  // preview the insertion slot, persisting only on an intentional drop.
  function preview() {
    const d = drag.current, ol = list.current;
    if (!d || !ol) return;
    const panel = ol.parentElement!;
    const bounds = panel.getBoundingClientRect();
    const edge = d.y < bounds.top+42 ? -1 : d.y > bounds.bottom-42 ? 1 : 0;
    if (edge) panel.scrollTop += edge * 8;
    const height = ol.firstElementChild!.getBoundingClientRect().height;
    const delta = Math.min((ol.children.length-1-d.from)*height,
      Math.max(-d.from*height, d.y - ol.getBoundingClientRect().top - d.start));
    d.to = d.from + Math.round(delta/height);
    Array.from(ol.children).forEach((row:HTMLElement,i) => {
      const offset = i === d.from ? delta : i > d.from && i <= d.to ? -height :
        i < d.from && i >= d.to ? height : 0;
      row.style.transform = 'translateY('+offset+'px)';
    });
    if (edge) d.frame = requestAnimationFrame(preview);
  }

  return <>
    <ol ref={list} aria-label={name} className="route-list">
      {entries.map(({key,id},index)=>{
        const label=labelFor(id);
        return <li key={key}>
          <button type="button" className="route-grip" title="Drag or use ↑ ↓" aria-label={'Move '+label+' · '+(index+1)}
            onKeyDown={e=>{
              if(e.key==='Escape') finish(false);
              if(e.key==='ArrowUp'||e.key==='ArrowDown'){
                e.preventDefault(); finish(false); move(index,index+(e.key==='ArrowUp'?-1:1));
              }
            }}
            onPointerDown={e=>{
              if (!e.isPrimary || e.button !== 0 || drag.current) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current={from:index,to:index,pointer:e.pointerId,start:e.clientY-list.current!.getBoundingClientRect().top,
                y:e.clientY,frame:0};
              e.currentTarget.parentElement!.classList.add('lifted');
            }}
            onPointerMove={e=>{
              const d = drag.current;
              if(!d || d.pointer!==e.pointerId) return;
              d.y=e.clientY;
              cancelAnimationFrame(d.frame);
              preview();
            }}
            onPointerUp={e=>{if(drag.current?.pointer===e.pointerId) finish(true);}}
            onPointerCancel={()=>finish(false)} onLostPointerCapture={()=>finish(false)}>
            <GripVertical size={18}/>
          </button>
          {children(id,index)}
          <button type="button" disabled={!index} aria-label={'Raise '+label} onClick={()=>move(index,index-1)}><ChevronUp size={17}/></button>
          <button type="button" disabled={index===items.length-1} aria-label={'Lower '+label} onClick={()=>move(index,index+1)}><ChevronDown size={17}/></button>
          <button type="button" aria-label={'Remove '+label} onClick={()=>{
            setEntries(entries.filter(entry=>entry.key!==key));
            onRemove(index);
          }}>×</button>
        </li>;
      })}
    </ol>
    <span className="sr-only" role="status">{message}</span>
  </>;
}
