import {SigmaPanel,SigmaButton} from '@flightworks/sigma-ui';
import {X} from 'lucide-react';
import type {ReactNode,ComponentProps} from 'react';

export function Workspace({split,full,className,...props}:ComponentProps<'div'>&{split:boolean;full:boolean}){
  return <div {...props} className={'workspace '+className} data-split={split} data-full={full}/>;
}

export function ControlPanel({title,children,onClose,className='',actions,closeLabel='Close'}:{
  title:string;children:ReactNode;onClose:()=>void;className?:string;actions?:ReactNode;closeLabel?:string;
}){
  return <SigmaPanel title={title} className={'tcp '+className}>
    <div className="tcp-close">{actions}
      <SigmaButton aria-label={closeLabel} onClick={onClose}><X size={18}/></SigmaButton>
    </div>
    {children}
  </SigmaPanel>;
}

export function InfoBox({className,name,children,onInspect}:{
  className:string;name:string;children:ReactNode;onInspect?:()=>void;
}){
  const props={className:'flight-box '+className,'aria-label':name,children};
  return onInspect?<button type="button" onClick={onInspect} {...props}/>:<section {...props}/>;
}
