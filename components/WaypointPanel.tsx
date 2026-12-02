import { useState, type FormEvent } from 'react';
import { SigmaButton, SigmaPanel, SigmaStatus, SigmaTextField } from '@flightworks/sigma-ui';
import type { Position } from '../types';
import { MAX_WAYPOINT_LABEL_LENGTH, parseWaypointPosition, type DisplayWaypoint } from '../utils/waypoints';

interface WaypointPanelProps {
  waypoint: DisplayWaypoint;
  moving: boolean;
  onMove: () => void;
  onCancelMove: () => void;
  onClose: () => void;
  onSave: (label: string, position: Position) => void;
  onDelete: () => void;
}

export function WaypointPanel({ waypoint, moving, onMove, onCancelMove, onClose, onSave, onDelete }: WaypointPanelProps) {
  const [mode, setMode] = useState<'details' | 'edit' | 'delete'>('details');
  const editable = waypoint.provenance === 'local';

  if (moving) {
    return (
      <SigmaPanel title={`Move ${waypoint.label}`} className="map-inspector">
        <SigmaStatus>Tap an empty spot on the map to move this waypoint.</SigmaStatus>
        <SigmaButton className="mt-2" onClick={onCancelMove}>Cancel move</SigmaButton>
      </SigmaPanel>
    );
  }

  return (
    <SigmaPanel title={waypoint.label} className="map-inspector">
      <p className="mb-2 text-sm text-slate-300">{editable ? 'Local waypoint' : 'Received waypoint · Read only'}</p>
      {mode === 'edit' ? (
        <WaypointForm waypoint={waypoint} onCancel={() => setMode('details')} onSave={(label, position) => {
          onSave(label, position);
          setMode('details');
        }} />
      ) : (
        <>
          <dl className="mb-3 grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-slate-300">Latitude</dt><dd className="font-mono">{waypoint.position.lat.toFixed(5)}°</dd></div>
            <div><dt className="text-slate-300">Longitude</dt><dd className="font-mono">{waypoint.position.lon.toFixed(5)}°</dd></div>
          </dl>
          {mode === 'delete' ? (
            <>
              <SigmaStatus level="warning">Delete this local waypoint?</SigmaStatus>
              <div className="mt-2 flex flex-wrap gap-2">
                <SigmaButton onClick={() => setMode('details')}>Cancel</SigmaButton>
                <SigmaButton tone="danger" onClick={onDelete}>Delete waypoint</SigmaButton>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              {editable && (
                <>
                  <SigmaButton tone="primary" onClick={() => setMode('edit')}>Edit</SigmaButton>
                  <SigmaButton onClick={onMove}>Move</SigmaButton>
                  <SigmaButton tone="danger" onClick={() => setMode('delete')}>Delete</SigmaButton>
                </>
              )}
              <SigmaButton onClick={onClose}>Close</SigmaButton>
            </div>
          )}
        </>
      )}
    </SigmaPanel>
  );
}

function WaypointForm({ waypoint, onSave, onCancel }: Pick<WaypointPanelProps, 'waypoint' | 'onSave'> & { onCancel: () => void }) {
  const decimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 17 });
  const [label, setLabel] = useState(waypoint.label);
  const [latitude, setLatitude] = useState(() => decimal.format(waypoint.position.lat));
  const [longitude, setLongitude] = useState(() => decimal.format(waypoint.position.lon));
  const [submitted, setSubmitted] = useState(false);
  const position = parseWaypointPosition(latitude, longitude);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (label.trim() && position) onSave(label.trim(), position);
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <SigmaTextField label="Name" value={label} autoFocus maxLength={MAX_WAYPOINT_LABEL_LENGTH}
        error={submitted && !label.trim() ? 'Enter a name.' : undefined} onChange={event => setLabel(event.target.value)} />
      <div className="grid grid-cols-2 gap-2">
        <SigmaTextField label="Latitude (°)" inputMode="decimal" value={latitude} onChange={event => setLatitude(event.target.value)} />
        <SigmaTextField label="Longitude (°)" inputMode="decimal" value={longitude} onChange={event => setLongitude(event.target.value)} />
      </div>
      {submitted && !position && <SigmaStatus level="critical">Enter decimal degrees. Latitude must be within ±90° and longitude within ±180°.</SigmaStatus>}
      <div className="flex flex-wrap gap-2">
        <SigmaButton tone="primary" type="submit">Save waypoint</SigmaButton>
        <SigmaButton onClick={onCancel}>Cancel</SigmaButton>
      </div>
    </form>
  );
}
