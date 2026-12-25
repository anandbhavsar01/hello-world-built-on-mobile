import { useState } from 'react';
import type { Restaurant } from '../domain/types';
import type { RestaurantData } from './useRestaurants';

/** Lets someone supply a menu the site didn't give us: a photo, a PDF or a link. */
export function AddMenu({ restaurant: r, data }: { restaurant: Restaurant; data: RestaurantData }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const add = async (from: { link: string } | { files: File[] }) => {
    setBusy(true);
    setError('');
    try {
      await data.addMenu(r.id, from);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That didn’t work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="add-menu" onSubmit={(e) => { e.preventDefault(); if (link.trim()) void add({ link: link.trim() }); }}>
      <label className="button">
        Add menu photos or a PDF
        <input
          type="file" accept="image/*,application/pdf" multiple disabled={busy}
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            if (files.length) void add({ files });
          }}
        />
      </label>
      <div className="location">
        <input id={`link-${r.id}`} aria-label="Link to the menu" inputMode="url" placeholder="or paste a link to the menu" value={link} onChange={(e) => setLink(e.target.value)} />
        <button type="submit" className="button" disabled={busy}>Read it</button>
      </div>
      <p role="status">{busy ? 'Reading the menu. This can take a minute.' : error}</p>
      <p className="fine">Menus you add stay on this device.</p>
    </form>
  );
}
