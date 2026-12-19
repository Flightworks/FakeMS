import { generateTrackSymbol, trackSymbolCatalog, type SymbolGroup, type TrackSymbolModel } from '../utils/trackSymbol';
import { TrackSymbolMark } from './TrackSymbolMark';

/** Include the speed line and the labels so a long line stays inside the card. */
function previewViewBox(model: TrackSymbolModel) {
  const xs = [0, 48, 108];
  const ys = [0, 48];
  if (model.vector) {
    xs.push(model.vector.x1, model.vector.x2);
    ys.push(model.vector.y1, model.vector.y2);
  }
  const minX = Math.min(...xs) - 8;
  const minY = Math.min(...ys) - 8;
  const maxX = Math.max(...xs) + 8;
  const maxY = Math.max(...ys) + 10;
  return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;
}

const sections: { id: SymbolGroup; title: string; intro: string }[] = [
  {
    id: 'map',
    title: 'On the map',
    intro: 'Open ?nav=sim&tracks=fixtures and turn on AIS. The four fictional contacts use the first four squares. Radar, selection, RX, missing speed and crowded labels use the same generator.',
  },
  {
    id: 'guard',
    title: 'When the data is missing or not recognized',
    intro: 'These pictures refuse a confident shape. A dashed circle is not a sea contact. A missing line means the direction or the live motion is not known. Confidence is never written on the symbol.',
  },
  {
    id: 'review',
    title: 'Frames to judge',
    intro: 'Friend, air and ground are not used by the current AIS contacts. The red aircraft already on the map keep their older diamond. Nothing here is a standard symbol.',
  },
];

export default function TrackSymbolPreview() {
  return (
    <main className="h-dvh overflow-auto touch-pan-y bg-[#020617] px-4 py-6 text-slate-100">
      <header className="mx-auto max-w-5xl">
        <p className="text-xs uppercase tracking-widest text-slate-400">FakeMS · synthetic data only</p>
        <h1 className="mt-1 text-2xl font-semibold">Track symbols</h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-300">
          Each card shows the whole symbol, including the speed line. On the map the marker stays 48 CSS px and the line can extend past it.
          Colors, letters and the speed line for the AIS squares are the existing experiment.
          APP-6, OMS, UCI and CAL conformity are unestablished.
        </p>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">
          Ownship, waypoints, bases and the red aircraft diamonds are unchanged. Real AIS stays off.
        </p>
        <nav className="review-links" aria-label="Review">
          <a href="?hmi=catalog">HMI catalogue</a>
          <a href="?nav=sim">Return to the map</a>
        </nav>
      </header>
      {sections.map(section => (
        <section key={section.id} className="mx-auto mt-8 max-w-5xl" aria-labelledby={`symbols-${section.id}`}>
          <h2 id={`symbols-${section.id}`} className="text-lg font-semibold">{section.title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-300">{section.intro}</p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {trackSymbolCatalog.filter(example => example.group === section.id).map(example => {
              const model = generateTrackSymbol(example.input);
              return (
              <article key={example.id} className="rounded-lg border border-slate-700 bg-[#0c1924] p-3">
                <h3 className="text-sm font-semibold">{example.title}</h3>
                <div className="my-3 h-40 w-full">
                  <TrackSymbolMark model={model} viewBox={previewViewBox(model)} />
                </div>
                <p className="text-sm leading-snug text-slate-300">{example.look}</p>
              </article>
              );
            })}
          </div>
        </section>
      ))}
      <footer className="mx-auto mt-8 max-w-5xl pb-8 text-sm leading-relaxed text-slate-400">
        <p>
          Try the contacts on the map with <span className="font-mono text-slate-200">?nav=sim</span>, then AIS.
          A denser set is <span className="font-mono text-slate-200">?nav=sim&amp;tracks=dense</span>.
          The drawing model is separate from the map so it can later move into sigma-map. This page does not change Sigma.
        </p>
      </footer>
    </main>
  );
}
