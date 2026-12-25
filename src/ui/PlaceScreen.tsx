import { restaurantStatus } from '../domain/hours';
import { dishMatch, offers } from '../domain/search';
import { methodName } from '../domain/state';
import { KITCHENS, type Method, type Restaurant } from '../domain/types';
import { AddMenu } from './AddMenu';
import { phoneLink } from './format';
import { DishRow, Status, type ScreenProps } from './shared';

const METHODS: Method[] = ['pickup', 'delivery', 'doordash', 'ubereats', 'grubhub'];

export function PlaceScreen({ restaurant: r, state, dispatch, now, data, askToBlock }: { restaurant: Restaurant } & ScreenProps) {
  const { live } = r;
  const reading = data.reading.has(r.id);
  const listed = live ? METHODS.filter((m) => m === 'pickup' || m === 'delivery') : METHODS;
  const isBlocked = r.id in state.blocked;
  const matching = r.menu.flatMap((i) => dishMatch(i, state.filters) ?? []);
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
        <p><Status restaurant={r} status={restaurantStatus(r, now)} now={now} /> <span className="muted">{r.cuisine}, {r.miles} mi away</span></p>
        <p>{r.address}{r.phone && <>. <a href={phoneLink(r.phone)}>{r.phone}</a></>}</p>
        {live && (
          <p className="row">
            {live.website && <a href={live.website} target="_blank" rel="noopener noreferrer">Website</a>}
            {live.mapsUrl && <a href={live.mapsUrl} target="_blank" rel="noopener noreferrer">Google Maps</a>}
          </p>
        )}
        <p>Order by {new Intl.ListFormat('en', { type: 'disjunction' }).format(listed.filter((m) => offers(r, m)).map((m) => (m === 'pickup' || m === 'delivery' ? methodName(m).toLowerCase() : methodName(m))))}.</p>
        {r.kitchen !== 'any' && <p className="kitchen">{KITCHENS[r.kitchen]} restaurant. {r.kitchenNote}</p>}
        {isBlocked ? (
          <p className="hint">You blocked this restaurant, so it stays out of your searches. <button type="button" className="quiet" onClick={() => dispatch({ type: 'unblock', restaurantId: r.id })}>Unblock</button></p>
        ) : (
          <button type="button" className="quiet" onClick={() => askToBlock(r)}>Block this restaurant</button>
        )}
      </header>
      {live && live.menu !== 'ready' && (
        <section className="no-menu">
          <h2>No menu yet</h2>
          {live.menu === 'unread' ? (
            <>
              <p>We can read it from the restaurant’s website.</p>
              <button type="button" className="button" disabled={reading} onClick={() => data.readMenus([r.id])}>{reading ? 'Reading the menu' : 'Read the menu'}</button>
              <p role="status">{data.readErrors[r.id]}</p>
            </>
          ) : (
            <p>We couldn’t find one on the restaurant’s website. If you have it, add it here.</p>
          )}
          <AddMenu restaurant={r} data={data} />
        </section>
      )}
      {r.menu.length === 0 ? null : matching.length > 0 ? (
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
      {live?.menu === 'ready' && (
        <>
          <p className="fine">
            AI read this menu{live.menuReadAt && `, last checked ${new Date(live.menuReadAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`},
            {live.menuSources[0] ? <> from <a href={live.menuSources[0]} target="_blank" rel="noopener noreferrer">the restaurant’s site</a></> : ' from what you added'}. It can make mistakes, and prices change.
          </p>
          <details>
            <summary>Something wrong or missing?</summary>
            <AddMenu restaurant={r} data={data} />
          </details>
        </>
      )}
      {inOrder > 0 && !isBlocked && <a className="button wide" href="#orders">Go to order</a>}
    </div>
  );
}
