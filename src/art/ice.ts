/** The outline of the ice block, a little chipped at the corners, and its darker right and bottom side. */
export const BLOCK = 'M22 5L118 9L206 4L280 8L296 30L291 150L298 262L294 372L276 395L150 391L30 397L6 376L9 250L3 140L7 26Z';
export const SIDE = 'M280 8L296 30L291 150L298 262L294 372L276 395L150 391L30 397L6 376L24 370L150 376L268 370L278 358L282 262L276 150L281 34Z';

/** Breaks a block of ice into shards along a slightly crooked grid. */
export interface Shard {
  points: string;
  /** Distance from the middle, 0 to 1. Shards near the middle crack first. */
  far: number;
  dx: number;
  dy: number;
  turn: number;
  shade: number;
}

export function shatter(width: number, height: number, columns: number, rows: number, seed = 11): Shard[] {
  let state = seed;
  const rand = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const cell = { x: width / columns, y: height / rows };
  const corner = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const edgeX = c === 0 || c === columns;
      const edgeY = r === 0 || r === rows;
      return [c * cell.x + (edgeX ? 0 : (rand() - 0.5) * cell.x * 0.75), r * cell.y + (edgeY ? 0 : (rand() - 0.5) * cell.y * 0.75)] as const;
    }),
  );
  const shards: Shard[] = [];
  const add = (points: (readonly [number, number])[]) => {
    const x = points.reduce((sum, [px]) => sum + px, 0) / points.length;
    const y = points.reduce((sum, [, py]) => sum + py, 0) / points.length;
    const [ox, oy] = [(x - width / 2) / (width / 2), (y - height / 2) / (height / 2)];
    shards.push({
      points: points.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' '),
      far: Math.min(1, Math.hypot(ox, oy) / Math.SQRT2),
      dx: ox * (90 + rand() * 120),
      dy: oy * 70 + 160 + rand() * 180,
      turn: (rand() - 0.5) * 200,
      shade: rand(),
    });
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const [a, b, d, e] = [corner[r]![c]!, corner[r]![c + 1]!, corner[r + 1]![c + 1]!, corner[r + 1]![c]!];
      if (rand() < 0.5) {
        add([a, b, d]);
        add([a, d, e]);
      } else {
        add([a, b, e]);
        add([b, d, e]);
      }
    }
  }
  return shards;
}
