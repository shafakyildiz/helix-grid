export interface Person {
  id: number;
  name: string;
  email: string;
  company: string;
  role: string;
  status: 'Active' | 'Trial' | 'Churned' | 'Paused';
  country: string;
  city: string;
  plan: 'Free' | 'Pro' | 'Team' | 'Enterprise';
  mrr: number;
  seats: number;
  usage: number;
  nps: number;
  verified: boolean;
  joined: Date;
  lastSeen: Date;
}

const first = ['Ada', 'Linus', 'Grace', 'Alan', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia', 'Tim', 'Frances', 'Guido', 'Hedy', 'Bjarne', 'Katherine', 'Donald', 'Elif', 'Mert', 'Zeynep', 'Kaan', 'Aiko', 'Mateo', 'Noor', 'Liam', 'Sofia', 'Yuki', 'Omar', 'Ines', 'Lars', 'Priya'];
const last = ['Lovelace', 'Torvalds', 'Hopper', 'Turing', 'Hamilton', 'Ritchie', 'Liskov', 'Thompson', 'Perlman', 'Berners-Lee', 'Allen', 'van Rossum', 'Lamarr', 'Stroustrup', 'Johnson', 'Knuth', 'Yılmaz', 'Demir', 'Kaya', 'Şahin', 'Tanaka', 'García', 'Haddad', 'Murphy', 'Rossi', 'Sato', 'Farouk', 'Silva', 'Nilsson', 'Patel'];
const companies = ['Northwind', 'Acme Corp', 'Globex', 'Initech', 'Umbrella', 'Hooli', 'Stark Industries', 'Wayne Enterprises', 'Soylent', 'Vandelay', 'Pied Piper', 'Aperture', 'Cyberdyne', 'Tyrell', 'Wonka', 'Oscorp'];
const roles = ['Engineer', 'Designer', 'Product Manager', 'Data Scientist', 'Founder', 'Analyst', 'Marketing', 'Sales', 'Support', 'Ops'];
const places: [string, string][] = [
  ['Türkiye', 'İstanbul'], ['Türkiye', 'Ankara'], ['Türkiye', 'İzmir'], ['Germany', 'Berlin'], ['Germany', 'Munich'],
  ['United States', 'San Francisco'], ['United States', 'New York'], ['United States', 'Austin'], ['Japan', 'Tokyo'],
  ['France', 'Paris'], ['United Kingdom', 'London'], ['Brazil', 'São Paulo'], ['Netherlands', 'Amsterdam'],
  ['Sweden', 'Stockholm'], ['India', 'Bengaluru'], ['Spain', 'Madrid'], ['Canada', 'Toronto'],
];
const statuses: Person['status'][] = ['Active', 'Active', 'Active', 'Trial', 'Paused', 'Churned'];
const plans: Person['plan'][] = ['Free', 'Pro', 'Pro', 'Team', 'Enterprise'];
const PRICE = { Free: 0, Pro: 24, Team: 18, Enterprise: 42 } as const;

/** Deterministic PRNG so every load shows the same data. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeData(count: number): Person[] {
  const rnd = mulberry32(42);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
  const now = Date.UTC(2026, 11, 15);
  const out: Person[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const f = pick(first);
    const l = pick(last);
    const company = pick(companies);
    const [country, city] = pick(places);
    const plan = pick(plans);
    const seats = plan === 'Free' ? 1 : 1 + Math.floor(rnd() * (plan === 'Enterprise' ? 400 : 40));
    const joined = new Date(now - Math.floor(rnd() * 1800) * 86400000);
    out[i] = {
      id: i + 1,
      name: `${f} ${l}`,
      email: `${f}.${l}`.toLowerCase().replace(/[^a-z.]/g, '') + `@${company.toLowerCase().replace(/[^a-z]/g, '')}.com`,
      company,
      role: pick(roles),
      status: pick(statuses),
      country,
      city,
      plan,
      mrr: PRICE[plan] * seats,
      seats,
      usage: Math.round(rnd() * 1000) / 10,
      nps: Math.floor(rnd() * 11),
      verified: rnd() > 0.35,
      joined,
      lastSeen: new Date(now - Math.floor(rnd() * 60 * 24 * 30) * 60000),
    };
  }
  return out;
}
