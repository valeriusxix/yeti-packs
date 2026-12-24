import { CATALOG, formatAmount, type CardId, type RiskLevel } from '../shared/catalog.js';
import { whyFor, type PackWords } from '../shared/words.js';
import { CardArt } from './art/CardArt.js';

const RISK: Record<RiskLevel, string> = { low: 'Low risk', medium: 'Medium risk', high: 'High risk' };

interface CardProps {
  id: CardId;
  amount: bigint;
  words: PackWords | null;
  /** Where this card sits in the row, for the way it lands. */
  index?: number;
}

export function Card({ id, amount, words, index = 0 }: CardProps) {
  const { name, unit, decimals, risk, riskNote } = CATALOG[id];
  return (
    <article className={`card card-${id}`} style={{ '--i': index } as React.CSSProperties}>
      <div className="card-art">
        <CardArt id={id} />
      </div>
      <h3>{name}</h3>
      <p className="card-amount">
        {formatAmount(amount, decimals)} <span>{unit}</span>
      </p>
      <p className="card-why">{whyFor(words, id)}</p>
      <p className={`card-risk risk-${risk}`}>
        <strong>{RISK[risk]}.</strong> {riskNote}
      </p>
    </article>
  );
}
