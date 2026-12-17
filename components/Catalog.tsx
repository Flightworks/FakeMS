import {useEffect,useState} from 'react';
import {SigmaButton,SigmaPanel,SigmaSelect} from '@flightworks/sigma-ui';
import {Layers,Menu} from 'lucide-react';
import {Adjustment,Feedback,InputField,Readout,Segments,TouchKey,type Execution} from '../hmi/ui/Controls';
import {Toolbox} from '../hmi/ui/Toolbox';
import {Collection} from '../hmi/ui/Collection';

export default function Catalog(){
  const [page,show]=useState('Fields');
  const [level,setLevel]=useState(40);
  const [enabled,toggle]=useState(false);
  const [open,setOpen]=useState(false);
  const [value,setValue]=useState('2500');
  const [draft,setDraft]=useState(value);
  const [result,setResult]=useState<Execution>('Applied');
  const [outcome,setOutcome]=useState<Execution>('Applied');
  const [tick,advance]=useState(0);
  const [selected,select]=useState<string[]>([]);
  const [list,switchList]=useState(false);
  const [query,filter]=useState('');
  const pending=['Requested','In progress'].includes(result);
  const invalid=!draft.trim()||!Number.isFinite(+draft)||+draft<0;
  useEffect(()=>{
    const timer=setInterval(()=>advance(i=>i+1),900);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if(!pending)return;
    const timer=setTimeout(()=>{
      if(result==='Requested')setResult('In progress');
      else{
        setResult(outcome);
        if(outcome==='Applied')setValue(draft);
      }
    },750);
    return ()=>clearTimeout(timer);
  },[result,draft,outcome]);
  return <main className="full-panel catalog">
    <header className="flex-wrap">
      <h2>FakeMS · HMI catalogue</h2>
      <nav className="review-links" aria-label="Review"><a href="?symbols=catalog">Track symbols</a><a href="?nav=sim">Return to the map</a></nav>
    </header>
    <Segments label="Component family" options={['Fields','Controls','Collections']} value={page} onChange={show}/>
    {page==='Fields'&&<div className="examples">
      <SigmaPanel title="Data · ft">
        {(['valid','stale','estimated','unavailable','invalid'] as const).map((quality,index)=>
          <Readout key={quality} label="Altitude" unit="ft" quality={quality} value="2 500" detail={quality==='stale'?'12 s':undefined} layout={index?'inline':'stacked'}/>)}
      </SigmaPanel>
      <SigmaPanel title="Input · simulated response">
        <InputField label="Altitude" unit="ft" value={draft} applied={value} onDraft={setDraft} disabled={pending}
          error={invalid?'Enter a nonnegative number':undefined}/>
        <InputField label="Read only" layout="inline" unit="ft" readOnly applied={value} value={value} onDraft={()=>{}}/>
        <SigmaSelect label="Response" disabled={pending} value={outcome} onChange={e=>setOutcome(e.target.value as Execution)}>
          {['Applied','Failed','Unknown'].map(v=><option key={v}>{v}</option>)}
        </SigmaSelect>
        <div className="actions"><SigmaButton disabled={pending||invalid||value===draft} onClick={()=>setResult('Requested')}>Apply</SigmaButton>
        <SigmaButton disabled={pending} onClick={()=>setDraft(value)}>Cancel</SigmaButton></div>
        <Feedback state={result}>· Current {value} ft</Feedback>
      </SigmaPanel>
    </div>}
    {page==='Controls'&&<SigmaPanel title="Touch keys and adjustment">
      <div className="actions">
        <TouchKey label="TOOLS" icon={Menu} branch aria-expanded={open} onClick={()=>setOpen(!open)}/>
        <TouchKey label="LAYER" icon={Layers} active={enabled} aria-pressed={enabled} subLabel={enabled?'ON':'OFF'} onClick={()=>toggle(!enabled)}/>
        <TouchKey label="LOCKED" disabled onClick={()=>{}}/>
      </div>
      <details open><summary>Level · %</summary>
        <Adjustment label="Level" min={0} max={100} step={5} value={level} onChange={setLevel}/>
      </details>
      <p>Drag Tools by the header or use arrow keys. Tap outside to dismiss.</p>
    </SigmaPanel>}
    {open&&<Toolbox title="Tools" tapOut onClose={()=>setOpen(false)}><Readout label="Level" value={level} unit="%"/></Toolbox>}
    {page==='Collections'&&<SigmaPanel title="Live updates · tap a heading to sort">
      <SigmaButton aria-pressed={list} onClick={()=>switchList(!list)}>List view</SigmaButton>
      <InputField label="Filter" value={query} applied={query} onDraft={filter} commit="immediate"/>
      <Collection items={['Echo','Delta','Kilo','Mike','Tango'].map((id,i)=>({id,value:i===4?null:(tick+3*i)%9}))}
        mode="live" variant={list?'list':'table'} idOf={row=>row.id} columns={[{label:'Name',value:r=>r.id},{label:'Value',numeric:true,value:r=>r.value}]}
        filter={r=>r.id.toLowerCase().includes(query.toLowerCase())} detail={r=><Readout label="Sample" value={r.value??'—'} quality={r.value===null?'unavailable':'valid'}/>}
        selected={selected} onActivate={({id})=>select(selected.includes(id)?selected.filter(v=>v!==id):[...selected,id])}/>
    </SigmaPanel>}
  </main>;
}
