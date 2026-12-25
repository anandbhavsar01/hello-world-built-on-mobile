import type { Dispatch, ReactNode } from 'react';
import type { DishMatch } from '../domain/search';
import { timeAt, type OpenStatus } from '../domain/hours';
import type { Action, AppState } from '../domain/state';
import { DIETS, type Diet, type Restaurant } from '../domain/types';
import type { RestaurantData } from './useRestaurants';
import { money, statusText } from './format';

export interface ScreenProps {
  state: AppState;
  dispatch: Dispatch<Action>;
  now: Date;
  data: RestaurantData;
  askToBlock: (r: { id: string; name: string }) => void;
}

/** The labels a dish carries. "Vegetarian" is left out when "Vegan" already says it. */
export function Stickers({ diets, likely = [], wanted }: { diets: Diet[]; likely?: Diet[]; wanted: Diet[] }) {
  const pick = (from: Diet[]) => (Object.keys(DIETS) as Diet[]).filter((d) => from.includes(d) && !(d === 'vegetarian' && from.includes('vegan')));
  const shown = pick(diets);
  const guesses = pick(likely).filter((d) => !(d === 'vegetarian' && diets.includes('vegan')));
  if (!shown.length && !guesses.length) return null;
  return (
    <ul className="stickers" aria-label="Diet labels">
      {shown.map((d) => (
        <li key={d} className="sticker" data-wanted={wanted.includes(d) || (d === 'vegan' && wanted.includes('vegetarian'))}>{DIETS[d]}</li>
      ))}
      {guesses.map((d) => <li key={d} className="sticker guess">Probably {DIETS[d].toLowerCase()}</li>)}
    </ul>
  );
}

export function Status({ restaurant, status, now: here }: { restaurant: Restaurant; status: OpenStatus; now: Date }) {
  const now = timeAt(restaurant, here);
  const soon = status.closesAt && +status.closesAt - +now < 45 * 60_000;
  return <span className="status" data-state={status.unknown ? 'unknown' : status.open ? (soon ? 'soon' : 'open') : 'closed'}>{statusText(status, now)}</span>;
}

export function Stepper({ label, quantity, onChange }: { label: string; quantity: number; onChange: (quantity: number) => void }) {
  return (
    <div className="stepper" role="group" aria-label={`Quantity of ${label}`}>
      <button type="button" onClick={() => onChange(quantity - 1)} aria-label={`Remove one ${label}`}>−</button>
      <output>{quantity}</output>
      <button type="button" onClick={() => onChange(quantity + 1)} aria-label={`Add one ${label}`}>+</button>
    </div>
  );
}

/** One dish with a row per way to order it. Only the choices passed in are offered. */
export function DishRow({ restaurant, dish, from, state, dispatch }: { restaurant: Restaurant; dish: DishMatch; from?: ReactNode } & Pick<ScreenProps, 'state' | 'dispatch'>) {
  const { item, variants } = dish;
  const cart = state.carts[restaurant.id] ?? [];
  return (
    <li className="dish">
      <h3>{item.name}</h3>
      {from}
      <p className="muted">{item.description}</p>
      {variants.map((v) => {
        const quantity = cart.find((l) => l.itemId === item.id && l.variantId === v.id)?.quantity ?? 0;
        const label = v.label ? `${item.name}, ${v.label}` : item.name;
        const line = { restaurantId: restaurant.id, itemId: item.id, variantId: v.id };
        return (
          <div className="choice" key={v.id}>
            <div>
              {v.label && <p className="choice-name">{v.label}</p>}
              <Stickers diets={v.diets} likely={v.likely} wanted={state.filters.diets} />
            </div>
            <span className="price">{v.price === null ? <span className="no-price">No price listed</span> : money(v.price, restaurant.currency)}</span>
            {quantity ? (
              <Stepper label={label} quantity={quantity} onChange={(q) => dispatch({ type: 'quantity', ...line, quantity: q })} />
            ) : (
              <button type="button" className="add" aria-label={`Add ${label}`} onClick={() => dispatch({ type: 'add', ...line })}>Add</button>
            )}
          </div>
        );
      })}
    </li>
  );
}
