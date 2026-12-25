import { useState, type FormEvent } from 'react';
import { readyTimes, timeAt } from '../domain/hours';
import { offers } from '../domain/search';
import { methodName, orderText, partnerUrl, priceCart, type CartLine, type SavedOrder } from '../domain/state';
import { PARTNERS, type Method, type Partner, type Restaurant } from '../domain/types';
import { Stepper, type ScreenProps } from './shared';
import { dayAndTime, money, phoneLink } from './format';

const isPartner = (m: Method): m is Partner => m in PARTNERS;

export function Orders({ state, dispatch, now, data, askToBlock }: ScreenProps) {
  const { known: restaurants } = data;
  const open = restaurants.filter((r) => state.carts[r.id] && !(r.id in state.blocked));
  const elsewhere = Object.keys(state.carts).filter((id) => !(id in state.blocked) && !restaurants.some((r) => r.id === id)).length;
  return (
    <div className="page">
      <h1>Your order</h1>
      {open.length === 0 && elsewhere === 0 && <p className="empty">Nothing here yet. <a href="#find">Find something to eat</a> and add it.</p>}
      {elsewhere > 0 && <p className="hint">{elsewhere === 1 ? 'One order is' : `${elsewhere} orders are`} from a place we don’t have saved. Search near it again to finish.</p>}
      {open.length > 1 && (
        <p>
          {open.length} restaurants, {money(open.reduce((sum, r) => sum + priceCart(r, state.carts[r.id]!).subtotal, 0), open[0]!.currency)} of food in all. Each one makes
          its own order, so choose how you want each below.
        </p>
      )}
      {open.map((r) => <Checkout key={r.id} restaurant={r} cart={state.carts[r.id]!} dispatch={dispatch} now={now} />)}

      {state.orders.length > 0 && (
        <section className="history">
          <h2>Past orders</h2>
          {state.orders.map((o) => (
            <article key={o.id}>
              <h3>{o.restaurantName}</h3>
              <p className="muted">
                {methodName(o.method)}{o.readyAt ? ` for ${dayAndTime(new Date(o.readyAt), now)}` : ''}, saved {new Date(o.savedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </p>
              <p>{o.lines.map((l) => `${l.quantity} × ${l.name}${l.choice ? ` (${l.choice})` : ''}`).join(', ')}</p>
              <p className="row">
                <strong>{money(o.total, o.currency)}</strong>
                {o.restaurantId in state.blocked
                  ? <span className="muted">Blocked</span>
                  : <button type="button" className="quiet" onClick={() => askToBlock({ id: o.restaurantId, name: o.restaurantName })}>Didn’t like it? Block</button>}
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}

function Checkout({ restaurant: r, cart, dispatch, now }: { restaurant: Restaurant; cart: CartLine[] } & Pick<ScreenProps, 'dispatch' | 'now'>) {
  const methods = (['pickup', 'delivery', ...Object.keys(PARTNERS)] as Method[]).filter((m) => (isPartner(m) ? r.partners.includes(m) : offers(r, m)));
  const [method, setMethod] = useState<Method>(methods[0]!);
  const [chosenTime, setChosenTime] = useState('');
  const [address, setAddress] = useState('');
  const [copied, setCopied] = useState<'yes' | 'failed'>();

  const { lines, subtotal, incomplete } = priceCart(r, cart);
  const cash = (n: number) => money(n, r.currency);
  // No restaurant takes orders straight from this app yet, so real ones are reached by phone or their own site.
  const handoff = isPartner(method)
    ? { href: partnerUrl(method, r), label: `open ${methodName(method)}`, web: true }
    : r.live && (r.phone ? { href: phoneLink(r.phone), label: `call ${r.phone}`, web: false } : r.live.website ? { href: r.live.website, label: 'open their website', web: true } : undefined);
  const times = readyTimes(r.hours ?? [], timeAt(r, now));
  // A chosen time can pass while the page is open; fall back to the earliest one left.
  const ready = times.find((t) => t.toISOString() === chosenTime) ?? times[0];
  const fee = method === 'delivery' ? (r.delivery?.fee ?? 0) : 0;
  const short = method === 'delivery' ? Math.max(0, (r.delivery?.minimum ?? 0) - subtotal) : 0;

  const save = () => {
    const order: SavedOrder = {
      id: `${Date.now()}-${r.id}`,
      restaurantId: r.id,
      restaurantName: r.name,
      method,
      lines: lines.map((l) => ({ name: l.item.name, choice: l.variant.label, quantity: l.quantity, price: l.variant.price })),
      total: subtotal + fee,
      ...(r.currency ? { currency: r.currency } : {}),
      savedAt: new Date().toISOString(),
      ...(!handoff && ready ? { readyAt: ready.toISOString() } : {}),
      ...(method === 'delivery' && !handoff ? { address: address.trim() } : {}),
    };
    dispatch({ type: 'save-order', order });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (short === 0 && ready) save();
  };

  const copy = () => {
    try {
      navigator.clipboard.writeText(orderText(r, cart)).then(() => setCopied('yes'), () => setCopied('failed'));
    } catch {
      setCopied('failed'); // No clipboard on insecure pages.
    }
  };

  return (
    <form className="checkout" onSubmit={submit}>
      <h2><a href={`#place-${r.id}`}>{r.name}</a></h2>
      <ul className="lines">
        {lines.map((l) => {
          const label = l.variant.label ? `${l.item.name}, ${l.variant.label}` : l.item.name;
          return (
            <li key={`${l.itemId} ${l.variantId}`}>
              <span>{label}</span>
              <span className="price">{l.variant.price === null ? '' : cash(l.variant.price * l.quantity)}</span>
              <Stepper label={label} quantity={l.quantity} onChange={(quantity) => dispatch({ type: 'quantity', restaurantId: r.id, itemId: l.itemId, variantId: l.variantId, quantity })} />
            </li>
          );
        })}
      </ul>

      <fieldset>
        <legend>How do you want it?</legend>
        <div className="methods">
          {methods.map((m) => (
            <label key={m}>
              <input type="radio" name={`method-${r.id}`} checked={method === m} onChange={() => { setMethod(m); setCopied(undefined); }} />
              <span>{methodName(m)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {incomplete && <p>Some dishes have no listed price, so ask before you order.</p>}
      {handoff ? (
        <>
          {isPartner(method) ? (
            <p>
              {r.live && !r.partnerLinks?.[method] && `We can’t tell if ${r.name} is on ${methodName(method)}, so check there. `}
              {methodName(method)} takes the order and payment. Its prices and fees can differ from the {cash(subtotal)} here.
            </p>
          ) : (
            <p>Order {method} from the restaurant itself. The listed dishes come to {cash(subtotal)} before tax{method === 'delivery' && ' and delivery'}.</p>
          )}
          <a className="button wide" href={handoff.href} {...(handoff.web ? { target: '_blank', rel: 'noopener noreferrer' } : {})} onClick={copy}>
            Copy order and {handoff.label}
          </a>
          {copied && (
            <div className="hint" role="status">
              <p>{copied === 'yes' ? 'Order copied. Keep it handy while you order.' : 'Your browser didn’t allow copying. Here is your list:'}</p>
              {copied === 'failed' && <pre>{orderText(r, cart)}</pre>}
              <button type="button" className="quiet" onClick={save}>I ordered it, save to past orders</button>
            </div>
          )}
        </>
      ) : (
        <>
          {method === 'delivery' && (
            <label className="field">Delivery address
              <input id={`address-${r.id}`} required pattern=".*\S.*" title="Enter an address" autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} />
            </label>
          )}
          <label className="field">{method === 'pickup' ? 'Pickup time' : 'Delivery time'}
            <select id={`time-${r.id}`} value={ready?.toISOString() ?? ''} onChange={(e) => setChosenTime(e.target.value)} disabled={!ready}>
              {times.map((t, i) => <option key={+t} value={t.toISOString()}>{i === 0 ? `Earliest, ${dayAndTime(t, now)}` : dayAndTime(t, now)}</option>)}
              {!ready && <option value="">No times available this week</option>}
            </select>
          </label>
          <dl className="totals">
            {method === 'delivery' && <><dt>Delivery</dt><dd>{fee ? cash(fee) : 'Free'}</dd></>}
            <dt>Total before tax</dt><dd>{cash(subtotal + fee)}</dd>
          </dl>
          {short > 0 && <p className="hint">Add {cash(short)} more to reach this restaurant’s delivery minimum.</p>}
          <button type="submit" className="button wide" disabled={short > 0 || !ready}>Save {method} order</button>
          <p className="fine">This is a sample restaurant, so the order is saved on this device and not sent.</p>
        </>
      )}
    </form>
  );
}
