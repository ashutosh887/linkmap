export type BadgeTone = 'blocked' | 'possible' | 'clear';

export interface BadgeSegment {
  text: string;
  tone: BadgeTone | 'label';
}

const FILL: Record<BadgeSegment['tone'], string> = { label: '#15143a', blocked: '#c42b1c', possible: '#8a4b00', clear: '#17683f' };
const CHAR_WIDTH = 6.6;
const PAD = 16;
const HEIGHT = 24;

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function badgeSvg(number: string, segments: BadgeSegment[]): string {
  const sized = segments.map((segment) => ({ ...segment, width: Math.round(segment.text.length * CHAR_WIDTH + PAD) }));
  const total = sized.reduce((sum, segment) => sum + segment.width, 0);
  const label = `LinkMap screening lead for company ${number}: ${segments.slice(1).map((segment) => segment.text).join(', ')}`;
  let x = 0;
  const parts = sized.map((segment) => {
    const part = `<rect x="${x}" width="${segment.width}" height="${HEIGHT}" fill="${FILL[segment.tone]}"/>` +
      `<text x="${x + segment.width / 2}" y="16" text-anchor="middle">${escapeXml(segment.text)}</text>`;
    x += segment.width;
    return part;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${total}" height="${HEIGHT}" role="img" aria-label="${escapeXml(label)}">` +
    `<title>${escapeXml(label)}</title><clipPath id="r"><rect width="${total}" height="${HEIGHT}" rx="3"/></clipPath>` +
    `<g clip-path="url(#r)" fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">${parts.join('')}</g></svg>`;
}

export const badgeDataUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function badgeSnippets(number: string, svg: string, link: string, alt: string): { markdown: string; html: string } {
  const url = badgeDataUrl(svg);
  return {
    markdown: `[![${alt}](${url})](${link})`,
    html: `<a href="${link}"><img src="${url}" alt="${escapeXml(alt)}" height="24"></a>`,
  };
}
