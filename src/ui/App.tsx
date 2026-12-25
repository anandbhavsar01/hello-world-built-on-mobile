import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { loadState, reduce, storeState } from '../domain/state';
import { BlockDialog, Blocked } from './Blocked';
import { Find } from './Find';
import { Orders } from './Orders';
import { PlaceScreen } from './PlaceScreen';
import type { ScreenProps } from './shared';
import { useRestaurants } from './useRestaurants';

function useHash(): string {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const update = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash || 'find';
}

/** Starts each screen at the top, except the menu, which returns to where you left it. */
function useScroll(view: string) {
  const menuPosition = useRef(0);
  useLayoutEffect(() => {
    if (view !== 'find') {
      window.scrollTo(0, 0);
      return;
    }
    window.scrollTo(0, menuPosition.current);
    const remember = () => {
      menuPosition.current = window.scrollY;
    };
    addEventListener('scroll', remember, { passive: true });
    return () => removeEventListener('scroll', remember);
  }, [view]);
}

/** The current time, refreshed often enough that "open now" stays true. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick); // Phones pause timers in the background.
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return now;
}

export function App() {
  const [state, dispatch] = useReducer(reduce, undefined, loadState);
  const [blocking, setBlocking] = useState<{ id: string; name: string }>();
  const [toast, setToast] = useState<{ id: string; name: string }>();
  const view = useHash();
  const now = useNow();
  const needed = useMemo(() => [...Object.keys(state.carts), ...(view.startsWith('place-') ? [view.slice('place-'.length)] : [])], [state.carts, view]);
  const data = useRestaurants(needed);
  useScroll(view);

  useEffect(() => storeState(state), [state]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), 8000);
    return () => clearTimeout(timer);
  }, [toast]);

  const props: ScreenProps = { state, dispatch, now, data, askToBlock: setBlocking };
  const place = view.startsWith('place-') ? data.known.find((r) => `place-${r.id}` === view) : undefined;
  const inOrder = Object.entries(state.carts)
    .filter(([id]) => !(id in state.blocked))
    .reduce((n, [, lines]) => n + lines.reduce((m, l) => m + l.quantity, 0), 0);
  const current = view === 'orders' || view === 'blocked' ? view : 'find';

  return (
    <>
      <main>
        {place ? <PlaceScreen key={place.id} restaurant={place} {...props} />
          : view === 'orders' ? <Orders {...props} />
          : view === 'blocked' ? <Blocked {...props} />
          : <Find {...props} />}
      </main>
      <nav aria-label="Main">
        <a href="#find" aria-current={current === 'find' ? 'page' : undefined}>Find food</a>
        <a href="#orders" aria-current={current === 'orders' ? 'page' : undefined}>Order{inOrder > 0 && <b>{inOrder}</b>}</a>
        <a href="#blocked" aria-current={current === 'blocked' ? 'page' : undefined}>Blocked</a>
      </nav>
      {blocking && (
        <BlockDialog
          name={blocking.name}
          onClose={() => setBlocking(undefined)}
          onBlock={(reason) => {
            dispatch({ type: 'block', restaurantId: blocking.id, block: { reason, name: blocking.name, at: new Date().toISOString() } });
            setToast(blocking);
            setBlocking(undefined);
          }}
        />
      )}
      <div className="toast-area" role="status">
        {toast && toast.id in state.blocked && (
          <p className="toast">
            {toast.name} blocked
            <button type="button" onClick={() => { dispatch({ type: 'unblock', restaurantId: toast.id }); setToast(undefined); }}>Undo</button>
          </p>
        )}
      </div>
    </>
  );
}
