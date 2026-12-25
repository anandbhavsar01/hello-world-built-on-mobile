import { useState } from 'react';
import { restaurants } from '../data/restaurants';
import { combineMenus, search, type Filters, type PlaceMatch } from '../domain/search';
import { COURSES, DIETS, KITCHENS, PARTNERS, type Diet, type Kitchen } from '../domain/types';
import { DishRow, Status, type ScreenProps } from './shared';
import { time } from './format';

const PREVIEW = 3;
/** Phones start with the extra filters folded so the menu is on the first screen. */
const wide = matchMedia('(min-width: 900px)').matches;

export function Find({ state, dispatch, now }: ScreenProps) {
  const { filters } = state;
  const set = (change: Partial<Filters>) => dispatch({ type: 'filter', change });
  const blocked = new Set(Object.keys(state.blocked));
  const places = search(restaurants, filters, blocked, now);
  const sections = combineMenus(places, filters.sort);
  // Fall back to the whole menu when other filters empty the chosen course.
  const course = sections.some((s) => s.course === filters.course) ? filters.course : 'all';
  const dishCount = places.reduce((n, p) => n + p.dishes.length, 0);
  const closed = filters.openNow ? search(restaurants, { ...filters, openNow: false }, blocked, now).length - places.length : 0;
  const milkClash = filters.diets.includes('grass-fed-milk') && (filters.diets.includes('vegan') || filters.kitchen === 'vegan');
  const extra = Number(filters.kitchen !== 'any') + Number(filters.method !== 'any') + Number(filters.sort !== 'nearest');
  const narrowed = filters.diets.length > 0 || filters.kitchen !== 'any' || filters.method !== 'any' || filters.query !== '';

  const toggleDiet = (d: Diet) =>
    set({ diets: filters.diets.includes(d) ? filters.diets.filter((x) => x !== d) : [...filters.diets, d] });

  return (
    <div className="find">
      <section className="search" aria-label="Search and filters">
        <h1>What are you hungry for?</h1>
        <input
          id="query" type="search" enterKeyHint="search" autoComplete="off" aria-label="Search dishes or restaurants"
          placeholder="Try burrito, oat latte" value={filters.query} onChange={(e) => set({ query: e.target.value })}
        />
        <fieldset>
          <legend>Dishes that are</legend>
          <div className="diet-picker">
            {(Object.keys(DIETS) as Diet[]).map((d) => (
              <button key={d} type="button" className="pick" data-diet={d} aria-pressed={filters.diets.includes(d)} onClick={() => toggleDiet(d)}>
                {DIETS[d]}
              </button>
            ))}
          </div>
        </fieldset>
        {milkClash && <p className="hint" role="status">Vegan food has no milk in it, so nothing can match both vegan and grass-fed milk. Turn one off.</p>}
        <label className="check">
          <input id="open-now" type="checkbox" checked={filters.openNow} onChange={(e) => set({ openNow: e.target.checked })} />
          Open now ({time(now)})
        </label>
        <details open={wide}>
          <summary>More filters{extra > 0 && ` (${extra} on)`}</summary>
          <fieldset>
            <legend>Whole restaurant</legend>
            <div className="segments">
              {(Object.keys(KITCHENS) as Kitchen[]).map((k) => (
                <label key={k}>
                  <input type="radio" name="kitchen" checked={filters.kitchen === k} onChange={() => set({ kitchen: k })} />
                  <span>{KITCHENS[k]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="row">
            <select id="method" aria-label="How to get it" value={filters.method} onChange={(e) => set({ method: e.target.value as Filters['method'] })}>
              <option value="any">Get it any way</option>
              <option value="pickup">Pickup</option>
              <option value="delivery">Restaurant delivers</option>
              {Object.entries(PARTNERS).map(([id, name]) => <option key={id} value={id}>On {name}</option>)}
            </select>
            <select id="sort" aria-label="Sort by" value={filters.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })}>
              <option value="nearest">Nearest first</option>
              <option value="cheapest">Cheapest first</option>
            </select>
          </div>
        </details>
      </section>

      <section className="results" aria-label="Results">
        <div className="row views" role="group" aria-label="Show results by">
          <button type="button" aria-pressed={filters.view === 'dishes'} onClick={() => set({ view: 'dishes' })}>One menu</button>
          <button type="button" aria-pressed={filters.view === 'restaurants'} onClick={() => set({ view: 'restaurants' })}>By restaurant</button>
        </div>
        <p className="count" role="status">
          {count(dishCount, 'dish', 'dishes')} from {count(places.length, 'place', 'places')}
          {filters.openNow ? ' open now' : ''}
          {blocked.size > 0 && <>, <a href="#blocked">{blocked.size} blocked</a></>}
        </p>
        {filters.view === 'restaurants' && places.map((p) => <Place key={p.restaurant.id} place={p} state={state} dispatch={dispatch} now={now} />)}
        {filters.view === 'dishes' && sections.length > 1 && (
          <div className="courses" role="group" aria-label="Menu section">
            {(['all', ...sections.map((s) => s.course)] as const).map((c) => (
              <button key={c} type="button" aria-pressed={course === c} onClick={() => set({ course: c })}>{c === 'all' ? 'Whole menu' : COURSES[c]}</button>
            ))}
          </div>
        )}
        {filters.view === 'dishes' && sections.filter((s) => course === 'all' || s.course === course).map((s) => (
          <section className="place" key={s.course}>
            <h2>{COURSES[s.course]}</h2>
            <ul className="dishes">
              {s.entries.map(({ place, dish }) => (
                <DishRow
                  key={`${place.restaurant.id} ${dish.item.id}`} restaurant={place.restaurant} dish={dish} state={state} dispatch={dispatch}
                  from={
                    <p className="from">
                      <a href={`#place-${place.restaurant.id}`}>{place.restaurant.name}</a> <span className="muted">{place.restaurant.miles} mi</span>{' '}
                      <Status status={place.status} now={now} />
                    </p>
                  }
                />
              ))}
            </ul>
          </section>
        ))}
        {places.length === 0 && <p className="empty">{closed > 0 ? 'Nothing open right now matches.' : 'Nothing matches. Try fewer filters or another dish.'}</p>}
        <div className="row">
          {closed > 0 && (
            <button type="button" className="quiet" onClick={() => set({ openNow: false })}>
              Show {closed} closed {closed === 1 ? 'place' : 'places'} too
            </button>
          )}
          {places.length === 0 && narrowed && (
            <button type="button" className="quiet" onClick={() => set({ query: '', diets: [], kitchen: 'any', method: 'any' })}>Clear filters</button>
          )}
        </div>
        <p className="fine">
          Sample restaurants and menus. Labels show what a restaurant states about a dish. If you have an allergy, check with the restaurant before you order.
        </p>
      </section>
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Place({ place, state, dispatch, now }: { place: PlaceMatch } & Pick<ScreenProps, 'state' | 'dispatch' | 'now'>) {
  const [all, setAll] = useState(false);
  const { restaurant: r, status, dishes } = place;
  const shown = all ? dishes : dishes.slice(0, PREVIEW);
  return (
    <article className="place">
      <header>
        <h2><a href={`#place-${r.id}`}>{r.name}</a></h2>
        <p><Status status={status} now={now} /> <span className="muted">{r.cuisine}, {r.miles} mi away</span></p>
        {r.kitchen !== 'any' && <p className="kitchen">{KITCHENS[r.kitchen]} restaurant</p>}
      </header>
      <ul className="dishes">
        {shown.map((d) => <DishRow key={d.item.id} restaurant={r} dish={d} state={state} dispatch={dispatch} />)}
      </ul>
      {dishes.length > PREVIEW && (
        <button type="button" className="quiet" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show fewer dishes' : `Show ${dishes.length - PREVIEW} more matching`}
        </button>
      )}
    </article>
  );
}
