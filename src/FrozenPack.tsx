import { useMemo, type CSSProperties } from 'react';
import { shatter } from './art/ice.js';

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

/** A booster pack frozen in a block of ice. Three hits break it. */
export function FrozenPack({ title, to, hits, onHit, busy }: Props) {
  const shards = useMemo(() => shatter(W, H, 4, 5), []);
  const broken = hits >= HITS;
  const body = (
    <>
      <span className="pack" aria-hidden="true">
        <span className="pack-crimp" />
        <span className="pack-title">{title}</span>
        {to ? <span className="pack-to">For {to}</span> : null}
        <span className="pack-foot">Yeti Packs</span>
        <span className="pack-crimp" />
      </span>
      <svg className="ice" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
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
                  fillOpacity: cracked ? 0.42 + shard.shade * 0.36 : 0.5 + shard.shade * 0.08,
                } as CSSProperties
              }
            />
          );
        })}
        {broken ? null : <path className="ice-shine" d="M26 60C24 40 34 26 56 24M24 120V84M244 372c18 0 30-10 32-30" />}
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
