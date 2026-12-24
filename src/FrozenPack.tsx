import { useId, useMemo, type CSSProperties } from 'react';
import { BLOCK, SIDE, shatter } from './art/ice.js';

export const HITS = 3;
const [W, H] = [300, 400];

interface Props {
  title: string;
  to?: string;
  /** How many times the ice has been hit, 0 to HITS. */
  hits: number;
  onHit?: () => void;
  busy?: boolean;
}

/** A booster pack frozen in a block of ice, with Lofi leaning back behind it. Three hits break it. */
export function FrozenPack({ title, to, hits, onHit, busy }: Props) {
  const shards = useMemo(() => shatter(W, H, 4, 5), []);
  const broken = hits >= HITS;
  const clip = useId();
  const body = (
    <>
      <svg className="ice ice-back" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <image className="lofi" href="/lofi.webp" x="42" y="-124" width="210" height="171" />
        <path className="block" d={BLOCK} />
        <path className="block-side" d={SIDE} />
      </svg>
      <span className="pack" aria-hidden="true">
        <span className="pack-crimp" />
        <span className="pack-title">{title}</span>
        {to ? <span className="pack-to">For {to}</span> : null}
        <span className="pack-foot">Yeti Packs</span>
        <span className="pack-crimp" />
      </span>
      <svg className="ice" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <clipPath id={clip}>
          <path d={BLOCK} />
        </clipPath>
        <g clipPath={broken ? undefined : `url(#${clip})`}>
          {shards.map((shard, i) => {
            const cracked = hits > 0 && shard.far < hits / HITS + 0.08;
            return (
              <polygon
                key={i}
                points={shard.points}
                className={cracked ? 'shard cracked' : 'shard'}
                style={
                  {
                    '--dx': `${shard.dx}px`,
                    '--dy': `${shard.dy}px`,
                    '--turn': `${shard.turn}deg`,
                    '--wait': `${Math.round(shard.far * 90)}ms`,
                    fillOpacity: broken ? 0.9 : cracked ? 0.26 + shard.shade * 0.4 : 0.12 + shard.shade * 0.2,
                  } as CSSProperties
                }
              />
            );
          })}
        </g>
        {broken ? null : (
          <>
            <path className="ice-shine" d="M22 92V62c0-14 6-24 20-28M22 130v-14" />
            <path className="block-edge" d={BLOCK} />
          </>
        )}
      </svg>
    </>
  );
  const className = `frozen hits-${Math.min(hits, HITS)}${broken ? ' broken' : ''}`;
  if (!onHit) return <div className={className}>{body}</div>;
  return (
    <button type="button" className={className} onClick={onHit} disabled={broken || busy} aria-label={`Crack the ice around ${title}. ${HITS - hits} more to go.`}>
      {body}
    </button>
  );
}
