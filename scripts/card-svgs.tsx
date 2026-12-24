/** Writes the pictures that wallets show for each card into public/cards. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { CARD_IDS, CATALOG } from '../shared/catalog.js';
import { CardArt } from '../src/art/CardArt.js';

mkdirSync('public/cards', { recursive: true });
for (const id of CARD_IDS) {
  const { name, risk } = CATALOG[id];
  const art = renderToStaticMarkup(<CardArt id={id} />).replace(/^<svg[^>]*>|<\/svg>$/g, '');
  const ink = '#10303d';
  writeFileSync(
    `public/cards/${id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 392" font-family="'Hanken Grotesk',Helvetica,Arial,sans-serif" fill="${ink}">
<rect width="280" height="392" rx="22" fill="#fff"/><rect x="1.5" y="1.5" width="277" height="389" rx="20.5" fill="none" stroke="${ink}" stroke-width="3"/>
<clipPath id="a"><rect x="16" y="16" width="248" height="196" rx="12"/></clipPath><g clip-path="url(#a)"><svg x="16" y="16" width="248" height="196" viewBox="0 0 240 180" preserveAspectRatio="xMidYMid slice">${art}</svg></g>
<rect x="16" y="16" width="248" height="196" rx="12" fill="none" stroke="${ink}" stroke-width="3"/>
<text x="20" y="258" font-size="28" font-weight="800">${name}</text>
<text x="20" y="288" font-size="16">Yeti Packs, Sui test network</text>
<path d="M16 326h248" stroke="${ink}" stroke-width="2"/><text x="20" y="358" font-size="16" font-weight="700">${risk === 'low' ? 'Low' : risk === 'medium' ? 'Medium' : 'High'} risk. Play money.</text>
</svg>\n`,
  );
}
