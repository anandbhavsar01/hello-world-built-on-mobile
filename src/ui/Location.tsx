import { useState, type FormEvent } from 'react';
import { REGIONS } from '../domain/regions';
import type { RestaurantData } from './useRestaurants';

export function Location({ data }: { data: RestaurantData }) {
  const [text, setText] = useState('');
  const [changing, setChanging] = useState(false);
  if (data.mode !== 'live') return null;
  if (data.place && !changing) {
    return (
      <p className="near">
        Near {data.place} <button type="button" className="quiet" onClick={() => setChanging(true)}>Change</button>
      </p>
    );
  }
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    data.goTo(text.trim());
    setChanging(false);
  };
  return (
    <form className="location" onSubmit={go}>
      <button type="button" className="button" disabled={data.busy} onClick={() => { data.locate(); setChanging(false); }}>Use my location</button>
      <input id="near" aria-label="Address or neighborhood" placeholder="or type an address" autoComplete="street-address" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="button" disabled={data.busy}>Go</button>
      {REGIONS.map((region) => (
        <p key={region.name} className="picks">
          {region.name}:{' '}
          {region.picks.map((pick) => (
            <button key={pick} type="button" className="quiet" disabled={data.busy} onClick={() => { data.goTo(`${pick}, ${region.name}`); setChanging(false); }}>{pick}</button>
          ))}
        </p>
      ))}
    </form>
  );
}
