/** SVG placeholders used by the demo seed data (gauge proof photos, walk-around photos, signatures). */
const uri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

export function gaugeSvg(tread: number) {
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><rect width="240" height="160" fill="#1e2a35"/><rect x="20" y="95" width="200" height="45" fill="#3a4753"/><rect x="95" y="60" width="50" height="80" fill="#111a22"/><rect x="112" y="20" width="16" height="${40 + tread * 3}" fill="#e9c46a"/><text x="120" y="152" font-family="Arial" font-size="14" fill="#fff" text-anchor="middle">Gauge ${tread}/32</text></svg>`,
  );
}
export function photoSvg(label: string, hue: number) {
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="220" viewBox="0 0 320 220"><rect width="320" height="220" fill="hsl(${hue},25%,86%)"/><rect x="40" y="70" width="240" height="80" rx="6" fill="hsl(${hue},20%,62%)"/><circle cx="90" cy="165" r="16" fill="#2b3640"/><circle cx="230" cy="165" r="16" fill="#2b3640"/><text x="160" y="40" font-family="Arial" font-size="18" fill="#10243e" text-anchor="middle">${label}</text></svg>`,
  );
}
export function signatureSvg(name: string) {
  return uri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90" viewBox="0 0 300 90"><path d="M10 60 C 40 10, 60 90, 90 40 S 140 20, 160 55 S 220 70, 290 30" fill="none" stroke="#10243e" stroke-width="3"/><text x="10" y="85" font-family="Arial" font-size="10" fill="#6b7a85">${name}</text></svg>`,
  );
}
