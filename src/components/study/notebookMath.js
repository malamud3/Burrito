// The stored text stays intact. Only split it for layout when a line contains a stacked fraction.
export function notebookRows(segments) {
  const rows = [[]];
  const hasFractions = segments.some(segment => segment.type === 'fraction');
  segments.forEach((segment, index) => {
    const lines = segment.type === 'text' && hasFractions
      ? segment.value.split('\n') : [segment.value];
    let offset = 0;
    lines.forEach((text, line) => {
      if (line) rows.push([]);
      rows.at(-1).push({ segment, index, text, line, offset });
      offset += (text?.length || 0) + 1;
    });
  });
  return rows;
}

export function raiseExpression(expression, exponent = '²') {
  const value = expression.trim();
  let depth = 0;
  const wrapped = value.startsWith('(') && value.endsWith(')') &&
    [...value].every((symbol, index) => {
      if (symbol === '(') depth++;
      if (symbol === ')') depth--;
      return depth > 0 || (depth === 0 && index === value.length - 1);
    }) && depth === 0;
  const singleTerm = /^(?:[a-zA-Z]|[0-9]+(?:\.[0-9]+)?)$/.test(value);
  return (wrapped || singleTerm ? value : `(${value})`) + exponent;
}

export function tableRows(cells, columns) {
  return Array.from({ length: cells.length / columns }, (_, row) =>
    cells.slice(row * columns, (row + 1) * columns));
}

export function tableText(cells, columns) {
  if (!cells.some(cell => cell.value.trim())) return '';
  return tableRows(cells, columns).map(row => row.map(cell => cell.value).join('\t')).join('\n');
}
