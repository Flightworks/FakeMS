import {useEffect,useState} from 'react';

export const devPairing = ['sigma-dev.flightworks.fr','localhost','127.0.0.1'].includes(location.hostname);
export function releaseToPeer(topic:'identity'|'geo'|'status'|'display'|'plots'|'proposal',payload:unknown) {
  window.dispatchEvent(new CustomEvent('sigma-pair-send',{detail:[topic,payload]}));
}

export function useDisplaySession() {
  const [code,setCode]=useState('');
  const [state,setState]=useState('');
  useEffect(()=>{
    if (!devPairing || !code) return;
    let closed=false;
    let stop:(()=>void)|undefined;
    const url='/pair.mjs';
    import(/* @vite-ignore */ url).then(module=>{
      if (!closed) stop=module.connect('map',code,setState);
    }).catch(()=>{if(!closed)setState('offline');});
    return ()=>{ closed=true; stop?.(); };
  },[code]);
  return {code,state,toggle:()=>{
    setState('');
    setCode(code?'':String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0'));
  }};
}

// A local-only presence signal distinguishes a direct peer from relayed frames.
export function useLocalPresence(enabled:boolean) {
  useEffect(()=>{
    if(!enabled || typeof BroadcastChannel==='undefined')return;
    const channel=new BroadcastChannel('sigma.bootstrap.local-presence.v1');
    const announce=()=>channel.postMessage('map');
    channel.onmessage=({data})=>{if(data==='query')announce();};
    announce();
    const timer=setInterval(announce,1000);
    return ()=>{clearInterval(timer);channel.close();};
  },[enabled]);
}
