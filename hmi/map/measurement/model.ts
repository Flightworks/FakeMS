export type Point={x:number;y:number};
export type Pair=[Point,Point];
type Position={lat:number;lon:number};
type Inverse=(lat1:number,lon1:number,lat2:number,lon2:number)=>number;
export type Geodesy={distance:Inverse;bearing:Inverse};
export type Measurement={meters:number;outbound:number|null;inbound:number|null};

export function measure(a:Position,b:Position,geo:Geodesy):Measurement|null {
  if(![a.lat,a.lon,b.lat,b.lon].every(Number.isFinite)||Math.max(Math.abs(a.lat),Math.abs(b.lat))>90)return null;
  const meters=geo.distance(a.lat,a.lon,b.lat,b.lon);
  if(!Number.isFinite(meters))return null;
  const antipodal=Math.abs(a.lat+b.lat)<1e-10&&Math.abs(Math.abs(a.lon-b.lon)-180)<1e-10;
  if(meters<0.001||antipodal)return {meters,outbound:null,inbound:null};
  return {meters,outbound:geo.bearing(a.lat,a.lon,b.lat,b.lon),inbound:geo.bearing(b.lat,b.lon,a.lat,a.lon)};
}
const degrees=(n:number|null)=>n===null||!Number.isFinite(n)?'—':String(Math.round(n)%360).padStart(3,'0')+'°T';
export function formatMeasurement({meters,outbound,inbound}:Measurement,flip:boolean){
  const nm=meters/1852;
  const [right,left]=flip?[inbound,outbound]:[outbound,inbound];
  return {distance:(nm>0&&nm<.005?'<0.01':nm.toFixed(nm<1?2:1))+' NM',
    bearings:degrees(right)+' → / ← '+degrees(left)};
}
export const separation=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
export function moved([a,b]:Pair,[c,d]:Pair,tolerance:number){
  return Math.max(separation(a,c),separation(b,d),Math.abs(separation(a,b)-separation(c,d)))>tolerance;
}

// Find the nearest clear label position, retaining the axis and keeping both
// text bounds inside the actual clipped pane, even for short vertical spans.
export function layout([a,b]:Pair,w:number,h:number){
  const flip=b.x<a.x;
  const direction=flip?-1:1;
  const angle=Math.atan2(direction*(b.y-a.y),direction*(b.x-a.x));
  const ux=Math.cos(angle),uy=Math.sin(angle);
  const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const axes=(p:Point)=>({u:p.x*ux+p.y*uy,v:p.y*ux-p.x*uy});
  const taken:{u:number;v:number;half:number}[]=[];
  function label(side:number,half:number){
    const dx=Math.abs(ux)*half+Math.abs(uy)*13+4;
    const dy=Math.abs(uy)*half+Math.abs(ux)*13+4;
    let best=mid,score=Infinity;
    for(const offset of [22,44,68,94,120,152,188]){
      for(const sign of [side,-side]){
        const v=offset*sign;
        const x=Math.max(dx,Math.min(w-dx,mid.x-v*uy));
        const y=Math.max(dy,Math.min(h-dy,mid.y+v*ux));
        const local=axes({x,y});
        const clash=taken.some(t=>Math.abs(t.v-local.v)<27&&Math.abs(t.u-local.u)<t.half+half);
        const covered=[a,b].some(p=>Math.abs(axes(p).u-local.u)<half+30&&Math.abs(axes(p).v-local.v)<42);
        const cross=Math.abs(local.v-axes(mid).v)<16;
        const cost=separation({x,y},mid)+(sign===side?0:30)+(covered?500:0)+(cross?400:0)+(clash?1000:0);
        if(cost<score){score=cost;best={x,y}}
      }
    }
    taken.push({...axes(best),half});
    return best;
  }
  return {angle:angle*180/Math.PI,flip,distance:label(-1,64),bearings:label(1,88)};
}
