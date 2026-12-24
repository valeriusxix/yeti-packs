/** Our own yeti. It guards the pack: the head peeks over the ice and the paws hold on to the top edge. */
const INK = '#10303d';

export const YetiHead = () => (
  <g className="yeti" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
    <g transform="translate(-42 -8)">
    <path
      d="M132 40l-8-34 11-5-7-19 13-4-3-19 14-1 4-17 14 4 10-14 14 9 14-9 10 14 14-4 4 17 14 1-3 19 13 4-7 19 11 5-8 34z"
      fill="#fff"
    />
    <path d="M164 40c-12-8-17-24-12-38 5-13 20-17 32-11 4 2 11 2 15 0 12-6 27-2 32 11 5 14 0 30-12 38z" fill="#a9cfdc" />
    <g className="yeti-eyes" fill={INK} stroke="none">
      <ellipse cx="177" cy="-1" rx="5" ry="6.5" />
      <ellipse cx="207" cy="-1" rx="5" ry="6.5" />
      <circle cx="179" cy="-3.5" r="1.7" fill="#fff" />
      <circle cx="209" cy="-3.5" r="1.7" fill="#fff" />
    </g>
    <path className="yeti-brows" d="M166-13l15 3M219-13l-15 3" fill="none" strokeWidth="4" />
    <path d="M146-37c1-36 91-36 92 0z" fill="#ffb52e" />
    <path d="M176-62c-3 7-4 15-4 23M208-62c3 7 4 15 4 23" fill="none" />
    <rect x="138" y="-43" width="108" height="17" rx="8.5" fill="#ff5a36" />
    <circle cx="192" cy="-68" r="10" fill="#fff" />
    </g>
  </g>
);

const PAW = 'c-5-20 42-20 40 0v15c0 9-12 9-13 0 0 10-13 10-14 0-1 9-13 9-13 0z';
export const YetiPaws = () => (
  <g className="yeti-paws" fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round">
    <path d={`M58 6${PAW}`} />
    <path d={`M202 6${PAW}`} />
  </g>
);
