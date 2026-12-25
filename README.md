# Food Finder

One menu for every restaurant near you. Search once, filter by what you eat, and
build an order from as many places as you like. Built for phones first.

- **One menu:** matching dishes from every open restaurant in one list, split
  into courses. Commas search for several things at once (`burrito, oat latte`).
- **Diet filters:** vegan, vegetarian, organic, soy-free, grass-fed milk,
  gluten-free, nut-free. They check each way of ordering a dish, so a latte shows
  up under Vegan with only its plant milks.
- **Whole-restaurant filter:** vegetarian, 99% vegan (all but a named exception
  or two, such as honey) or 100% vegan.
- **Orders:** pickup, restaurant delivery, or DoorDash, Uber Eats and Grubhub.
- **Blocklist:** blocked restaurants stay out of every search until unblocked.

## Run it

```sh
npm install
npm run dev      # add -- --host to open it from a phone on the same network
npm test
npm run build    # static site in dist/
```

## What is not real yet

- **Restaurants and menus** are made up, in `src/data/restaurants.ts`. Real data
  should come from a backend that returns the `Restaurant` type.
- **Pickup and delivery orders** are saved on the device and not sent.
- **Delivery apps** open at a search for the restaurant, with the order copied to
  the clipboard. They offer no open way to fill a cart. The links are in
  `partnerUrl` in `src/domain/state.ts`.
- **Everything is stored in the browser.** There are no accounts or syncing.

## Layout

- `src/domain`: hours, search, orders and saved state, with no UI. Tests are here.
- `src/data`: sample restaurants.
- `src/ui`: React screens and styles.
