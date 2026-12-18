import { tableRows } from '../study/notebookMath';
import { hasValidNotebookSegments } from '../../core/processEvidence';
import '../../styles/process.css';

export default function SubmittedPage({ box, highlight }) {
  if (!hasValidNotebookSegments(box.segments)) {
    return <blockquote dir="auto">{box.text || 'דף ריק'}</blockquote>;
  }
  if (Number.isInteger(box.tableColumns) && box.tableColumns > 0) {
    return <div className="research-scroll">
      <table className="evidence-grid" dir="ltr"><tbody>
        {tableRows(box.segments, box.tableColumns).map(row => <tr key={row[0].id}>
          {row.map(cell => <td dir="auto" key={cell.id}
            className={highlight === cell.id ? 'evidence-focus' : undefined}>{cell.value}</td>)}
        </tr>)}
      </tbody></table>
    </div>;
  }
  return <div className="evidence-text" dir="ltr">
    {box.segments.map(s => s.type === 'fraction'
      ? <span className={`evidence-fraction${highlight === s.id ? ' evidence-focus' : ''}`} key={s.id}>
          <span>{s.numerator || '□'}</span>
          <span>{s.denominator || '□'}</span>
        </span>
      : <bdi key={s.id}>{s.value}</bdi>)}
  </div>;
}
