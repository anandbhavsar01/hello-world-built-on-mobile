import type { Dispatch, ReactNode } from 'react';
import type { DishMatch } from '../domain/search';
import type { OpenStatus } from '../domain/hours';
import type { Action, AppState } from '../domain/state';
import { DIETS, type Diet, type Restaurant } from '../domain/types';
import { money, statusText } from './format';

export interface ScreenProps {
  state: AppState;
  dispatch: Dispatch<Action>;
  now: Date;
  askToBlock: (r: { id: string; name: string }) => void;
}

/** The labels a dish carries. "Vegetarian" is left out when "Vegan" already says it. */
export function Stickers({ diets }: { diets: Diet[] }) {
  const shown = (Object.keys(DIETS) as Diet[]).filter((d) => diets.includes(d) && !(d === 'vegetarian' && diets.includes('vegan')));
  if (!shown.length) return null;
  return (
    <ul className="stickers" aria-label="Diet labels">
      {shown.map((d) => (
        <li key={d} className="sticker" data-diet={d}>{DIETS[d]}</li>
      ))}
    </ul>
  );
}

export function Status({ status, now }: { status: OpenStatus; now: Date }) {
  const soon = status.closesAt && +status.closesAt - +now < 45 * 60_000;
  return <span className="status" data-state={status.open ? (soon ? 'soon' : 'open') : 'closed'}>{statusText(status, now)}</span>;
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
              <Stickers diets={v.diets} />
            </div>
            <span className="price">{money(v.price)}</span>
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
