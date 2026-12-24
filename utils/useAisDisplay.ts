import {useEffect,useRef,useState} from 'react';
import type {SurfaceTrack} from './surfaceTracks';

// Separate opt-in display link. Never enter the paired relay or simulation bus.
export function useAisDisplay(tracks:SurfaceTrack[], lost:boolean, locate:(id:string)=>void) {
  const [shared,setShared]=useState(false);
  const [notes,setNotes]=useState(new Map<string,string>());
  const latest=useRef({tracks,lost,notes,locate});
  latest.current={tracks,lost,notes,locate};
  function annotate(id:string,note:string,expected:string) {
    setNotes(prev=>(prev.get(id)??'')===expected ? new Map(prev).set(id,note) : prev);
  }
  useEffect(()=>{
    if (!shared || !window.BroadcastChannel) return;
    const channel=new BroadcastChannel('fakems.ais-display.v1');
    const session=crypto.randomUUID();
    function send() {
      const {tracks,lost,notes}=latest.current;
      const rows=tracks.map(t=>({id:t.id,label:t.label,position:t.position,source:t.metadata?.source,
        mmsi:t.trackNumber,observed:Date.parse(t.observedAt!),note:notes.get(t.id)??''}));
      channel.postMessage({kind:'display',session,time:Date.now(),lost,rows});
    }
    channel.onmessage=({data})=>{
      if (data?.session!==session || !Number.isFinite(data.time) || Math.abs(Date.now()-data.time)>4500
        || !latest.current.tracks.some(t=>t.id===data.id && t.metadata?.source===data.source)) return;
      if (data.kind==='locate') latest.current.locate(data.id);
      if (data.kind==='note' && typeof data.note==='string' && data.note.length<=100)
        annotate(data.id,data.note,data.expected);
    };
    send();
    const timer=setInterval(send,1000);
    return ()=>{clearInterval(timer);channel.postMessage({kind:'stop',session});channel.close();};
  },[shared]);
  return {shared,setShared,notes,annotate};
}
