import { openStatus } from '../domain/hours';
import { dishMatch, offers } from '../domain/search';
import { methodName } from '../domain/state';
import { KITCHENS, type Method, type Restaurant } from '../domain/types';
import { DishRow, Status, type ScreenProps } from './shared';

const METHODS: Method[] = ['pickup', 'delivery', 'doordash', 'ubereats', 'grubhub'];

export function PlaceScreen({ restaurant: r, state, dispatch, now, askToBlock }: { restaurant: Restaurant } & ScreenProps) {
  const { diets } = state.filters;
  const isBlocked = r.id in state.blocked;
  const matching = r.menu.flatMap((i) => dishMatch(i, diets) ?? []);
  // What the filters leave out, choice by choice, so nothing on the menu goes missing.
  const others = r.menu.flatMap((item) => {
    const kept = matching.find((d) => d.item === item)?.variants ?? [];
    const variants = item.variants.filter((v) => !kept.includes(v));
    return variants.length ? [{ item, variants }] : [];
  });
  const row = { restaurant: r, state, dispatch };
  const inOrder = (state.carts[r.id] ?? []).reduce((n, l) => n + l.quantity, 0);

  return (
    <div className="page">
      <a className="back" href="#find">Back to search</a>
      <header className="place-head">
        <h1>{r.name}</h1>
        <p><Status status={openStatus(r.hours, now)} now={now} /> <span className="muted">{r.cuisine}, {r.miles} mi away</span></p>
        <p>{r.address}. {r.phone}</p>
        <p>Order by {new Intl.ListFormat('en', { type: 'disjunction' }).format(METHODS.filter((m) => offers(r, m)).map((m) => (m === 'pickup' || m === 'delivery' ? methodName(m).toLowerCase() : methodName(m))))}.</p>
        {r.kitchen !== 'any' && <p className="kitchen">{KITCHENS[r.kitchen]} restaurant. {r.kitchenNote}</p>}
        {isBlocked ? (
          <p className="hint">You blocked this restaurant, so it stays out of your searches. <button type="button" className="quiet" onClick={() => dispatch({ type: 'unblock', restaurantId: r.id })}>Unblock</button></p>
        ) : (
          <button type="button" className="quiet" onClick={() => askToBlock(r)}>Block this restaurant</button>
        )}
      </header>
      {matching.length > 0 ? (
        <ul className="dishes">{matching.map((d) => <DishRow key={d.item.id} dish={d} {...row} />)}</ul>
      ) : (
        <p className="empty">No dishes here match your diet filters.</p>
      )}
      {others.length > 0 && (
        <details>
          <summary>Rest of the menu, outside your filters ({others.length})</summary>
          <ul className="dishes">{others.map((d) => <DishRow key={d.item.id} dish={d} {...row} />)}</ul>
        </details>
      )}
      {inOrder > 0 && !isBlocked && <a className="button wide" href="#orders">Go to order</a>}
    </div>
  );
}
