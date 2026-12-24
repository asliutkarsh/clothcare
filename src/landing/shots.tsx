import { drawing } from '../lib/photos';

/** Photos live next to this file as `photos/<name>.webp`, from Pexels. Anything without one is drawn instead. The dress is the one in the "late" look. */
const files = import.meta.glob<string>('./photos/*.webp', { eager: true, query: '?url', import: 'default' });

type Garment = [name: string, category: string, colour: string];
const garments = {
  trench: ['Everyday Trench', 'Outerwear', 'Sand'], sneakers: ['Court Sneaker', 'Shoes', 'White'], jacket: ['Denim Jacket', 'Outerwear', 'Blue'], cardigan: ['Red Cardigan', 'Tops', 'Red'], loafers: ['Penny Loafers', 'Shoes', 'Cognac'],
  oxford: ['Oxford Shirt', 'Tops', 'Grey'], slip: ['Printed Slip', 'Dresses', 'Green'], jeans: ['Straight Jeans', 'Bottoms', 'Indigo'], cream: ['Cream Shirt', 'Tops', 'Cream'], folded: ['Folded Jeans', 'Bottoms', 'Blue'], denim: ['Wide Jeans', 'Bottoms', 'Navy'],
  boots: ['Chelsea Boots', 'Shoes', 'Brown'], tee: ['Pink Tee', 'Tops', 'Pink'], dress: ['Slip Dress', 'Dresses', 'Olive'], bag: ['Weekend Bag', 'Accessories', 'Cognac'], linen: ['Linen Shirt', 'Tops', 'White'], coat: ['Wool Coat', 'Outerwear', 'Cognac'], trousers: ['Pleated Trousers', 'Bottoms', 'Black'], knit: ['Roll Neck Knit', 'Tops', 'Black'],
} satisfies Record<string, Garment>;
const looks = {
  frost: ['coat', 'knit', 'trousers', 'boots'], desk: ['cream', 'denim', 'loafers', 'bag'], museum: ['trench', 'oxford', 'trousers', 'loafers'], coffee: ['jacket', 'tee', 'jeans', 'sneakers'], harbour: ['trench', 'cream', 'folded', 'boots'], late: ['dress', 'coat', 'boots', 'bag'],
} satisfies Record<string, (keyof typeof garments)[]>;
export type ShotName = keyof typeof garments | keyof typeof looks;

export const photographed = Object.keys(files).length > 0;
const drawn = (g: keyof typeof garments) => drawing(...(garments[g] as Garment), g);

/** A garment, or a whole look in one picture. */
export function Shot({ name, alt = '', eager }: { name: ShotName; alt?: string; eager?: boolean }) {
  const file = files[`./photos/${name === 'dress' ? 'late' : name}.webp`];
  const props = { loading: eager ? 'eager' : 'lazy', decoding: 'async', draggable: false } as const;
  if (file || name in garments) return <img className="shot" data-shot={name} src={file ?? drawn(name as keyof typeof garments)} alt={alt} {...props} />;
  return <span className="shot four" role={alt ? 'img' : undefined} aria-label={alt || undefined}>{looks[name as keyof typeof looks].map((g) => <img key={g} src={drawn(g)} alt="" {...props} />)}</span>;
}
