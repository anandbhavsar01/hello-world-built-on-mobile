import type { OpenStatus } from '../domain/hours';

export const money = (hundredths: number, currency = 'USD') =>
  (hundredths / 100).toLocaleString('en-US', { style: 'currency', currency });

/** Phone links may only hold digits and a leading plus. */
export const phoneLink = (phone: string) => `tel:${phone.replace(/(?!^\+)\D/g, '')}`;

export const miles = (r: { miles?: number }) => (r.miles === undefined ? '' : `${r.miles} mi`);

export const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function dayAndTime(d: Date, now: Date): string {
  return d.toDateString() === now.toDateString() ? time(d) : `${d.toLocaleDateString('en-US', { weekday: 'short' })} ${time(d)}`;
}

export function statusText(status: OpenStatus, now: Date): string {
  if (status.open) return status.closesAt ? `Open until ${time(status.closesAt)}` : 'Open 24 hours';
  if (status.unknown) return 'Hours not listed';
  return status.opensAt ? `Closed, opens ${dayAndTime(status.opensAt, now)}` : 'Closed';
}
