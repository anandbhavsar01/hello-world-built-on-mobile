import { useEffect, useRef } from 'react';
import { restaurants } from '../data/restaurants';
import type { ScreenProps } from './shared';

export function Blocked({ state, dispatch }: ScreenProps) {
  const entries = Object.entries(state.blocked).sort(([, a], [, b]) => b.at.localeCompare(a.at));
  return (
    <div className="page">
      <h1>Blocked restaurants</h1>
      {entries.length === 0 ? (
        <p className="empty">None yet. Block a restaurant from its page or from a past order, and it stays out of your searches.</p>
      ) : (
        <ul className="lines">
          {entries.map(([id, block]) => {
            const name = restaurants.find((r) => r.id === id)?.name ?? 'Restaurant no longer listed';
            return (
              <li key={id}>
                <span><strong>{name}</strong>{block.reason && <span className="muted"><br />{block.reason}</span>}</span>
                <button type="button" className="quiet" aria-label={`Unblock ${name}`} onClick={() => dispatch({ type: 'unblock', restaurantId: id })}>Unblock</button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const REASONS = ['Didn’t like the food', 'Order was wrong', 'Too slow', 'Too expensive', 'Diet needs weren’t met'];

export function BlockDialog({ name, onClose, onBlock }: { name: string; onClose: () => void; onBlock: (reason: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog ref={dialog} aria-labelledby="block-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={(e) => { e.preventDefault(); onBlock(String(new FormData(e.currentTarget).get('reason') ?? '')); }}>
        <h2 id="block-title">Block {name}?</h2>
        <p>It won’t show up in your searches. You can unblock it any time.</p>
        <label className="field">Reason, just for you
          <select id="reason" name="reason" defaultValue="">
            <option value="">No reason</option>
            {REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <div className="row">
          <button type="submit" className="button">Block</button>
          <button type="button" className="quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </dialog>
  );
}
