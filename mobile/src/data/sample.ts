// Sample data for building the interface before the peer is wired back in.
// Every person and office here is invented.
import type { Politician, Report, Reputation } from './types'

const NAIRA = 100 // kobo per naira

export const ME = 'c41f7a9e2b6d4e10'

export const politicians: Politician[] = [
  {
    slug: 'adaeze-okafor',
    name: 'Adaeze Okafor',
    office: 'Commissioner for Works',
    initials: 'AO',
    posts: 2,
    reported: 6_850_000_000 * NAIRA,
    confirmed: 4_500_000_000 * NAIRA
  },
  {
    slug: 'tunde-bakare-ola',
    name: 'Tunde Bakare-Ola',
    office: 'Local government chairman',
    initials: 'TB',
    posts: 2,
    reported: 312_400_000 * NAIRA,
    confirmed: 0
  },
  {
    slug: 'ibrahim-sule',
    name: 'Ibrahim Sule',
    office: 'Senator',
    initials: 'IS',
    posts: 1,
    reported: 1_200_000_000 * NAIRA,
    confirmed: 0
  }
]

export const reports: Report[] = [
  {
    id: 'f76bbd5e3b03488fcdacd7b32c635c631163b24f0b90adedd11c966ec5fc0dfb',
    seq: 5,
    mode: 'pseudonym',
    author: '739ae8fde6d2f939',
    politician: 'adaeze-okafor',
    title: 'Same 12 km road paid for in two budgets',
    text: 'The Ikorodu to Itoikin road appears as a new contract in both the 2024 and the 2025 state budgets, with the same contractor and the same length. Only one road exists.',
    claims: [
      {
        kind: 'contract',
        amount: 4_500_000_000 * NAIRA,
        currency: 'NGN',
        date: '2025-03-14',
        source: { url: 'https://example.org/budget-2025.pdf', label: '2025 budget, page 214' }
      }
    ],
    score: 3,
    status: 'confirmed',
    votes: [
      { pseudonym: '0b93e1d2a7c4f566', stance: 'confirm', weight: 1, note: 'Matches the gazette, page 41', at: '2026-11-03T06:13:00Z' },
      { pseudonym: '5aa0c3e9d18b7f20', stance: 'confirm', weight: 1, note: '', at: '2026-11-03T05:58:00Z' },
      { pseudonym: 'e27d44b1c9a03f8e', stance: 'confirm', weight: 1, note: 'Drove it last week. One road.', at: '2026-11-03T05:51:00Z' }
    ],
    postedAt: '2026-11-03T05:47:00Z'
  },
  {
    id: '2c1e9a7f0d3b46a58e71c2f4b9d0a6e3517c8b2d4f6a0e9c13b7d5f2a8e4c6b0',
    seq: 4,
    mode: 'burner',
    author: null,
    politician: 'tunde-bakare-ola',
    title: 'Ambulance bought in March, never delivered',
    text: 'The council paid for two ambulances. The health centre still has one, from 2019.',
    claims: [
      {
        kind: 'expense',
        amount: 186_000_000 * NAIRA,
        currency: 'NGN',
        date: '2026-03-02',
        source: { sha256: '9f2c41ab7e0d58c3a1b6e4f9d2c7a0b5e8f1c3d6a9b2e5f8c1d4a7b0e3f6c9d2', label: 'Payment voucher photo' }
      }
    ],
    score: 1,
    status: 'open',
    votes: [{ pseudonym: '5aa0c3e9d18b7f20', stance: 'confirm', weight: 1, note: 'I work there. Still one ambulance.', at: '2026-11-02T19:10:00Z' }],
    postedAt: '2026-11-02T18:31:00Z'
  },
  {
    id: '8d4b2f6e1a9c3075b2e8d4f1a6c9e3b7052d8f4a1c6e9b3d7f0a5c2e8b4d1f6a',
    seq: 3,
    mode: 'pseudonym',
    author: '0b93e1d2a7c4f566',
    politician: 'ibrahim-sule',
    title: 'Constituency borehole project listed at four times the market rate',
    text: 'Ten boreholes at ₦120 million each. Contractors quote ₦25 to ₦35 million for the same depth.',
    claims: [
      {
        kind: 'budget',
        amount: 1_200_000_000 * NAIRA,
        currency: 'NGN',
        date: '2026-01-20',
        source: { url: 'https://example.org/zonal-projects-2026', label: 'Zonal intervention list' }
      }
    ],
    score: -1,
    status: 'open',
    votes: [{ pseudonym: 'a81f0c5d3e7b2946', stance: 'dispute', weight: 1, note: 'Depth here is 180 m, not 60 m. Price is higher.', at: '2026-11-01T12:00:00Z' }],
    postedAt: '2026-11-01T09:12:00Z'
  },
  {
    id: '41a7c0e5b9d2f8634c1e7a0b5d9f2c6e8a3b1d4f7c0e2a5b8d1f4c7a0e3b6d9f',
    seq: 2,
    mode: 'pseudonym',
    author: ME,
    politician: 'adaeze-okafor',
    title: 'Drainage contract awarded to the commissioner’s brother-in-law',
    text: 'The company was registered six weeks before the award. Its director shares an address with the commissioner’s family.',
    claims: [
      {
        kind: 'contract',
        amount: 2_350_000_000 * NAIRA,
        currency: 'NGN',
        date: '2025-11-08',
        source: { url: 'https://example.org/cac-search', label: 'Company registry record' }
      }
    ],
    score: -3,
    status: 'disputed',
    votes: [
      { pseudonym: 'e27d44b1c9a03f8e', stance: 'dispute', weight: 2, note: 'Different director. The registry was updated in June.', at: '2026-10-30T10:00:00Z' },
      { pseudonym: 'a81f0c5d3e7b2946', stance: 'dispute', weight: 1, note: '', at: '2026-10-30T09:20:00Z' }
    ],
    postedAt: '2026-10-29T21:40:00Z'
  },
  {
    id: 'b3e6a9d2f5c8b1e4a7d0c3f6b9e2a5d8c1f4b7e0a3d6c9f2b5e8a1d4c7f0b3e6',
    seq: 1,
    mode: 'burner',
    author: null,
    politician: 'tunde-bakare-ola',
    title: 'Market stalls sold twice',
    text: 'Traders paid for stalls in the new market in 2024. The same stalls were allocated again this year.',
    claims: [
      {
        kind: 'asset',
        amount: 126_400_000 * NAIRA,
        currency: 'NGN',
        date: '2026-05-11',
        source: { label: 'Receipts from 14 traders', sha256: '1c4f7a0d3e6b9c2f5a8d1e4b7c0f3a6d9e2b5c8f1a4d7e0b3c6f9a2d5e8b1c4f' }
      }
    ],
    score: 0,
    status: 'open',
    votes: [],
    postedAt: '2026-10-27T14:05:00Z'
  }
]

export const myReputation: Reputation = { pseudonym: ME, score: 4, posts: 1, votes: 6 }

export const blog = {
  key: '64f5b5fe8904cc57565fa65d714fcaf27e5b5b5e532a54eb2cdc5268bcf5711e',
  name: 'Lagos Public Money',
  editors: 'Run by three newsroom editors',
  members: 412,
  day: '2026-11-03'
}

export const memberCode =
  '9573009377529409442354092550130239380984424501658028119077438887692741174762'
