import {it,expect} from 'vitest';
import {guidedStep} from '../../utils/useSimulation';
import {EntityType} from '../../types';
const aircraft={id:'sim',label:'SIM',type:EntityType.OWNSHIP,position:{lat:0,lon:0},heading:0,turnRate:3,speed:120};
it('turns progressively or aligns immediately with the updated destination',()=>{
 const leg={destination:{lat:0,lon:1},tactical:false,arrive:()=>{}};
 expect(guidedStep(aircraft,leg,1).heading).toBe(3);
 leg.tactical=true;
 const east=guidedStep(aircraft,leg,1);
 expect(east.heading).toBeCloseTo(90);
 expect(east.position.lon).toBeGreaterThan(0);
 leg.destination={lat:1,lon:east.position.lon};
 expect(guidedStep(east,leg,1).heading).toBeCloseTo(0);
});
