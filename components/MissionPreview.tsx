import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SigmaButton, SigmaTextField } from '@flightworks/sigma-ui';
import { FlaskConical } from 'lucide-react';

// Fields are deliberately local to the dialog. No operational defaults or synthetic results.
const screens = {
  mission: ['Mission planning', 'Assign task', ['Objective', 'Phase', 'Task']],
  compare: ['Compare plans', 'Compare', ['Reference route', 'Alternative route'], ['Distance Δ · NM', 'Duration Δ · min']],
  alerts: ['Alert centre', 'Acknowledge', [], ['Source', 'Priority', 'Time · UTC', 'Acknowledgement']],
  endurance: ['Endurance', 'Calculate', ['Fuel · kg', 'Reserve · kg', 'Flow · kg/h'], ['Remaining · h:min']],
  progress: ['Route progress', 'Calculate', [], ['Cross-track · NM', 'ETA · UTC', 'ETE · min']],
  insert: ['Insert waypoint', 'Insert on leg', ['Waypoint name', 'Latitude · °', 'Longitude · °']],
  history: ['Track history', 'Show trail', ['History · min'], ['First fix · UTC', 'Last fix · UTC']],
  motion: ['Relative motion', 'Calculate', [], ['CPA · NM', 'TCPA · min', 'Relative course · °T', 'Relative speed · kt']],
  associate: ['Track association', 'Associate', ['Other observation ID'], ['Source', 'Observation time · UTC']],
  line: ['Draw line', 'Create line', ['Name', 'End latitude · °', 'End longitude · °']],
  circle: ['Draw circle', 'Create circle', ['Name', 'Radius · NM']],
  area: ['Mission area', 'Save boundary', ['Area name', 'Vertices · lat/lon °'], ['Area · NM²', 'Perimeter · NM']],
  search: ['Search pattern', 'Generate route', ['Pattern', 'Spacing · NM', 'Orientation · °T'], ['Coverage · %', 'Duration · min']],
  measure: ['Measure from here', 'Measure', ['End latitude · °', 'End longitude · °'], ['Distance · NM', 'Bearing · °T']],
  appearance: ['Object display', 'Apply', ['Label', 'Colour']],
} as const;

export type PreviewKey = keyof typeof screens;
type OpenPreview = (key: PreviewKey, subject?: string) => void;
const PreviewContext = createContext<OpenPreview | null>(null);
export function usePreview() {
  const open = useContext(PreviewContext);
  if (!open) throw new Error('Missing MissionPreviews');
  return open;
}

export function PreviewButton({ screen, subject }: { screen: PreviewKey; subject?: string }) {
  const open = usePreview();
  return <SigmaButton onClick={() => open(screen, subject)}>
    <FlaskConical size={16}/>{screens[screen][0]} · Preview
  </SigmaButton>;
}

export function MissionPreviews({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<{ key: PreviewKey; subject?: string }>();
  return <PreviewContext.Provider value={(key, subject) => setCurrent({ key, subject })}>
    {children}
    {current && <PreviewDialog subject={current.subject} screen={current.key} onClose={() => setCurrent(undefined)} />}
  </PreviewContext.Provider>;
}

function PreviewDialog({ screen, subject, onClose }: { screen: PreviewKey; subject?: string; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const [title, action, inputs, outputs] = screens[screen];
  return <dialog ref={ref} aria-labelledby="preview-title" aria-describedby="preview-note"
    onCancel={onClose} onKeyDown={event => event.stopPropagation()} className="mission-preview">
    <header className="flex items-center justify-between gap-2">
      <div><span className="mission-kicker">Interface preview</span>
        <h2 id="preview-title" className="text-xl font-semibold">{title}</h2></div>
      <SigmaButton onClick={onClose}>Close</SigmaButton>
    </header>
    {subject && <div className="mt-2 font-mono text-cyan-200 break-words">{subject}</div>}
    <p id="preview-note" className="my-4 text-sm text-amber-200">Service unavailable. Entries are discarded on close.</p>
    <div className="grid gap-3">
      {inputs.map(label => <SigmaTextField key={label} label={label} autoComplete="off" />)}
      {outputs?.map(label => <div className="flex justify-between border-b border-slate-600 pb-2" key={label}>
        {label}<span aria-label="Unavailable">—</span>
      </div>)}
      <SigmaButton disabled>{action}</SigmaButton>
    </div>
  </dialog>;
}
