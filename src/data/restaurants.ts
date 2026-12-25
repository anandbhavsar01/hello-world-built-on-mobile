import type { Course, Diet, MenuItem, OpeningHours, Restaurant, Variant } from '../domain/types';

/*
 * Made-up sample restaurants. To use real ones, replace this array with a call
 * to your own backend that returns the same `Restaurant` shape.
 */

const CODES: Record<string, Diet> = {
  V: 'vegan',
  G: 'vegetarian',
  O: 'organic',
  S: 'soy-free',
  M: 'grass-fed-milk',
  W: 'gluten-free',
  N: 'nut-free',
};
const diets = (codes: string): Diet[] => [...codes].map((c) => CODES[c]!);
const slug = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

type Choice = [label: string, price: number, codes: string];

function dish(course: Course, name: string, description: string, ...choices: [Choice, ...Choice[]]): MenuItem {
  const variants = choices.map(([label, price, codes]): Variant => ({ id: slug(label) || 'only', label, price, diets: diets(codes) }));
  return { id: slug(name), name, description, course, variants: variants as [Variant, ...Variant[]] };
}

const daily = (...hours: OpeningHours[]): OpeningHours[][] => Array.from({ length: 7 }, () => hours);
const closedOn = (days: number[], hours: OpeningHours[][]) => hours.map((h, day) => (days.includes(day) ? [] : h));

