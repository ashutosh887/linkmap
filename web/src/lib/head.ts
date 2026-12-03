import { ORIGIN, type RouteMeta } from './routes';

const upsert = (selector: string, make: () => HTMLElement, value: string, attribute: string) => {
  let node = document.head.querySelector<HTMLElement>(selector);
  if (!node) {
    node = make();
    document.head.append(node);
  }
  node.setAttribute(attribute, value);
};

const meta = (attribute: 'name' | 'property', key: string, value: string) =>
  upsert(`meta[${attribute}="${key}"]`, () => {
    const node = document.createElement('meta');
    node.setAttribute(attribute, key);
    return node;
  }, value, 'content');

export function applyHead(route: RouteMeta) {
  const url = `${ORIGIN}${route.path}`;
  document.title = route.title;
  meta('name', 'description', route.description);
  meta('property', 'og:title', route.title);
  meta('property', 'og:description', route.description);
  meta('property', 'og:url', url);
  meta('name', 'twitter:title', route.title);
  meta('name', 'twitter:description', route.description);
  const image = `${ORIGIN}${route.image ?? '/og.png'}`;
  meta('property', 'og:image', image);
  meta('name', 'twitter:image', image);
  upsert('link[rel="canonical"]', () => {
    const node = document.createElement('link');
    node.setAttribute('rel', 'canonical');
    return node;
  }, url, 'href');
}
