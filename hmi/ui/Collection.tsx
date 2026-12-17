import {useEffect,useRef,useState,type ReactNode} from 'react';

type Value=number|string|null|undefined;
export type Column<T>={label:string;value:(row:T)=>Value;numeric?:boolean;render?:(row:T)=>ReactNode};
export function compareValues(a:Value,b:Value,descending:boolean) {
  const absent=(v:Value)=>v==null||v===''||typeof v==='number'&&!Number.isFinite(v);
  if(absent(a)||absent(b))return Number(absent(a))-Number(absent(b));
  const order=typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b));
  return descending&&order?-order:order;
}

export function Collection<T>({items,columns,idOf,mode='static',variant='table',filter,onActivate,selected=[],detail,status,hold=true}:{
  items:readonly T[];columns:Column<T>[];idOf:(item:T)=>string;mode?:'live'|'static'|'manual';
  variant?:'table'|'list';filter?:(item:T)=>boolean;onActivate?:(item:T)=>void;
  selected?:readonly string[];detail?:(item:T)=>ReactNode;status?:string;hold?:boolean;
}){
  const [sort,setSort]=useState<{index:number;desc:boolean;ids:string[]}>();
  const [frozen,freeze]=useState<string[]>();
  const [expanded,expand]=useState<string>();
  const contact=useRef<number>(null);
  const rows=filter?items.filter(filter):items;
  const byId=new Map(rows.map(row=>[idOf(row),row]));
  function sorted(index:number,desc:boolean){
    const value=columns[index].value;
    return rows.slice().sort((a,b)=>compareValues(value(a),value(b),desc)).map(idOf);
  }
  const ids=frozen??(!sort||mode==='manual'?rows.map(idOf):mode==='live'?sorted(sort.index,sort.desc):
    [...sort.ids.filter(id=>byId.has(id)),...rows.map(idOf).filter(id=>!sort.ids.includes(id))]);
  useEffect(()=>{
    // Hold through the compatibility click. A removed row keeps its slot but cannot fire.
    let timer:number;
    function release(event:PointerEvent){
      if(contact.current!==event.pointerId)return;
      contact.current=null;
      clearTimeout(timer);
      timer=window.setTimeout(()=>{if(contact.current===null)freeze(undefined)},150);
    }
    function cancel(){contact.current=null;freeze(undefined)}
    window.addEventListener('pointerup',release,true);
    window.addEventListener('pointercancel',release,true);
    window.addEventListener('blur',cancel);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('pointerup',release,true);
      window.removeEventListener('pointercancel',release,true);
      window.removeEventListener('blur',cancel);
    };
  },[]);
  return <div className={'collection '+variant} onPointerDownCapture={e=>{
    if(hold&&e.isPrimary){contact.current=e.pointerId;freeze(ids)}
  }}>
    {status&&<p role="status">{status}</p>}
    {!ids.length&&!status&&<p>No items</p>}
    {frozen&&mode==='live'&&<small className="hold">Order held</small>}
    <table><thead><tr>{columns.map(({label},index)=>
      <th key={label} aria-sort={sort?.index===index?(sort.desc?'descending':'ascending'):'none'}>
        {mode==='manual'?label:<button type="button" onClick={()=>{
          const desc=sort?.index===index&&!sort.desc;
          setSort({index,desc,ids:sorted(index,desc)});
        }}>{label} {sort?.index===index?(sort.desc?'↓':'↑'):'↕'}</button>}</th>)}
      {detail&&<th>Details</th>}</tr></thead>
      {ids.map(id=>{
        const item=byId.get(id);
        return <tbody key={id} data-selected={selected.includes(id)} data-expanded={expanded===id}>
          {item===undefined?<tr aria-disabled="true"><td colSpan={columns.length+Number(!!detail)}>Unavailable</td></tr>:
          <>
            <tr>{columns.map(({label,numeric,render,value},i)=>{
              const content=render?render(item):value(item)??'—';
              return <td key={label} className={numeric?'numeric':''}>
                {i===0&&onActivate?<button type="button" onClick={()=>onActivate(item)}>{content}</button>:content}
              </td>;
            })}
            {detail&&<td><button type="button" aria-expanded={expanded===id} aria-label={'Details '+columns[0].value(item)}
              onClick={()=>expand(expanded===id?undefined:id)}>{expanded===id?'−':'+'}</button></td>}</tr>
            {expanded===id&&detail&&<tr><td colSpan={columns.length+1}>{detail(item)}</td></tr>}
          </>}
        </tbody>;
      })}
    </table>
  </div>;
}
