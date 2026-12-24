/** Clothes most people own something like, to start a wardrobe with a few taps. They are drawn until there is a photo. */
type Basic = [name: string, colour: string];
export const basics: Record<string, Basic[]> = {
  Tops: [['White T-shirt', 'White'], ['Black T-shirt', 'Black'], ['Grey T-shirt', 'Grey'], ['White Shirt', 'White'], ['Blue Shirt', 'Blue'], ['Polo', 'Navy'], ['Blouse', 'Cream'], ['Kurta', 'Sand'], ['Knit Jumper', 'Oat'], ['Hoodie', 'Grey'], ['Cardigan', 'Burgundy'], ['Roll Neck', 'Black']],
  Bottoms: [['Blue Jeans', 'Indigo'], ['Black Jeans', 'Black'], ['Chinos', 'Sand'], ['Black Trousers', 'Black'], ['Grey Trousers', 'Grey'], ['Joggers', 'Grey'], ['Shorts', 'Olive'], ['Midi Skirt', 'Burgundy'], ['Leggings', 'Black']],
  Outerwear: [['Denim Jacket', 'Blue'], ['Leather Jacket', 'Black'], ['Blazer', 'Navy'], ['Trench Coat', 'Sand'], ['Wool Coat', 'Grey'], ['Puffer Jacket', 'Olive'], ['Raincoat', 'Yellow']],
  Dresses: [['Black Dress', 'Black'], ['Summer Dress', 'Yellow'], ['Shirt Dress', 'Blue'], ['Jumpsuit', 'Olive'], ['Saree', 'Red']],
  Shoes: [['White Sneakers', 'White'], ['Running Shoes', 'Blue'], ['Black Boots', 'Black'], ['Loafers', 'Cognac'], ['Sandals', 'Brown'], ['Heels', 'Black']],
  Accessories: [['Brown Belt', 'Brown'], ['Black Bag', 'Black'], ['Tote Bag', 'Cream'], ['Scarf', 'Grey'], ['Beanie', 'Navy']],
};

const near: [RegExp, string][] = [
  [/^Asia\/(Kolkata|Calcutta)$/, 'INR'], [/^Asia\/Dubai$/, 'AED'], [/^Europe\/(London|Belfast)$/, 'GBP'], [/^Europe\/Copenhagen$/, 'DKK'], [/^Europe\/Oslo$/, 'NOK'], [/^Europe\/Stockholm$/, 'SEK'], [/^Europe\/Zurich$/, 'CHF'], [/^Europe\/Warsaw$/, 'PLN'],
  [/^Europe\/(Amsterdam|Athens|Berlin|Bratislava|Brussels|Dublin|Helsinki|Lisbon|Ljubljana|Luxembourg|Madrid|Malta|Paris|Riga|Rome|Tallinn|Vienna|Vilnius|Zagreb)$/, 'EUR'],
  [/^Asia\/Tokyo$/, 'JPY'], [/^Asia\/Seoul$/, 'KRW'], [/^Asia\/Shanghai$/, 'CNY'], [/^Asia\/Singapore$/, 'SGD'], [/^Australia\//, 'AUD'], [/^Pacific\/Auckland$/, 'NZD'], [/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina)$/, 'CAD'], [/^Africa\/Johannesburg$/, 'ZAR'],
];
/** The currency people most likely think in, from where their clock is set. */
export const likelyCurrency = (zone: string) => near.find(([re]) => re.test(zone))?.[1] ?? 'USD';
