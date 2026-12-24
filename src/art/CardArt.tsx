import type { CardId } from '../../shared/catalog.js';

/**
 * Each card is a piece of winter weather that behaves like the thing it holds.
 * An icicle grows slowly, an igloo keeps steady, a snowball gets away from you.
 */
const Icicles = () => (
  <>
    <rect width="240" height="180" fill="#0d3a4b" />
    <path d="M0 180V96c30 10 44 40 80 44s52-22 88-14 50 26 72 22v32z" fill="#0a2f3e" />
    <circle cx="188" cy="52" r="58" fill="#14526a" />
    <circle cx="188" cy="52" r="34" fill="#1d6c88" />
    <path d="M0 0h240v20c-14 8-22 3-34 7s-18 12-32 8-20-9-36-5-26 12-42 7-20-10-36-6-26 9-38 4S8 30 0 26z" fill="#dff5f8" />
    <path d="M28 24c6 0 14 1 20-1-1 26-5 46-10 58-5-14-9-34-10-57z" fill="#a9dfe9" />
    <path d="M66 28c8 2 18 2 27-1-1 44-7 82-13 104-7-24-13-60-14-103z" fill="#c8eef4" />
    <path d="M80 131c-3-22-5-60-4-102h8c1 38-1 78-4 102z" fill="#fff" opacity=".75" />
    <path d="M118 31c5 1 13 0 18-1 0 20-4 38-8 48-5-11-9-28-10-47z" fill="#8fd0dd" />
    <path d="M150 34c7 2 15 2 22 0-1 32-6 58-11 74-6-17-10-44-11-74z" fill="#b9e7ef" />
    <path d="M161 108c-2-18-3-46-2-73h5c1 28-1 55-3 73z" fill="#fff" opacity=".7" />
    <path d="M202 27c4 1 11 0 15-2 0 16-3 30-7 39-4-9-7-22-8-37z" fill="#8fd0dd" />
    <path d="M80 141c5 7 7 10 7 14a7 7 0 0 1-14 0c0-4 2-7 7-14z" fill="#ffd166" />
    <g stroke="#dff5f8" strokeWidth="2" strokeLinecap="round" opacity=".55">
      <path d="M102 60h8M102 82h12M102 104h8M102 126h12" />
    </g>
  </>
);

const Igloo = () => (
  <>
    <rect width="240" height="180" fill="#bfe3cf" />
    <circle cx="52" cy="46" r="20" fill="#fff6d6" />
    <path d="M0 112c34-22 58-20 88-6s58 8 86-8 48-12 66-4v86H0z" fill="#9fd0b6" />
    <path d="M0 140c40-14 90-10 128-10s84 0 112 8v42H0z" fill="#f4fbf6" />
    <path d="M62 146c0-46 30-74 66-74s66 28 66 74c-20 8-112 8-132 0z" fill="#fff" />
    <path d="M194 146c0-46-30-74-66-74 26 10 40 38 40 79 11-1 21-3 26-5z" fill="#d5ece0" />
    <g fill="none" stroke="#7fb79b" strokeWidth="2.5" strokeLinecap="round">
      <path d="M62 146c0-46 30-74 66-74s66 28 66 74" />
      <path d="M69 116c30 8 88 8 118 0M86 90c20 6 64 6 84 0" />
      <path d="M104 94l-6 24M152 94l6 24M128 73v21M84 118l-4 28M176 118l4 28" />
    </g>
    <path d="M104 152v-14c0-15 10-25 24-25s24 10 24 25v14z" fill="#f4fbf6" stroke="#7fb79b" strokeWidth="2.5" />
    <path d="M113 152v-13c0-10 6-17 15-17s15 7 15 17v13z" fill="#ff9f43" />
    <path d="M118 152v-10c0-7 4-12 10-12s10 5 10 12v10z" fill="#ffd166" />
    <path d="M206 142v-34M206 108l16 5-16 6" fill="#ff5a36" stroke="#24505a" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
  </>
);

const Snowball = () => (
  <>
    <rect width="240" height="180" fill="#ffb52e" />
    <path d="M0 0h240v58C160 40 90 70 0 34z" fill="#ffc957" />
    <path d="M0 62l240 104v14H0z" fill="#fff" />
    <path d="M0 62l240 104v-8L0 48z" fill="#ffe7b3" opacity=".7" />
    <path d="M22 86c10 8 20 2 30 10M8 104c14 6 24 4 40 14M60 126c14 4 22 4 36 14" stroke="#e8d6b0" strokeWidth="3" fill="none" strokeLinecap="round" />
    <g stroke="#c4541d" strokeWidth="4" strokeLinecap="round">
      <path d="M30 22l34 15M14 40l44 19M72 14l22 10" />
    </g>
    <path d="M150 38l34-26 6 8-32 26z" fill="#ff5a36" />
    <path d="M86 118l-26 22-7-7 26-24z" fill="#2b6f86" />
    <circle cx="138" cy="84" r="50" fill="#fff" />
    <path d="M138 134a50 50 0 0 0 47-67c4 34-24 58-58 56-14-1-26-8-33-17a50 50 0 0 0 44 28z" fill="#cfe6ee" />
    <path d="M112 62c8-10 20-14 30-12M160 100c-6 8-14 12-24 12M104 88c0 6 2 10 5 14" stroke="#9cc6d4" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    <path d="M176 60l30-10 4 11-31 10z" fill="#24505a" />
    <path d="M206 50c8-3 12-1 14 4s-1 9-9 11z" fill="#24505a" />
    <path d="M118 128l-4 30 11 2 4-28z" fill="#ff5a36" />
    <circle cx="196" cy="118" r="6" fill="#fff" />
    <circle cx="212" cy="104" r="4" fill="#fff" />
    <circle cx="204" cy="134" r="3.5" fill="#fff" />
  </>
);

const ART: Record<CardId, () => React.JSX.Element> = { stake: Icicles, dollar: Igloo, lofi: Snowball };

export const ART_LABEL: Record<CardId, string> = {
  stake: 'An icicle growing drip by drip',
  dollar: 'An igloo with a warm light inside',
  lofi: 'A runaway snowball rolling downhill',
};

export function CardArt({ id }: { id: CardId }) {
  const Art = ART[id];
  return (
    <svg viewBox="0 0 240 180" role="img" aria-label={ART_LABEL[id]} preserveAspectRatio="xMidYMid slice">
      <Art />
    </svg>
  );
}
