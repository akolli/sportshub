// Verified 2026 Detroit Lions NFL Salary Cap, Key Contracts & Future Draft Picks
// Sources: OverTheCap / Pro Football Rumors / Front Office Insights / RealGM (Dec 2026)

const LIONS_CAP_ASSETS_2026 = {
  season: '2026',
  sourceNote: '2026 NFL Salary Cap ($301.2M) & Detroit Lions post-restructure cap commitments (Dec 2026)',
  thresholds: {
    nflSalaryCap: 301200000,
    adjustedCap: 322400000,
    activeCommitted: 290100000,
    deadMoney: 35700000,
    capSpace2026: 32300000,
    projectedSpace2027: 49500000,
    projectedSpace2028: 110000000,
    capSpaceRank: '#3 of 32'
  },
  payroll: [
    {
      player: 'Jared Goff',
      pos: 'QB',
      age: 32,
      cap2026: 37600000,
      cap2027: 54600000,
      cap2028: 61600000,
      restructureSave: 16500000,
      status: 'Franchise Core',
      notes: 'Restructured in 2026; franchise QB locked through 2028'
    },
    {
      player: 'Alim McNeill',
      pos: 'DT',
      age: 26,
      cap2026: 28966000,
      cap2027: 27400000,
      cap2028: 28400000,
      restructureSave: 11200000,
      status: 'Core Extension',
      notes: '4yr/$97M extension; prime restructure lever for 2027'
    },
    {
      player: 'D.J. Reed',
      pos: 'CB',
      age: 30,
      cap2026: 17870000,
      cap2027: 18400000,
      cap2028: 0,
      restructureSave: 6800000,
      status: 'Veteran Starter',
      notes: 'CB1 veteran signing; contract runs through 2027'
    },
    {
      player: 'Penei Sewell',
      pos: 'OT',
      age: 26,
      cap2026: 13120000,
      cap2027: 28500000,
      cap2028: 31000000,
      restructureSave: 9500000,
      status: 'Franchise Core',
      notes: 'Restructured Sept 2026; All-Pro anchor through 2029'
    },
    {
      player: 'Amon-Ra St. Brown',
      pos: 'WR',
      age: 27,
      cap2026: 12310000,
      cap2027: 29800000,
      cap2028: 31500000,
      restructureSave: 10400000,
      status: 'Franchise Core',
      notes: 'Restructured Sept 2026; All-Pro WR1 locked through 2028'
    },
    {
      player: 'Aidan Hutchinson',
      pos: 'EDGE',
      age: 26,
      cap2026: 10130000,
      cap2027: 22500000,
      cap2028: 34000000,
      restructureSave: 0,
      status: 'Extension Priority',
      notes: 'Playing on 5th-year option; market-setting extension candidate'
    },
    {
      player: 'Derrick Barnes',
      pos: 'LB',
      age: 27,
      cap2026: 9760000,
      cap2027: 10200000,
      cap2028: 0,
      restructureSave: 3200000,
      status: 'Starter Deal',
      notes: 'Multi-year LB extension'
    },
    {
      player: 'Jahmyr Gibbs',
      pos: 'RB',
      age: 24,
      cap2026: 8680000,
      cap2027: 14500000,
      cap2028: 18500000,
      restructureSave: 0,
      status: 'Rookie / Ext Watch',
      notes: '2026 MVP candidate; 5th-year option & extension eligible'
    },
    {
      player: 'Jameson Williams',
      pos: 'WR',
      age: 25,
      cap2026: 8270000,
      cap2027: 15500000,
      cap2028: 0,
      restructureSave: 0,
      status: '5th-Year Option',
      notes: 'Deep-threat WR2 on 5th-year option'
    },
    {
      player: 'Sam LaPorta',
      pos: 'TE',
      age: 25,
      cap2026: 6740000,
      cap2027: 14800000,
      cap2028: 19200000,
      restructureSave: 0,
      status: 'Newly Extended',
      notes: 'Signed lucrative multi-year TE extension (Dec 2026)'
    },
    {
      player: 'Kerby Joseph',
      pos: 'S',
      age: 26,
      cap2026: 6400000,
      cap2027: 17200000,
      cap2028: 21500000,
      restructureSave: 0,
      status: 'Core Extension',
      notes: 'Ball-hawking All-Pro safety locked in long-term'
    },
    {
      player: 'Jack Campbell',
      pos: 'LB',
      age: 26,
      cap2026: 5150000,
      cap2027: 12800000,
      cap2028: 0,
      restructureSave: 0,
      status: 'Rookie / Ext Watch',
      notes: 'Defensive signal-caller; 5th-year option decision'
    },
    {
      player: 'Brian Branch',
      pos: 'S/NB',
      age: 25,
      cap2026: 4250000,
      cap2027: 18500000,
      cap2028: 0,
      restructureSave: 0,
      status: 'Tag / Ext Priority',
      notes: 'Elite playmaker entering final rookie year; franchise tag candidate'
    },
    {
      player: 'Terrion Arnold',
      pos: 'CB',
      age: 23,
      cap2026: 3920000,
      cap2027: 4580000,
      cap2028: 0,
      restructureSave: 0,
      status: 'Rookie Scale',
      notes: '2024 1st-round CB under rookie control through 2027+5th'
    },
    {
      player: 'Bobby Wagner',
      pos: 'LB',
      age: 36,
      cap2026: 2250000,
      cap2027: 0,
      cap2028: 0,
      restructureSave: 0,
      status: 'Veteran Midseason',
      notes: 'Veteran playoff-push signing (Dec 2026); expiring'
    }
  ],
  draftPicks: [
    {
      year: 2027,
      round1: 'Own (Projected Late 1st)',
      round2: 'Own',
      round3: 'Own',
      day3: 'Own 4th, 5th, 6th, 7th',
      notes: 'Full intact Day 1 & Day 2 capital for Brad Holmes'
    },
    {
      year: 2028,
      round1: 'Own',
      round2: 'Own',
      round3: 'Own',
      day3: 'Full slate of Day 3 picks',
      notes: 'Complete future draft flexibility for trades or youth reload'
    }
  ],
  updatedAt: new Date().toISOString()
};

module.exports = { LIONS_CAP_ASSETS_2026 };
