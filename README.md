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

- **Real restaurants:** Google finds them near you, and AI reads their menus from
  websites, PDFs, photos or data feeds. Launched in the SF Bay Area and New York
  City; regions are listed in `src/domain/regions.ts`.

## Run it

```sh
npm install
cp .env.example .env    # add your keys; the file says where to get them
ant auth login          # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm start               # builds, then serves http://localhost:8787
npm test
```

To work on the interface, run `npm run server` and `npm run dev` side by side.
Without a Google key the app shows made-up sample restaurants.

Phones only share their location with `https` sites, so put the server behind
HTTPS before trying it on one.

## How menus get in

1. **Find.** `server/places.ts` asks Google Places for restaurants near a point.
2. **Collect.** `server/sources.ts` starts at the restaurant's website and follows
   the links that look like menus, up to 8 downloads. It obeys robots.txt and only
   reaches public addresses. People can also add a photo, a PDF or a link.
3. **Read.** `server/readMenu.ts` sends all of it to Claude in one request and gets
   back dishes, prices, diet labels, phone, address and hours.
4. **Check.** Dishes and quotes that are not in the page text are dropped. Photos
   and PDFs can't be checked this way.
5. **Keep.** `server/restaurantStore.ts` saves a record per restaurant in
   `data/restaurants`: menu, name, phone, address, hours and links to its DoorDash,
   Uber Eats or Grubhub page. Every month a background job looks at the site again
   and only pays for a new reading if it changed.

A label counts as **stated** only if the restaurant says it. The AI may add
"probably vegan" or "probably vegetarian" from the ingredients. Those stay out of
results until someone asks for them. It may not guess organic, soy-free, grass-fed
milk, gluten-free or nut-free.

## Before real customers

- **Cost:** reading a new menu costs money, and anyone who can open the server can
  trigger it. `MENU_READS_PER_DAY` caps the total. There is no limit per person yet.
- **Storage:** `data/restaurants` needs a disk that survives restarts.
- **Google's terms:** of what Google returns, only place IDs may be stored. Saved
  records hold only what the restaurant's own site says. Searches still show
  Google's hours first, because they include holidays.
- **Orders:** the app copies the order and calls the restaurant, or opens its site
  or a delivery app. Nothing places the order for you. Delivery apps offer no open
  way to fill a cart. We only know a restaurant is on one if its site links there.
- **Accounts:** none yet. Orders, blocks and menus people add stay in their browser.

## Layout

- `server`: Google, menu reading and storage.
- `src/domain`: hours, search, orders and regions, with no UI.
- `src/data`: calls to the server, and the sample restaurants.
- `src/ui`: React screens and styles.
