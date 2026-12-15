import {describe,it,expect} from 'vitest';
import {layout,formatMeasurement,measure,moved,type Pair} from '../../hmi/map/measurement/model';
import {distanceBetween,bearingBetween} from '../../utils/geo';

const geo={distance:distanceBetween,bearing:bearingBetween};
describe('spherical inverse and screen layout',()=>{
  it('uses the equatorial radius, short antimeridian arc and independent true bearings',()=>{
    const result=measure({lat:0,lon:179.5},{lat:0,lon:-179.5},geo)!;
    expect(result.meters).toBeCloseTo(111319.490793,4);
    expect(result.outbound).toBeCloseTo(90,6);
    expect(result.inbound).toBeCloseTo(270,6);
    const polar=measure({lat:60,lon:0},{lat:60,lon:90},geo)!;
    expect(polar.outbound).toBeCloseTo(49.106605,5);
    expect(polar.inbound).toBeCloseTo(310.893395,5);
    expect(formatMeasurement(polar,true).bearings).toBe('311°T → / ← 049°T');
  });
  it('never promotes an undefined bearing to north',()=>{
    const same={lat:1,lon:2};
    expect(measure(same,same,geo)?.outbound).toBeNull();
    expect(measure({lat:0,lon:0},{lat:0,lon:180},geo)?.inbound).toBeNull();
    expect(measure({lat:NaN,lon:0},same,geo)).toBeNull();
  });
  it('distinguishes finger drift, pan and pinch before activation',()=>{
    const start:Pair=[{x:0,y:0},{x:100,y:0}];
    expect(moved(start,[{x:4,y:2},{x:101,y:2}],10)).toBe(false);
    expect(moved(start,[{x:15,y:0},{x:115,y:0}],10)).toBe(true);
    expect(moved(start,[{x:-6,y:0},{x:106,y:0}],10)).toBe(true);
  });
  it('keeps reversed, vertical, short and edge labels upright and apart',()=>{
    for(const pair of [
      [{x:385,y:0},{x:295,y:0}],[{x:0,y:5},{x:1,y:13}],
      [{x:389,y:811},{x:389,y:20}],[{x:180,y:400},{x:180,y:400}]
    ] as Pair[]){
      const {distance,bearings,angle}=layout(pair,390,844);
      expect(Math.abs(angle)).toBeLessThanOrEqual(90);
      expect(Math.hypot(distance.x-bearings.x,distance.y-bearings.y)).toBeGreaterThan(26);
      for(const {x,y} of [distance,bearings]){
        expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(390);
        expect(y).toBeGreaterThan(0);expect(y).toBeLessThan(844);
      }
    }
  });
});
