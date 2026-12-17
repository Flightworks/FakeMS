import {afterEach,describe,it,expect,vi} from 'vitest';
import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {Collection,compareValues} from '../../hmi/ui/Collection';
import {InputField,Readout} from '../../hmi/ui/Controls';
import {ReorderableList} from '../../hmi/ui/ReorderableList';

afterEach(cleanup);
describe('HMI contract',()=>{
 it('sorts typed values with stable ties and missing values last in both directions',()=>{
   for(const desc of [true,false]){
     const sorted=[null,2,10,undefined,NaN,0].sort((a,b)=>compareValues(a,b,desc));
     expect(sorted.slice(0,3)).toEqual(desc?[10,2,0]:[0,2,10]);
     expect(compareValues(7,7,desc)).toBe(0);
   }
 });
 it('keeps focus on the occurrence moved by keyboard, including repeated values',()=>{
   const move=vi.fn();
   render(<ReorderableList name="Sequence" items={['A','A']} onMove={move} onRemove={vi.fn()} labelFor={id=>id}>{id=>id}</ReorderableList>);
   const first=screen.getByLabelText('Move A · 1');
   fireEvent.keyDown(first,{key:'ArrowDown'});
   expect(move).toHaveBeenCalledWith(0,1);
   expect(screen.getByLabelText('Move A · 2')).toBe(first);
 });
 it('separates input draft from current value and never renders missing data as zero',()=>{
   const commit=vi.fn();
   render(<><Readout label="Speed" quality="unavailable" value={0} unit="kt"/>
     <InputField label="Level" applied="10" value="15" onDraft={vi.fn()} onCommit={commit}/></>);
   expect(screen.getByText('NO DATA')).toBeVisible();
   expect(screen.queryByText('0')).toBeNull();
   expect(screen.getByText(/Pending · Current 10/)).toBeVisible();
   fireEvent.change(screen.getByLabelText('Level'),{target:{value:'17'}});
   expect(commit).not.toHaveBeenCalled();
 });
 it('preserves selected identity through typed sort',()=>{
   render(<Collection items={[10,2]} idOf={String} selected={['10']} columns={[{label:'Value',value:r=>r}]}/>);
   fireEvent.click(screen.getByRole('button'));
   expect(screen.getAllByRole('cell').map(cell=>cell.textContent)).toEqual(['2','10']);
   expect(screen.getByText('10').closest('tbody')).toHaveAttribute('data-selected','true');
 });
});
