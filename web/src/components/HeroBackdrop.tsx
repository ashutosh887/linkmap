const NODES: [number, number][] = [
  [80, 90], [260, 60], [420, 150], [610, 80], [790, 170], [980, 90], [1160, 150],
  [150, 260], [340, 300], [540, 250], [720, 330], [900, 270], [1080, 320], [1260, 250],
  [60, 440], [250, 470], [460, 420], [650, 500], [840, 440], [1030, 490], [1220, 430],
];
const EDGES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [0, 7], [1, 8], [2, 9], [3, 9], [4, 10], [5, 11], [6, 12], [6, 13],
  [7, 8], [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [7, 14], [8, 15], [9, 16], [10, 17], [11, 18], [12, 19], [13, 20],
  [14, 15], [15, 16], [16, 17], [17, 18], [18, 19], [19, 20],
];

export function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="bg-grid mask-fade absolute inset-0" />
      <svg viewBox="0 0 1320 560" preserveAspectRatio="xMidYMid slice" className="mask-fade absolute inset-x-0 top-0 h-full w-full text-foreground/15">
        <g className="drift">
          {EDGES.map(([from, to]) => {
            const [x1, y1] = NODES[from]!;
            const [x2, y2] = NODES[to]!;
            return <line key={`${from}-${to}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth="1" />;
          })}
          {NODES.map(([cx, cy], index) => (
            <rect
              key={`${cx}-${cy}`}
              x={cx - 4}
              y={cy - 4}
              width="8"
              height="8"
              rx="1.5"
              className={index % 5 === 2 ? 'pulse-node fill-primary/60' : 'fill-background'}
              stroke="currentColor"
              strokeWidth="1"
              style={index % 5 === 2 ? { animationDelay: `${index * 0.4}s` } : undefined}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
