import { useId } from 'react';
import { GRAPH_WIDTH as W, GRAPH_HEIGHT as H } from '../../core/constants/graphWindow';

export default function GraphAxes({ scale, grid }) {
  const { x, y, gridWidth, gridHeight, xTicks, yTicks } = scale;
  const originX = x(0);
  const originY = y(0);
  const minor = useId();
  const major = useId();
  const { minorWidth: mx, minorHeight: my } = scale;
  // Keep coordinate labels at the edge when an axis is outside the magnified area.
  const xLabelY = Math.min(H - 8, Math.max(16, originY > H - 24 ? originY - 10 : originY + 17));
  const right = originX < 44;
  const yLabelX = right ? Math.max(8, originX + 9) : Math.min(W - 8, originX - 9);
  return <>
    <defs>
      <pattern id={minor} width={mx} height={my} patternUnits="userSpaceOnUse">
        <path d={`M ${mx} 0 H 0 V ${my}`} className="renato-grid-line" />
      </pattern>
      <pattern id={major} width={gridWidth} height={gridHeight} patternUnits="userSpaceOnUse"
        patternTransform={`translate(${originX} ${originY})`}>
        <rect width={gridWidth} height={gridHeight} fill={`url(#${minor})`} />
        <path d={`M ${gridWidth} 0 H 0 V ${gridHeight}`} className="renato-grid-major-line" />
      </pattern>
    </defs>
    {grid && <rect width={W} height={H} fill={`url(#${major})`} />}
    {originY >= 0 && originY <= H && <g transform={`translate(0 ${originY})`}>
      <line x1="15" x2="685" y1="0" y2="0" className="renato-axis" />
      <path d="M690 0l-10 -5v10z M10 0l10 -5v10z" className="renato-axis-arrow" />
      <text x="675" y={originY < 24 ? 28 : -11} className="renato-axis-label">x</text>
      {xTicks.map(v => <line key={v} x1={x(v)} x2={x(v)} y1="-4" y2="4" className="renato-tick" />)}
    </g>}
    {originX >= 0 && originX <= W && <g transform={`translate(${originX} 0)`}>
      <line y1="12" y2="408" x1="0" x2="0" className="renato-axis" />
      <path d="M0 7l-5 10h10z M0 413l-5 -10h10z" className="renato-axis-arrow" />
      <text x={originX > W - 25 ? -24 : 11} y="22" className="renato-axis-label">y</text>
      {yTicks.map(v => <line key={v} x1="-4" x2="4" y1={y(v)} y2={y(v)} className="renato-tick" />)}
    </g>}
    {originX > 24 && originX < W - 24 && originY > 24 && originY < H - 24 &&
      <text x={originX - 9} y={originY + 17} textAnchor="end" className="renato-tick-label">0</text>}
    {xTicks.map(v => <text key={v} x={x(v)} y={xLabelY} textAnchor="middle" className="renato-tick-label">{v}</text>)}
    {yTicks.map(v => <text key={v} x={yLabelX} y={y(v) + 4} textAnchor={right ? 'start' : 'end'} className="renato-tick-label">{v}</text>)}
  </>;
}
