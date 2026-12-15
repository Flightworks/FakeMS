import { InputField } from '../hmi/ui/Controls';
import { Toolbox } from '../hmi/ui/Toolbox';
import { useState, type FormEvent } from 'react';
import { SigmaButton, SigmaStatus } from '@flightworks/sigma-ui';
import type { Position } from '../types';
import { MAX_WAYPOINT_LABEL_LENGTH, parseWaypointPosition, type DisplayWaypoint, type WaypointAction } from '../utils/waypoints';
import { PositionFields } from './InfoPanels';

interface WaypointPanelProps {
  waypoint: DisplayWaypoint;
  mode: WaypointAction;
  onModeChange: (mode: WaypointAction) => void;
  onClose: () => void;
  onSave: (label: string, position: Position) => void | boolean;
  onDelete: () => void;
  onAddStop?: () => void;
  onDirectTo?: () => void;
}

export function WaypointPanel({ waypoint, mode, onModeChange, onClose, onSave, onDelete, onDirectTo, onAddStop }: WaypointPanelProps) {
  const editable = waypoint.provenance === 'local';
  const action = editable ? mode : 'details';
  const showDetails = () => onModeChange('details');

  if (action === 'move') {
    return (
      <Toolbox onClose={onClose} title={`Move ${waypoint.label}`}>
        <SigmaStatus>Tap an empty spot on the map to move this waypoint.</SigmaStatus>
        <SigmaButton className="mt-2" onClick={showDetails}>Cancel move</SigmaButton>
      </Toolbox>
    );
  }

  return (
    <Toolbox onClose={onClose} title={waypoint.label}>
      <p className="mb-2 text-sm text-slate-300">{editable ? 'Local waypoint' : 'Received waypoint · Read only'}</p>
      {action === 'edit' ? (
        <WaypointForm waypoint={waypoint} onCancel={showDetails} onSave={(label, position) => {
          if (onSave(label, position) !== false) showDetails();
        }} />
      ) : (
        <>
          <PositionFields position={waypoint.position} />
          {action === 'delete' ? (
            <>
              <SigmaStatus level="warning">Delete this local waypoint?</SigmaStatus>
              <div className="mt-2 flex flex-wrap gap-2">
                <SigmaButton onClick={showDetails}>Cancel</SigmaButton>
                <SigmaButton tone="danger" onClick={onDelete}>Delete waypoint</SigmaButton>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              {editable && (
                <>
                  <SigmaButton tone="primary" onClick={() => onModeChange('edit')}>Edit</SigmaButton>
                  <SigmaButton onClick={() => onModeChange('move')}>Move</SigmaButton>
                  <SigmaButton tone="danger" onClick={() => onModeChange('delete')}>Delete</SigmaButton>
                </>
              )}
              {onAddStop && <SigmaButton onClick={onAddStop}>Add to route</SigmaButton>}
              {onDirectTo && <SigmaButton onClick={onDirectTo}>Direct-To</SigmaButton>}

            </div>
          )}
        </>
      )}
    </Toolbox>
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
      <InputField label="Name" applied={waypoint.label} value={label} autoFocus maxLength={MAX_WAYPOINT_LABEL_LENGTH}
        error={submitted && !label.trim() ? 'Enter a name.' : undefined} onDraft={setLabel} />
      <div className="grid grid-cols-2 gap-2">
        <InputField label="Latitude (°)" inputMode="decimal" applied={decimal.format(waypoint.position.lat)} value={latitude} onDraft={setLatitude} />
        <InputField label="Longitude (°)" inputMode="decimal" applied={decimal.format(waypoint.position.lon)} value={longitude} onDraft={setLongitude} />
      </div>
      {submitted && !position && <SigmaStatus level="critical">Enter decimal degrees. Latitude must be within ±90° and longitude within ±180°.</SigmaStatus>}
      <div className="flex flex-wrap gap-2">
        <SigmaButton tone="primary" type="submit">Save waypoint</SigmaButton>
        <SigmaButton onClick={onCancel}>Cancel</SigmaButton>
      </div>
    </form>
  );
}
