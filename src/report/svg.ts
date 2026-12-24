/** A static badge. Only numbers and a fixed grade letter are interpolated. */
export function renderBadge(score: number, grade: string): string {
  const color = score >= 80 ? '#2e7d32' : score >= 60 ? '#a15c00' : '#c62828';
  const value = `${score}/100 ${grade}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="178" height="20" role="img" aria-label="repo health: ${value}">
  <title>repo health: ${value}</title>
  <clipPath id="r"><rect width="178" height="20" rx="3"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="90" height="20" fill="#444"/>
    <rect x="90" width="88" height="20" fill="${color}"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
    <text x="45" y="14">repo health</text>
    <text x="134" y="14">${value}</text>
  </g>
</svg>
`;
}
