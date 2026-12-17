import { useState, type ReactNode, type ComponentProps } from 'react';
import { QuickActionButton, SigmaButton, SigmaStatus, SigmaTextField, DataField } from '@flightworks/sigma-ui';
import { Menu, X } from 'lucide-react';

type KeyProps = ComponentProps<typeof QuickActionButton> & { format?: 'compact' | 'wide'; branch?: boolean };
export function TouchKey({format='compact',branch,className='',...props}:KeyProps) {
  return <QuickActionButton {...props} className={['touch-key',format,branch?'branch':'',className].join(' ')}/>;
}
export function CollapseKey({open,onToggle}:{open:boolean;onToggle:()=>void}) {
  return <TouchKey aria-label="Quick access" aria-expanded={open} label="" icon={open?X:Menu} active={open} onClick={onToggle}/>;
}
export function KeyGroup({direction='column',...props}:ComponentProps<'div'> & {direction?:'row'|'column'|'grid'}) {
  return <div role="group" data-direction={direction} {...props}/>;
}
export function useMenuPath() {
  const [path,setPath]=useState<string[]>([]);
  return {path, enter:(id:string)=>setPath(p=>[...p,id]), back:()=>setPath(p=>p.slice(0,-1)), reset:()=>setPath([])};
}

type Layout='inline'|'stacked';
const qualityLabels={valid:'',stale:'STALE',estimated:'ESTIMATED',invalid:'INVALID',unavailable:'NO DATA'};
export function Readout({quality='valid',layout='stacked',detail, ...props}:ComponentProps<typeof DataField>&{
  quality?:keyof typeof qualityLabels; layout?:Layout; detail?:string;
}) {
  const missing=quality==='unavailable'||quality==='invalid';
  return <div className={'readout '+layout} data-quality={quality}>
    <DataField {...props} value={missing?'—':quality==='estimated'?'≈ '+props.value:props.value}/>
    {(detail||qualityLabels[quality])&&<small>{[qualityLabels[quality],detail].filter(Boolean).join(' · ')}</small>}
  </div>;
}

export function InputField({unit,layout='stacked',applied,commit='explicit',onDraft,onCommit,...props}:
 Omit<ComponentProps<typeof SigmaTextField>,'onChange'|'value'>&{
  layout?:Layout;unit?:string;applied:string;value:string;commit?:'explicit'|'immediate';
  onDraft:(value:string)=>void;onCommit?:(value:string)=>void;
}) {
  const pending=applied!==props.value;
  return <div className={'edit-field '+layout}>
    <SigmaTextField {...props} label={[props.label,unit].filter(Boolean).join(' · ')}
      hint={props.disabled?'Locked':props.readOnly?'Read only':pending?'Pending · Current '+applied+' '+(unit??''):props.hint}
      onChange={event=>{
        const next=event.target.value;
        onDraft(next);
        if(commit==='immediate'&&event.target.validity.valid) onCommit?.(next);
      }}/>
  </div>;
}

export function Segments<T extends string>({label,options,value,onChange}:{
  label:string;options:readonly T[];value:T;onChange:(value:T)=>void;
}) {
  return <div className="segments" role="group" aria-label={label}>{options.map(option=>
    <SigmaButton key={option} aria-pressed={value===option} onClick={()=>onChange(option)}>{option}</SigmaButton>)}</div>;
}

export function Adjustment({label,value,min,max,step,onChange}:{
  label:string;value:number;min:number;max:number;step:number;onChange:(n:number)=>void;
}) {
  return <div className="adjust"><SigmaButton aria-label={'Decrease '+label} disabled={value<=min} onClick={()=>onChange(Math.max(min,value-step))}>−</SigmaButton>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>onChange(e.target.valueAsNumber)}/>
    <SigmaButton aria-label={'Increase '+label} disabled={value>=max} onClick={()=>onChange(Math.min(max,value+step))}>+</SigmaButton>
    <output>{value}</output></div>;
}

export type Execution='Requested'|'In progress'|'Applied'|'Failed'|'Unknown';
export function Feedback({state,children}:{state:Execution;children?:ReactNode}) {
  return <SigmaStatus level={state==='Failed'?'critical':state==='Unknown'?'warning':'information'}>
    {state==='In progress'&&<progress aria-label={state}/>} {state} {children}
  </SigmaStatus>;
}
