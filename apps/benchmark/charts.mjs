import { writeFileSync } from 'node:fs';

const purple = '#5541cf', teal = '#00766f';
const number = new Intl.NumberFormat('en-US', {minimumFractionDigits:1, maximumFractionDigits:1});
const text = (x, y, label, size=17, color='#22273c', weight=400, anchor='start') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" text-anchor="${anchor}">${label}</text>`;
const dot = (x,y) => `<circle cx="${x}" cy="${y}" r="6" fill="${purple}"/>`;
const square = (x,y) => `<rect x="${x-5.5}" y="${y-5.5}" width="11" height="11" fill="${teal}"/>`;

export function chart(name, title, groups, metrics) {
  const step = 46 + groups.length * 32;
  const height = 88 + metrics.length * step;
  const values = groups.flatMap(g => metrics.flatMap(([k]) => g.rows.map(r => r[k])));
  if (Math.min(...values) <= 0) throw Error('Log scale requires positive medians');
  const min = Math.floor(Math.log10(Math.min(...values)));
  const max = Math.ceil(Math.log10(Math.max(...values)));
  const point = value => 154 + (Math.log10(value)-min)/(max-min)*438;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 ${height}" font-family="Arial, sans-serif">`,
    `<title>${title} — median values, lower is better</title>`,
    '<rect width="100%" height="100%" rx="16" fill="#f6f7fc"/>',
    text(24,35,title,23,'#171b36',700),
    text(24,62,'Lower is better  ·  Logarithmic scale',16,'#535c76'),
    dot(676,30), text(692,36,'Helix',17,purple,700),
    square(776,30), text(791,36,'AG Grid Enterprise',16,teal,700),
  ];
  metrics.forEach(([key,label],i) => {
    const y = 94+i*step;
    svg.push(text(24,y,label,18,'#22273c',700));
    for(let exp=min;exp<=max;exp++){
      const x = point(10**exp);
      svg.push(text(x,y, (10**exp).toLocaleString('en-US'),14,'#58637c',400,'middle'),
        `<path d="M${x} ${y+10}v${groups.length*32}" stroke="#d9deed"/>`);
    }
    groups.forEach(({size, rows},j) => {
      const [a,b] = rows.map(r=>r[key]);
      const line = y+28+j*32;
      svg.push(text(24,line+6,size.toLocaleString('en-US'),16),
        `<path d="M${point(a)} ${line}H${point(b)}" stroke="#a2abc5" stroke-width="3"/>`,
        dot(point(a),line),square(point(b),line),
        text(729,line+6,number.format(a),18,purple,700,'end'),
        text(931,line+6,number.format(b),18,teal,700,'end'));
    });
  });
  svg.push('</svg>');
  writeFileSync(new URL('../../docs/images/benchmark-'+name+'.svg', import.meta.url),svg.join('\n')+'\n');
}