export const restaurants: Restaurant[] = [
  {
    id: 'fennel-street', name: 'Fennel Street Kitchen', cuisine: 'Plant-based bowls', address: '214 Fennel St', phone: '555-0114', miles: 0.4,
    kitchen: 'vegan', hours: daily(['10:00', '21:30']), pickup: true, delivery: { fee: 299, minimum: 1500 }, partners: ['doordash', 'ubereats'],
    menu: [
      dish('plates', 'Roasted squash bowl', 'Squash, black rice, kale and pumpkin seed dressing', ['', 1450, 'VOSWN']),
      dish('handhelds', 'Chickpea shawarma wrap', 'Spiced chickpeas, pickles and garlic sauce in flatbread', ['', 1295, 'VSN']),
      dish('plates', 'Miso tofu bowl', 'Grilled tofu, greens and brown rice', ['', 1395, 'VON']),
      dish('plates', 'Cashew mac', 'Baked macaroni in cashew cheese sauce', ['', 1250, 'VS']),
      dish('noodles', 'Green lentil soup', 'Lentils, lemon and spinach', ['', 750, 'VOSWN']),
    ],
  },
  {
    id: 'honeycomb-cafe', name: 'Honeycomb Café', cuisine: 'Café and bakery', address: '31 Alder Ave', phone: '555-0131', miles: 0.6,
    kitchen: 'nearly-vegan', kitchenNote: 'Everything is vegan except the honey in the chai and the honey cake.',
    hours: daily(['07:00', '18:00']), pickup: true, partners: ['doordash'],
    menu: [
      dish('drinks', 'Latte', 'Double espresso with steamed plant milk', ['Oat milk', 525, 'VOSN'], ['Almond milk', 525, 'VSW'], ['Soy milk', 495, 'VWN']),
      dish('drinks', 'Honey chai', 'Black tea, spices, oat milk and local honey', ['', 550, 'GOSN']),
      dish('sweets', 'Honey cake', 'Olive oil sponge soaked in honey', ['', 600, 'GSN']),
      dish('sweets', 'Cinnamon bun', 'Sourdough bun with maple icing', ['', 475, 'VSN']),
      dish('breakfast', 'Smashed avocado toast', 'Seeded sourdough, avocado and chili', ['', 1100, 'VOSN']),
    ],
  },
  {
    id: 'night-owl', name: 'Night Owl Diner', cuisine: 'American diner', address: '900 Station Rd', phone: '555-0190', miles: 1.1,
    kitchen: 'any', hours: daily(['00:00', '24:00']), pickup: true, delivery: { fee: 399, minimum: 1200 }, partners: ['doordash', 'ubereats', 'grubhub'],
    menu: [
      dish('handhelds', 'Cheeseburger', 'Beef patty, American cheese, pickles and fries', ['', 1495, 'N'], ['Black bean patty', 1495, 'GN'], ['Black bean patty, no cheese', 1395, 'VSN']),
      dish('breakfast', 'Buttermilk pancakes', 'Three pancakes with maple syrup', ['', 1050, 'GN']),
      dish('breakfast', 'Veggie omelette', 'Eggs, peppers, onion and cheddar', ['', 1195, 'GSWN']),
      dish('breakfast', 'Tofu scramble', 'Turmeric tofu, peppers and hash browns', ['', 1150, 'VWN']),
      dish('drinks', 'Milkshake', 'Hand-spun vanilla or chocolate', ['Dairy', 695, 'GWN'], ['Oat', 795, 'VSN']),
      dish('sides', 'Sweet potato fries', 'With smoked salt', ['', 550, 'VSWN']),
    ],
  },
  {
    id: 'hilltop-creamery', name: 'Hilltop Creamery', cuisine: 'Ice cream and coffee', address: '8 Orchard Ln', phone: '555-0108', miles: 0.9,
    kitchen: 'vegetarian', hours: daily(['09:00', '22:30']), pickup: true, partners: ['ubereats'],
    menu: [
      dish('drinks', 'Latte', 'Double espresso with steamed milk', ['Grass-fed whole milk', 550, 'GOSMWN'], ['Oat milk', 575, 'VOSN']),
      dish('sweets', 'Sweet cream cone', 'Two scoops made with grass-fed milk', ['Waffle cone', 650, 'GOSMN'], ['Cup', 600, 'GOSMWN']),
      dish('sweets', 'Strawberry sorbet', 'Strawberries, cane sugar and lemon', ['', 575, 'VOSWN']),
      dish('breakfast', 'Yogurt and granola', 'Grass-fed yogurt, almond granola and berries', ['', 850, 'GOSM']),
      dish('drinks', 'Glass of milk', 'Cold, non-homogenized and grass-fed', ['Whole', 350, 'GOSMWN']),
    ],
  },
  {
    id: 'golden-ladle', name: 'The Golden Ladle', cuisine: 'Indian', address: '57 Market St', phone: '555-0157', miles: 1.4,
    kitchen: 'vegetarian', hours: daily(['11:30', '14:30'], ['17:00', '23:00']), pickup: true, delivery: { fee: 349, minimum: 2000 }, partners: ['doordash', 'grubhub'],
    menu: [
      dish('plates', 'Saag paneer', 'Spinach with house paneer from grass-fed milk', ['', 1550, 'GSMWN']),
      dish('plates', 'Chana masala', 'Chickpeas in tomato, ginger and spices', ['', 1350, 'VSWN']),
      dish('plates', 'Masala dosa', 'Crisp rice crepe with spiced potato and coconut chutney', ['', 1295, 'VSWN']),
      dish('plates', 'Vegetable korma', 'Mixed vegetables in cashew cream', ['', 1450, 'VSW']),
      dish('drinks', 'Mango lassi', 'Mango and grass-fed yogurt', ['', 550, 'GSMWN']),
    ],
  },
  {
    id: 'koji-corner', name: 'Koji Corner', cuisine: 'Ramen', address: '120 Harbor Way', phone: '555-0120', miles: 1.7,
    kitchen: 'any', hours: closedOn([1], daily(['17:00', '01:00'])), pickup: true, partners: ['doordash', 'ubereats'],
    menu: [
      dish('noodles', 'Tonkotsu ramen', 'Pork broth, chashu and a soft egg', ['', 1695, 'N']),
      dish('noodles', 'Mushroom shoyu ramen', 'Kombu and shiitake broth with noodles', ['', 1595, 'VN']),
      dish('noodles', 'Salt broth ramen', 'Clear vegetable broth, corn and greens, made without soy', ['', 1550, 'VSN']),
      dish('sides', 'Vegetable gyoza', 'Six pan-fried dumplings', ['', 850, 'VN']),
      dish('sides', 'Karaage', 'Fried chicken thigh with lemon', ['', 950, 'WN']),
    ],
  },
  {
    id: 'casa-azulejo', name: 'Casa Azulejo', cuisine: 'Mexican', address: '66 Mission Row', phone: '555-0166', miles: 0.8,
    kitchen: 'any', hours: daily(['11:00', '02:00']), pickup: true, delivery: { fee: 249, minimum: 1200 }, partners: ['doordash', 'ubereats', 'grubhub'],
    menu: [
      dish('handhelds', 'Burrito', 'Rice, black beans, salsa and guacamole', ['Carnitas', 1295, 'SN'], ['Roasted vegetables', 1195, 'VSN'], ['Soy chorizo', 1245, 'VN']),
      dish('handhelds', 'Tacos al pastor', 'Three corn tortillas, pork and pineapple', ['', 1195, 'SWN']),
      dish('handhelds', 'Jackfruit tacos', 'Three corn tortillas, jackfruit and pickled onion', ['', 1150, 'VSWN']),
      dish('handhelds', 'Quesadilla', 'Oaxaca cheese and poblano peppers', ['', 1050, 'GSN']),
      dish('sides', 'Chips and jalapeño salsa', 'Fried to order', ['', 450, 'VSWN']),
    ],
  },
  {
    id: 'slow-oven', name: 'Slow Oven Pizza', cuisine: 'Pizza', address: '340 Mill St', phone: '555-0134', miles: 2.0,
    kitchen: 'any', hours: closedOn([1, 2], daily(['12:00', '23:30'])), pickup: true, delivery: { fee: 0, minimum: 2500 }, partners: ['grubhub'],
    menu: [
      dish('pizza', 'Margherita', 'Organic tomato, basil and grass-fed mozzarella', ['', 1650, 'GOSMN'], ['Cashew mozzarella', 1750, 'VOS']),
      dish('pizza', 'Sausage and fennel', 'Pork sausage and grass-fed mozzarella', ['', 1895, 'SMN']),
      dish('pizza', 'Marinara', 'Tomato, garlic and oregano, no cheese', ['', 1395, 'VOSN']),
      dish('sides', 'Little gem salad', 'Lemon, olive oil and radish', ['', 995, 'VOSWN']),
    ],
  },
  {
    id: 'harbor-pho', name: 'Harbor Pho House', cuisine: 'Vietnamese', address: '12 Quay St', phone: '555-0112', miles: 1.9,
    kitchen: 'any', hours: daily(['10:00', '22:00']), pickup: true, partners: ['doordash'],
    menu: [
      dish('noodles', 'Beef pho', 'Rice noodles, brisket and herbs in bone broth', ['', 1495, 'SWN']),
      dish('noodles', 'Vegetable pho', 'Rice noodles and mushrooms in star anise broth', ['With tofu', 1395, 'VWN'], ['Without tofu', 1295, 'VSWN']),
      dish('sides', 'Summer rolls', 'Rice paper, herbs and peanut sauce', ['Shrimp', 895, 'W'], ['Avocado', 850, 'VW']),
      dish('handhelds', 'Lemongrass tofu banh mi', 'Crisp baguette, pickles and chili', ['', 1095, 'VN']),
    ],
  },
  {
    id: 'olive-and-ember', name: 'Olive and Ember', cuisine: 'Mediterranean', address: '77 Chapel St', phone: '555-0177', miles: 2.6,
    kitchen: 'any', hours: closedOn([0], daily(['11:00', '22:30'])), pickup: true, delivery: { fee: 499, minimum: 2000 }, partners: ['ubereats', 'doordash'],
    menu: [
      dish('plates', 'Falafel plate', 'Falafel, hummus, tabbouleh and pita', ['', 1450, 'VSN'], ['Rice instead of pita', 1450, 'VSWN']),
      dish('plates', 'Lamb kofta', 'Charcoal-grilled lamb with grass-fed yogurt', ['', 1950, 'SMWN']),
      dish('sides', 'Halloumi salad', 'Grilled halloumi, watermelon and mint', ['', 1395, 'GSWN']),
      dish('sides', 'Baba ghanoush', 'Smoked eggplant and tahini', ['', 850, 'VOSWN']),
    ],
  },
  {
    id: 'moonrise-greens', name: 'Moonrise Greens', cuisine: 'Late-night plant-based', address: '5 Foundry Yard', phone: '555-0105', miles: 1.3,
    kitchen: 'vegan', hours: daily(['16:00', '03:00']), pickup: true, delivery: { fee: 349, minimum: 1000 }, partners: ['doordash', 'ubereats'],
    menu: [
      dish('handhelds', 'Crispy mushroom burger', 'Oyster mushrooms, slaw and pickles', ['', 1395, 'VSN']),
      dish('sides', 'Loaded fries', 'Walnut chili, scallion and cashew cream', ['', 1095, 'VSW']),
      dish('noodles', 'Peanut noodles', 'Cold wheat noodles, cucumber and sesame', ['', 1195, 'V']),
      dish('sweets', 'Coconut soft serve', 'Organic coconut milk and sea salt', ['', 595, 'VOSWN']),
    ],
  },
];
