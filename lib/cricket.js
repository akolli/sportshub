// Full Free-API Engine for India Men's Cricket & Sunrisers Hyderabad (IPL)
// Uses ESPNcricinfo Live Scores XML + ESPNcricinfo News RSS + Polymarket Cricket Markets + YouTube Live Highlights + Cricket Podcasts (with Timestamp Jumps) + r/IndiaCricket / r/Cricket / r/SunrisersHyderabad + Firestore-backed Squad/Contracts/Purse

const { XMLParser } = require('fast-xml-parser');
const { recordFuturesPoint, safeGetDoc, safeSetDoc, safeListCollection } = require('./firestore');
const { curateTeamVideos, fetchOfficialChannelRss, fetchStaylivePortalVideos } = require('./videoQuality');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', trimValues: true, processEntities: { enabled: true, maxTotalExpansions: 50000, maxEntityCount: 50000 } });

const CRICKET_PODCASTS = [
  { appleId: '1164374262', name: 'The Grade Cricketer', hosts: 'Sam Perry & Ian Higgins', type: 'global' },
  { appleId: '1321898058', name: 'Wisden Cricket Weekly', hosts: 'Phil Walker & Wisden Team', type: 'global' }
];

const INDIA_KEYWORDS = [
  'india', 'bcci', 'bumrah', 'shubman gill', 'jaiswal', 'rishabh pant', 'suryakumar',
  'hardik pandya', 'virat kohli', 'rohit sharma', 'jadeja', 'abhishek sharma',
  'border-gavaskar', 'sri lanka', 'zimbabwe', 'gautam gambhir', 'tilak varma', 'arshdeep'
];

const SRH_KEYWORDS = [
  'sunrisers', 'hyderabad', 'srh', 'pat cummins', 'klaasen', 'abhishek sharma',
  'ishan kishan', 'nitish kumar reddy', 'yeswanth', 'hetmyer', 'shai hope',
  'rachin ravindra', 'natarajan', 'khaleel', 'nathan ellis', 'ipl 2027', 'ipl auction', 'orange army'
];

const INDIA_BEAT = [
  { name: 'Harsha Bhogle', outlet: 'Cricbuzz / Broadcaster', role: 'Voice of Indian Cricket', x: 'https://x.com/bhogleharsha', bsky: 'https://bsky.app/search?q=india+cricket' },
  { name: 'Jarrod Kimber', outlet: 'Good Areas / Analyst', role: 'Cricket Writer & Analyst', x: 'https://x.com/ajarrodkimber', bsky: 'https://bsky.app/search?q=jarrod+kimber+cricket' },
  { name: 'Sidharth Monga', outlet: 'ESPNcricinfo', role: 'Senior Indian Cricket Writer', x: 'https://x.com/sidharthmonga', bsky: 'https://bsky.app/search?q=india+cricket' },
  { name: 'Bharat Sundaresan', outlet: 'Cricbuzz', role: 'Cricket Journalist', x: 'https://x.com/beastieboy07', bsky: 'https://bsky.app/search?q=india+cricket' },
  { name: 'ESPNcricinfo', outlet: 'Live Scores & Reports', role: 'Official Cricket Hub', x: 'https://x.com/ESPNcricinfo', bsky: 'https://bsky.app/search?q=espncricinfo' }
];

// Verified 2026-27 India Schedule, WTC 2025-27 Table, BCCI Central Contracts & Multi-Format Core
const INDIA_FIXTURES_2026_27 = [
  { id: 'ind_sl_odi_1', date: '2026-12-13T08:00:00Z', format: 'ODI', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '1st ODI vs Sri Lanka', venue: 'Arun Jaitley Stadium, Delhi', broadcast: 'JioHotstar / Willow TV', result: 'Completed' },
  { id: 'ind_sl_odi_2', date: '2026-12-15T08:00:00Z', format: 'ODI', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '2nd ODI vs Sri Lanka', venue: 'M. Chinnaswamy Stadium, Bengaluru', broadcast: 'JioHotstar / Willow TV', result: 'Completed' },
  { id: 'ind_sl_odi_3', date: '2026-12-18T08:00:00Z', format: 'ODI', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '3rd ODI vs Sri Lanka', venue: 'Narendra Modi Stadium, Ahmedabad', broadcast: 'JioHotstar / Willow TV', result: 'Completed' },
  { id: 'ind_sl_t20_1', date: '2026-12-22T13:30:00Z', format: 'T20I', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '1st T20I vs Sri Lanka', venue: 'Niranjan Shah Stadium, Rajkot', broadcast: 'JioHotstar / Willow TV', result: 'IND won · 1-0 lead' },
  { id: 'ind_sl_t20_2', date: '2026-12-24T13:30:00Z', format: 'T20I', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '2nd T20I vs Sri Lanka', venue: 'Barabati Stadium, Cuttack', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_sl_t20_3', date: '2026-12-27T13:30:00Z', format: 'T20I', series: 'SL Tour of India', opponent: 'Sri Lanka', matchLabel: '3rd T20I vs Sri Lanka', venue: 'MCA Stadium, Pune', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_1', date: '2027-01-03T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', opponent: 'Zimbabwe', matchLabel: '1st ODI vs Zimbabwe', venue: 'Eden Gardens, Kolkata', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_2', date: '2027-01-06T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', opponent: 'Zimbabwe', matchLabel: '2nd ODI vs Zimbabwe', venue: 'Rajiv Gandhi Intl Stadium, Hyderabad', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_zim_odi_3', date: '2027-01-09T08:00:00Z', format: 'ODI', series: 'ZIM Tour of India', opponent: 'Zimbabwe', matchLabel: '3rd ODI vs Zimbabwe', venue: 'Wankhede Stadium, Mumbai', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_1', date: '2027-01-21T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', opponent: 'Australia', matchLabel: '1st Test vs Australia', venue: 'VCA Stadium, Nagpur', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_2', date: '2027-01-29T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', opponent: 'Australia', matchLabel: '2nd Test vs Australia', venue: 'M.A. Chidambaram Stadium, Chennai', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_3', date: '2027-02-09T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', opponent: 'Australia', matchLabel: '3rd Test vs Australia', venue: 'Barsapara Stadium, Guwahati', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_4', date: '2027-02-18T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', opponent: 'Australia', matchLabel: '4th Test vs Australia', venue: 'JSCA Stadium, Ranchi', broadcast: 'JioHotstar / Willow TV' },
  { id: 'ind_aus_test_5', date: '2027-02-27T04:00:00Z', format: 'TEST', series: 'Border-Gavaskar Trophy', opponent: 'Australia', matchLabel: '5th Test vs Australia', venue: 'Narendra Modi Stadium, Ahmedabad', broadcast: 'JioHotstar / Willow TV' }
];

const INDIA_CONTRACTS_2026 = {
  season: '2026-27',
  sourceNote: 'BCCI Annual Player Retainership (Grade A+ retired; Grades A/B/C) & Multi-Format Core (2026)',
  iccRankings: { test: '#2', odi: '#1', t20i: '#1' },
  grades: [
    { grade: 'Grade A', retainer: '₹5 Cr / yr', players: ['Shubman Gill', 'Jasprit Bumrah', 'Ravindra Jadeja'] },
    { grade: 'Grade B', retainer: '₹3 Cr / yr', players: ['Virat Kohli', 'Rohit Sharma', 'Rishabh Pant', 'Yashasvi Jaiswal', 'Suryakumar Yadav', 'Hardik Pandya', 'Mohammed Siraj', 'Kuldeep Yadav', 'Shreyas Iyer', 'Washington Sundar'] },
    { grade: 'Grade C', retainer: '₹1 Cr / yr', players: ['Axar Patel', 'Tilak Varma', 'Rinku Singh', 'Shivam Dube', 'Sanju Samson', 'Arshdeep Singh', 'Abhishek Sharma', 'Nitish Kumar Reddy', 'Varun Chakaravarthy', 'Dhruv Jurel', 'Harshit Rana', 'Prasidh Krishna', 'Akash Deep', 'Sai Sudharsan', 'Ravi Bishnoi', 'Ruturaj Gaikwad'] }
  ],
  players: [
    { name: 'Shubman Gill', role: 'Batter', formats: ['TEST', 'ODI', 'T20I'], grade: 'A', retainer: '₹5 Cr', testAvg: 42.8, odiAvg: 58.2, t20Sr: 141.5, wickets: 0, econ: null, status: 'Active' },
    { name: 'Jasprit Bumrah', role: 'Pace Bowler', formats: ['TEST', 'ODI', 'T20I'], grade: 'A', retainer: '₹5 Cr', testAvg: 19.6, odiAvg: 23.4, t20Sr: null, wickets: 440, econ: 6.28, status: 'Workload Managed' },
    { name: 'Ravindra Jadeja', role: 'All-Rounder', formats: ['TEST', 'ODI'], grade: 'A', retainer: '₹5 Cr', testAvg: 36.4, odiAvg: 32.8, t20Sr: null, wickets: 555, econ: 4.91, status: 'Active' },
    { name: 'Yashasvi Jaiswal', role: 'Opener', formats: ['TEST', 'ODI', 'T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: 52.4, odiAvg: 46.1, t20Sr: 164.3, wickets: 0, econ: null, status: 'Active' },
    { name: 'Rishabh Pant', role: 'WK-Batter', formats: ['TEST', 'ODI', 'T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: 44.1, odiAvg: 35.6, t20Sr: 129.8, wickets: 0, econ: null, status: 'Active' },
    { name: 'Suryakumar Yadav', role: 'T20I Capt / Bat', formats: ['T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: null, odiAvg: 25.8, t20Sr: 167.4, wickets: 0, econ: null, status: 'Active' },
    { name: 'Hardik Pandya', role: 'Pace All-Rounder', formats: ['ODI', 'T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: null, odiAvg: 34.2, t20Sr: 147.8, wickets: 195, econ: 8.15, status: 'Active' },
    { name: 'Virat Kohli', role: 'ODI Specialist', formats: ['ODI'], grade: 'B', retainer: '₹3 Cr', testAvg: null, odiAvg: 58.1, t20Sr: null, wickets: 0, econ: null, status: 'ODI Active' },
    { name: 'Rohit Sharma', role: 'ODI Specialist', formats: ['ODI'], grade: 'B', retainer: '₹3 Cr', testAvg: null, odiAvg: 49.0, t20Sr: null, wickets: 0, econ: null, status: 'ODI Active' },
    { name: 'Mohammed Siraj', role: 'Pace Bowler', formats: ['TEST', 'ODI'], grade: 'B', retainer: '₹3 Cr', testAvg: 29.8, odiAvg: 24.5, t20Sr: null, wickets: 188, econ: 5.22, status: 'Active' },
    { name: 'Kuldeep Yadav', role: 'Wrist-Spinner', formats: ['TEST', 'ODI', 'T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: 22.1, odiAvg: 26.0, t20Sr: null, wickets: 298, econ: 6.72, status: 'Active' },
    { name: 'Shreyas Iyer', role: 'Middle-Order Bat', formats: ['ODI'], grade: 'B', retainer: '₹3 Cr', testAvg: null, odiAvg: 48.6, t20Sr: 136.1, wickets: 0, econ: null, status: 'Active' },
    { name: 'Washington Sundar', role: 'Spin All-Rounder', formats: ['TEST', 'ODI', 'T20I'], grade: 'B', retainer: '₹3 Cr', testAvg: 41.2, odiAvg: 28.4, t20Sr: 132.0, wickets: 92, econ: 6.85, status: 'Active' },
    { name: 'Abhishek Sharma', role: 'Explosive Opener', formats: ['T20I'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: null, t20Sr: 186.2, wickets: 6, econ: 7.9, status: 'Active' },
    { name: 'Tilak Varma', role: 'Batter', formats: ['T20I', 'ODI'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: 38.0, t20Sr: 156.4, wickets: 4, econ: 7.4, status: 'Active' },
    { name: 'Arshdeep Singh', role: 'Left-Arm Pace', formats: ['T20I', 'ODI'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: 24.8, t20Sr: null, wickets: 112, econ: 8.21, status: 'Active' },
    { name: 'Varun Chakaravarthy', role: 'Mystery Spinner', formats: ['T20I', 'ODI'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: 21.5, t20Sr: null, wickets: 48, econ: 6.95, status: 'Active' },
    { name: 'Axar Patel', role: 'Spin All-Rounder', formats: ['TEST', 'ODI', 'T20I'], grade: 'C', retainer: '₹1 Cr', testAvg: 35.8, odiAvg: 25.1, t20Sr: 141.0, wickets: 186, econ: 7.25, status: 'Active' },
    { name: 'Nitish Kumar Reddy', role: 'Pace All-Rounder', formats: ['TEST', 'T20I'], grade: 'C', retainer: '₹1 Cr', testAvg: 38.5, odiAvg: null, t20Sr: 158.2, wickets: 16, econ: 8.4, status: 'Active' },
    { name: 'Sanju Samson', role: 'WK-Batter', formats: ['T20I', 'ODI'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: 55.2, t20Sr: 154.8, wickets: 0, econ: null, status: 'Active' },
    { name: 'Rinku Singh', role: 'Finisher', formats: ['T20I'], grade: 'C', retainer: '₹1 Cr', testAvg: null, odiAvg: null, t20Sr: 165.4, wickets: 0, econ: null, status: 'Active' },
    { name: 'Harshit Rana', role: 'Express Pace', formats: ['TEST', 'ODI', 'T20I'], grade: 'C', retainer: '₹1 Cr', testAvg: 31.2, odiAvg: 26.4, t20Sr: null, wickets: 34, econ: 8.6, status: 'Active' }
  ],
  updatedAt: new Date().toISOString()
};

// Verified Sunrisers Hyderabad IPL 2027 Complete 25-Man Squad (Dec 16, 2026 Auction)
const SRH_IPL_2027_ASSETS = {
  season: 'IPL 2027',
  sourceNote: 'Sunrisers Hyderabad official 25-man squad post-IPL 2027 Auction (Dec 16, 2026) — Purse Spent ₹119.40 Cr / ₹10.60 Cr Remaining',
  thresholds: {
    totalPurseCr: 130.0,
    spentCr: 119.4,
    remainingCr: 10.6,
    squadCount: 25,
    overseasCount: 8,
    ipl2026Finish: '3rd Place (9-5, NRR +0.524)',
    captain: 'Pat Cummins'
  },
  ipl2026Standings: [
    { pos: 1, team: 'Royal Challengers Bengaluru', p: 14, w: 10, l: 4, pts: 20, nrr: '+0.642' },
    { pos: 2, team: 'Gujarat Titans', p: 14, w: 9, l: 5, pts: 18, nrr: '+0.588' },
    { pos: 3, team: 'Sunrisers Hyderabad', p: 14, w: 9, l: 5, pts: 18, nrr: '+0.524', isSrh: true },
    { pos: 4, team: 'Rajasthan Royals', p: 14, w: 8, l: 6, pts: 16, nrr: '+0.312' },
    { pos: 5, team: 'Mumbai Indians', p: 14, w: 8, l: 6, pts: 16, nrr: '+0.195' },
    { pos: 6, team: 'Punjab Kings', p: 14, w: 7, l: 7, pts: 14, nrr: '-0.084' },
    { pos: 7, team: 'Kolkata Knight Riders', p: 14, w: 6, l: 8, pts: 12, nrr: '-0.210' },
    { pos: 8, team: 'Delhi Capitals', p: 14, w: 6, l: 8, pts: 12, nrr: '-0.340' },
    { pos: 9, team: 'Lucknow Super Giants', p: 14, w: 4, l: 10, pts: 8, nrr: '-0.620' },
    { pos: 10, team: 'Chennai Super Kings', p: 14, w: 3, l: 11, pts: 6, nrr: '-0.890' }
  ],
  players: [
    { name: 'Heinrich Klaasen', role: 'WK-Batter', overseas: true, priceCr: 23.0, acq: 'Retained', batAvg: 41.2, batSr: 171.8, bowlEcon: null, status: 'Core XI' },
    { name: 'Pat Cummins (c)', role: 'Pace Bowler', overseas: true, priceCr: 18.0, acq: 'Retained', batAvg: 18.4, batSr: 144.2, bowlEcon: 8.65, status: 'Fitness Watch' },
    { name: 'Bailapudi Yeswanth', role: 'Leg-Spinner', overseas: false, priceCr: 15.25, acq: 'Auction Buy', batAvg: 12.0, batSr: 118.0, bowlEcon: 7.45, status: 'Marquee Signing' },
    { name: 'Abhishek Sharma', role: 'Opener / All-Rounder', overseas: false, priceCr: 14.0, acq: 'Retained', batAvg: 33.4, batSr: 192.6, bowlEcon: 8.20, status: 'Core XI' },
    { name: 'Ishan Kishan', role: 'WK-Batter', overseas: false, priceCr: 11.25, acq: 'Retained', batAvg: 31.8, batSr: 148.5, bowlEcon: null, status: 'Core XI' },
    { name: 'Nitish Kumar Reddy', role: 'Pace All-Rounder', overseas: false, priceCr: 6.0, acq: 'Retained', batAvg: 32.1, batSr: 149.4, bowlEcon: 8.90, status: 'Core XI' },
    { name: 'T. Natarajan', role: 'Left-Arm Pace', overseas: false, priceCr: 5.0, acq: 'Trade In (DC)', batAvg: null, batSr: null, bowlEcon: 8.84, status: 'Death Specialist' },
    { name: 'Khaleel Ahmed', role: 'Left-Arm Pace', overseas: false, priceCr: 4.8, acq: 'Trade In (CSK)', batAvg: null, batSr: null, bowlEcon: 8.78, status: 'Powerplay Pace' },
    { name: 'Shai Hope', role: 'Top-Order WK', overseas: true, priceCr: 3.8, acq: 'Auction Buy', batAvg: 34.5, batSr: 142.8, bowlEcon: null, status: 'Opener Option' },
    { name: 'Ravi Singh', role: 'WK-Batter', overseas: false, priceCr: 3.2, acq: 'Auction Buy', batAvg: 30.2, batSr: 146.0, bowlEcon: null, status: 'Domestic Depth' },
    { name: 'Abishek Porel', role: 'WK-Batter', overseas: false, priceCr: 3.0, acq: 'Auction Buy', batAvg: 31.0, batSr: 154.2, bowlEcon: null, status: 'Top-Order Option' },
    { name: 'Nathan Ellis', role: 'Death Pace', overseas: true, priceCr: 2.0, acq: 'Trade In (CSK)', batAvg: null, batSr: null, bowlEcon: 8.42, status: 'Cummins Cover' },
    { name: 'Shimron Hetmyer', role: 'Finisher', overseas: true, priceCr: 2.0, acq: 'Auction Buy', batAvg: 32.8, batSr: 158.9, bowlEcon: null, status: 'Finisher Option' },
    { name: 'Rachin Ravindra', role: 'Spin All-Rounder', overseas: true, priceCr: 2.0, acq: 'Auction Buy', batAvg: 29.6, batSr: 146.5, bowlEcon: 7.95, status: 'Opener / Spin' },
    { name: 'Salil Arora', role: 'WK-Batter', overseas: false, priceCr: 1.5, acq: 'Retained', batAvg: 26.5, batSr: 140.0, bowlEcon: null, status: 'Squad' },
    { name: 'Eshan Malinga', role: 'Slingy Pace', overseas: true, priceCr: 1.2, acq: 'Retained', batAvg: null, batSr: null, bowlEcon: 8.55, status: 'Death Pace' },
    { name: 'Brydon Carse', role: 'Pace All-Rounder', overseas: true, priceCr: 1.0, acq: 'Retained', batAvg: 21.0, batSr: 148.0, bowlEcon: 8.70, status: 'Pace Depth' },
    { name: 'Aniket Verma', role: 'Power Hitter', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: 28.4, batSr: 168.5, bowlEcon: null, status: 'Impact Sub' },
    { name: 'Harsh Dubey', role: 'Left-Arm Spin', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: 18.0, batSr: 125.0, bowlEcon: 7.35, status: 'Spin Option' },
    { name: 'Smaran Ravichandran', role: 'Batter', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: 29.0, batSr: 141.0, bowlEcon: null, status: 'Squad' },
    { name: 'Abhilash Shetty', role: 'Left-Arm Pace', overseas: false, priceCr: 0.3, acq: 'Auction Buy', batAvg: null, batSr: null, bowlEcon: 8.10, status: 'Domestic Pace' },
    { name: 'Praful Hinge', role: 'Bowler', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: null, batSr: null, bowlEcon: 8.20, status: 'Squad' },
    { name: 'Sakib Hussain', role: 'Pace Bowler', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: null, batSr: null, bowlEcon: 8.40, status: 'Squad' },
    { name: 'Shivang Kumar', role: 'All-Rounder', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: 22.0, batSr: 136.0, bowlEcon: 8.30, status: 'Squad' },
    { name: 'Krains Fuletra', role: 'Spinner', overseas: false, priceCr: 0.3, acq: 'Retained', batAvg: null, batSr: null, bowlEcon: 7.60, status: 'Squad' }
  ],
  updatedAt: new Date().toISOString()
};

let cricketPodCache = null;
let cricketPodCachedAt = 0;

function asArray(v) { return !v ? [] : (Array.isArray(v) ? v : [v]); }
function textVal(n) {
  if (n === null || n === undefined) return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (typeof n === 'object') return String(n['#text'] || n['@_href'] || '');
  return '';
}
function stripHtml(html) {
  return String(html || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
function parseDateSafe(d) {
  const p = new Date(d || 0);
  return Number.isNaN(p.getTime()) ? new Date(0).toISOString() : p.toISOString();
}
async function fetchText(url, timeoutMs = 8500) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
async function fetchJson(url, timeoutMs = 8500) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function parseDurationMinutes(dur) {
  if (!dur) return 0;
  const parts = String(dur).trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 60 + parts[1];
  if (parts.length === 2) return parts[0];
  return 0;
}
function formatDuration(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  const secs = str.includes(':') ? tsToSec(str) : Number(str);
  if (!Number.isFinite(secs) || secs <= 0) return '';
  const h = Math.floor(secs / 3600);
  const m = Math.max(1, Math.round((secs % 3600) / 60));
  if (h > 0 && m === 60) return `${h + 1}h`;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

async function fetchRssItems(url, sourceName, tier = 'beat') {
  try {
    const doc = xmlParser.parse(await fetchText(url));
    if (doc?.rss?.channel) {
      const items = asArray(doc.rss.channel.item);
      return items.map((it) => {
        let title = stripHtml(textVal(it.title));
        const dash = title.lastIndexOf(' - ');
        if (dash > 24 && title.length - dash < 42) title = title.slice(0, dash).trim();
        title = title.replace(/\s+\S*\.{2,}$/, '…');
        return {
          title,
          link: textVal(it.link),
          pubDate: parseDateSafe(it.pubDate),
          description: stripHtml(textVal(it.description)).slice(0, 260),
          source: stripHtml(textVal(it.source)) || sourceName,
          tier
        };
      }).filter((x) => x.title && x.link);
    }
    if (doc?.feed) {
      return asArray(doc.feed.entry).map((entry) => {
        const links = asArray(entry.link);
        const link = links.find((l) => l?.['@_rel'] === 'alternate')?.['@_href'] || links[0]?.['@_href'] || textVal(entry.link);
        return {
          title: stripHtml(textVal(entry.title)),
          link,
          pubDate: parseDateSafe(entry.published || entry.updated),
          description: stripHtml(textVal(entry.summary || entry.content)).slice(0, 260),
          source: stripHtml(textVal(entry.author?.name)) || sourceName,
          tier
        };
      }).filter((x) => x.title && x.link);
    }
    return [];
  } catch { return []; }
}

// ---------- FREE LIVE CRICKET MATCHES & FULL SCORECARDS (CRICBUZZ SSR JSON) ----------
function extractNextFText(html) {
  const re = /self\.__next_f\.push\(\[\s*1\s*,\s*"((?:[^"\\]|\\.)*)"\s*\]\)/g;
  let out = '';
  let m;
  while ((m = re.exec(String(html || ''))) !== null) {
    try { out += JSON.parse(`"${m[1]}"`); } catch { /* ignore chunk */ }
  }
  return out;
}

function findJsonByKey(text, keyName) {
  const results = [];
  const needle = `"${keyName}":`;
  let idx = 0;
  while ((idx = text.indexOf(needle, idx)) !== -1) {
    let start = idx + needle.length;
    while (start < text.length && /\s/.test(text[start])) start++;
    const open = text[start];
    if (open !== '{' && open !== '[') { idx += needle.length; continue; }
    const close = open === '{' ? '}' : ']';
    let depth = 0;
    let inStr = false;
    let esc = false;
    let end = -1;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === open) depth++;
        else if (ch === close && --depth === 0) { end = i + 1; break; }
      }
    }
    if (end > start) {
      try { results.push(JSON.parse(text.slice(start, end))); } catch { /* ignore */ }
    }
    idx = end > start ? end : idx + needle.length;
  }
  return results;
}

function fmtInningsObj(inngs) {
  if (!inngs || inngs.runs === undefined || inngs.runs === null) return '';
  const wkts = inngs.wickets !== undefined && inngs.wickets !== null ? Number(inngs.wickets) : null;
  const decl = inngs.isDeclared || inngs.declared ? 'd' : '';
  const scorePart = (wkts !== null && wkts < 10) ? `${inngs.runs}/${wkts}${decl}` : `${inngs.runs}${decl}`;
  const ovPart = inngs.overs !== undefined && inngs.overs !== null && inngs.overs !== '' ? ` (${inngs.overs})` : '';
  return `${scorePart}${ovPart}`;
}

function fmtTeamScoreObj(ts) {
  if (!ts) return '';
  const p1 = fmtInningsObj(ts.inngs1);
  const p2 = fmtInningsObj(ts.inngs2);
  if (p1 && p2) return `${p1} & ${p2}`;
  return p1 || p2 || '';
}

function normalizeCricbuzzMatch(raw, targetTeamId, defaultFormat = 'T20I') {
  const mi = raw?.matchInfo;
  if (!mi?.matchId) return null;
  const t1 = mi.team1 || {};
  const t2 = mi.team2 || {};
  const isT1 = Number(t1.teamId) === Number(targetTeamId);
  const isT2 = Number(t2.teamId) === Number(targetTeamId);
  if (!isT1 && !isT2) return null;

  const ms = raw.matchScore || {};
  const t1Score = fmtTeamScoreObj(ms.team1Score);
  const t2Score = fmtTeamScoreObj(ms.team2Score);
  const myTeam = isT1 ? { ...t1, score: t1Score } : { ...t2, score: t2Score };
  const opp = isT1 ? { ...t2, score: t2Score } : { ...t1, score: t1Score };

  const stateRaw = String(mi.state || '');
  const stateLower = stateRaw.toLowerCase();
  const completed = stateLower === 'complete' || stateLower === 'abandon' || stateLower === 'no result';
  const isLive = !completed && (
    stateLower.includes('progress') ||
    stateLower.includes('live') ||
    stateLower.includes('stumps') ||
    stateLower.includes('break') ||
    stateLower.includes('rain') ||
    stateLower.includes('lunch') ||
    stateLower.includes('tea') ||
    stateLower.includes('toss') ||
    stateLower.includes('delay')
  );

  const status = String(mi.status || mi.hideScoreStatus || '').trim();
  const statusLower = status.toLowerCase();
  const myNameLower = String(myTeam.teamName || '').toLowerCase();
  const myShortLower = String(myTeam.teamSName || '').toLowerCase();
  let won = null;
  if (completed && status) {
    if (statusLower.includes(`${myNameLower} won`) || (myShortLower && statusLower.startsWith(`${myShortLower} won`))) won = true;
    else if (statusLower.includes(' won')) won = false;
  }

  let format = String(mi.matchFormat || defaultFormat).toUpperCase();
  if (format === 'T20' && Number(targetTeamId) === 2) format = 'T20I';
  if (format === 'T20' && Number(targetTeamId) === 255) format = 'IPL';

  const startMs = Number(mi.startDate);
  const dateIso = Number.isFinite(startMs) && startMs > 0 ? new Date(startMs).toISOString() : '';
  const venue = [mi.venueInfo?.ground, mi.venueInfo?.city].filter(Boolean).join(', ');
  const myS = myTeam.teamSName || myTeam.teamName || '';
  const oppS = opp.teamSName || opp.teamName || '';
  const scoreLine = (myTeam.score || opp.score)
    ? `${myS} ${myTeam.score || '—'} · ${oppS} ${opp.score || '—'}`
    : '';

  return {
    id: String(mi.matchId),
    matchId: String(mi.matchId),
    series: mi.seriesName || '',
    matchDesc: mi.matchDesc || '',
    format,
    date: dateIso,
    state: isLive ? 'in' : (completed ? 'post' : 'pre'),
    isLive,
    completed,
    status,
    result: status || (completed ? 'Completed' : ''),
    venue,
    opponent: opp.teamName || opp.teamSName || 'TBD',
    opponentShort: oppS,
    matchLabel: `${mi.matchDesc || format} vs ${opp.teamName || oppS}`,
    team1: { id: t1.teamId, name: t1.teamName || '', shortName: t1.teamSName || '', score: t1Score },
    team2: { id: t2.teamId, name: t2.teamName || '', shortName: t2.teamSName || '', score: t2Score },
    myShort: myS,
    myScore: myTeam.score || '',
    oppScore: opp.score || '',
    scoreLine,
    won,
    outcome: isLive ? 'LIVE' : (won === true ? 'W' : won === false ? 'L' : (completed ? 'NR' : '')),
    broadcast: 'Willow TV',
    cricbuzzUrl: `https://www.cricbuzz.com/live-cricket-scorecard/${mi.matchId}`
  };
}

function parseCricbuzzTeamPage(html, targetTeamId, defaultFormat) {
  const txt = extractNextFText(html);
  const dataBlocks = findJsonByKey(txt, 'teamMatchesData');
  const out = [];
  for (const arr of dataBlocks) {
    if (!Array.isArray(arr)) continue;
    for (const blk of arr) {
      for (const m of blk?.matchDetailsMap?.match || []) {
        const norm = normalizeCricbuzzMatch(m, targetTeamId, defaultFormat);
        if (norm) out.push(norm);
      }
    }
  }
  return out;
}

function parseCricbuzzLivePageForTeam(html, targetTeamId, defaultFormat) {
  const txt = extractNextFText(html);
  const blocks = [...findJsonByKey(txt, 'matchesList'), ...findJsonByKey(txt, 'typeMatches')];
  const out = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (node.matchInfo?.matchId) {
      const norm = normalizeCricbuzzMatch(node, targetTeamId, defaultFormat);
      if (norm) out.push(norm);
      return;
    }
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') visit(v);
    }
  };
  visit(blocks);
  return out;
}

async function fetchCricbuzzTeamMatches(slug, teamId, defaultFormat = 'T20I') {
  const [resHtml, schHtml, liveHtml] = await Promise.all([
    fetchText(`https://www.cricbuzz.com/cricket-team/${slug}/${teamId}/results`, 8500).catch(() => ''),
    fetchText(`https://www.cricbuzz.com/cricket-team/${slug}/${teamId}/schedule`, 8500).catch(() => ''),
    fetchText('https://www.cricbuzz.com/cricket-match/live-scores', 8000).catch(() => '')
  ]);

  const byId = new Map();
  // Priority: live-scores > results > schedule so active live score wins
  for (const m of parseCricbuzzTeamPage(schHtml, teamId, defaultFormat)) byId.set(m.matchId, m);
  for (const m of parseCricbuzzTeamPage(resHtml, teamId, defaultFormat)) byId.set(m.matchId, m);
  for (const m of parseCricbuzzLivePageForTeam(liveHtml, teamId, defaultFormat)) {
    const prev = byId.get(m.matchId);
    if (!prev || m.isLive || (m.scoreLine && !prev.scoreLine)) byId.set(m.matchId, m);
  }

  const all = Array.from(byId.values());
  const liveMatches = all.filter((m) => m.isLive);
  const recentGames = all
    .filter((m) => m.completed)
    .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
  const upcomingGames = all
    .filter((m) => !m.completed && !m.isLive)
    .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));

  return { liveMatches, recentGames, upcomingGames };
}

async function fetchCricketScorecard(matchId) {
  const id = String(matchId || '').replace(/[^0-9]/g, '');
  if (!id) throw new Error('Invalid cricket match ID');
  const html = await fetchText(`https://www.cricbuzz.com/live-cricket-scorecard/${id}`, 9000);
  const txt = extractNextFText(html);
  const hdr = findJsonByKey(txt, 'matchHeader')[0] || {};
  const scoreCardArr = findJsonByKey(txt, 'scoreCard')[0] || [];

  const stateLower = String(hdr.state || '').toLowerCase();
  const complete = Boolean(hdr.complete || stateLower === 'complete' || stateLower === 'abandon' || stateLower === 'no result');
  const isLive = !complete && Boolean(scoreCardArr.length);

  const innings = (Array.isArray(scoreCardArr) ? scoreCardArr : []).map((inn, idx) => {
    const batDet = inn.batTeamDetails || {};
    const bowlDet = inn.bowlTeamDetails || {};
    const sd = inn.scoreDetails || {};
    const ex = inn.extrasData || {};

    const batters = Object.values(batDet.batsmenData || {})
      .filter((b) => b && (b.batName || b.batShortName))
      .map((b) => {
        const outDesc = String(b.outDesc || '').trim();
        const didNotBat = !outDesc && Number(b.balls || 0) === 0 && Number(b.runs || 0) === 0;
        return {
          name: b.batName || b.batShortName || '',
          shortName: b.batShortName || b.batName || '',
          isCaptain: Boolean(b.isCaptain),
          isKeeper: Boolean(b.isKeeper),
          runs: Number(b.runs ?? 0),
          balls: Number(b.balls ?? 0),
          fours: Number(b.fours ?? 0),
          sixes: Number(b.sixes ?? 0),
          strikeRate: b.strikeRate !== undefined && b.strikeRate !== null ? Number(b.strikeRate).toFixed(1) : '0.0',
          outDesc: outDesc || (didNotBat ? 'Did not bat' : 'not out'),
          isNotOut: outDesc.toLowerCase() === 'not out' || outDesc.toLowerCase() === 'batting',
          didNotBat
        };
      });

    const bowlers = Object.values(bowlDet.bowlersData || {})
      .filter((b) => b && (b.bowlName || b.bowlShortName))
      .map((b) => ({
        name: b.bowlName || b.bowlShortName || '',
        overs: b.overs ?? '0',
        maidens: Number(b.maidens ?? 0),
        runs: Number(b.runs ?? 0),
        wickets: Number(b.wickets ?? 0),
        economy: b.economy !== undefined && b.economy !== null ? Number(b.economy).toFixed(2) : '0.00',
        wides: Number(b.wides ?? 0),
        noBalls: Number(b.no_balls ?? 0)
      }));

    const fallOfWickets = Object.values(inn.wicketsData || {})
      .filter((w) => w && w.wktNbr)
      .sort((a, b) => Number(a.wktNbr) - Number(b.wktNbr))
      .map((w) => ({
        wktNbr: Number(w.wktNbr),
        batName: w.batName || '',
        runs: Number(w.wktRuns ?? 0),
        overs: w.wktOver ?? ''
      }));

    return {
      inningsId: inn.inningsId || idx + 1,
      teamName: batDet.batTeamName || `Innings ${idx + 1}`,
      teamShort: batDet.batTeamShortName || batDet.batTeamName || `Inn ${idx + 1}`,
      bowlTeamName: bowlDet.bowlTeamName || '',
      runs: sd.runs ?? 0,
      wickets: sd.wickets ?? 0,
      overs: sd.overs ?? 0,
      runRate: sd.runRate !== undefined && sd.runRate !== null ? Number(sd.runRate).toFixed(2) : '',
      declared: Boolean(sd.declared || sd.isDeclared),
      scoreDisplay: fmtInningsObj(sd),
      extras: {
        total: Number(ex.total ?? 0),
        wides: Number(ex.wides ?? 0),
        noBalls: Number(ex.noBalls ?? 0),
        byes: Number(ex.byes ?? 0),
        legByes: Number(ex.legByes ?? 0),
        penalty: Number(ex.penalty ?? 0)
      },
      batters: batters.filter((b) => !b.didNotBat),
      didNotBat: batters.filter((b) => b.didNotBat).map((b) => b.name),
      bowlers,
      fallOfWickets
    };
  });

  const potm = (hdr.playersOfTheMatch || []).map((p) => p.fullName || p.name).filter(Boolean).join(', ');
  const toss = hdr.tossResults?.tossWinnerName
    ? `${hdr.tossResults.tossWinnerName} won the toss and opted to ${String(hdr.tossResults.decision || '').toLowerCase()}`
    : '';

  return {
    matchId: id,
    series: hdr.seriesName || hdr.seriesDesc || '',
    matchDesc: hdr.matchDescription || '',
    format: hdr.matchFormat || '',
    state: hdr.state || '',
    isLive,
    complete,
    status: hdr.status || '',
    toss,
    playerOfTheMatch: potm,
    date: hdr.matchStartTimestamp ? new Date(Number(hdr.matchStartTimestamp)).toISOString() : '',
    cricbuzzUrl: `https://www.cricbuzz.com/live-cricket-scorecard/${id}`,
    innings,
    updatedAt: new Date().toISOString()
  };
}

async function fetchCricketPolymarket(prefix, keywords) {
  const out = [];
  const seen = new Set();
  try {
    const urls = [
      'https://gamma-api.polymarket.com/events?active=true&closed=false&limit=60&tag_slug=cricket',
      'https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=60&tag_slug=cricket'
    ];
    for (const url of urls) {
      const payload = await fetchJson(url, 8000).catch(() => []);
      for (const item of Array.isArray(payload) ? payload : []) {
        const subs = Array.isArray(item.markets) ? item.markets : [item];
        for (const m of subs) {
          const text = `${item.title || ''} ${m.question || ''} ${m.groupItemTitle || ''}`.toLowerCase();
          if (!keywords.some((k) => text.includes(k))) continue;
          const id = String(m.id || m.conditionId || m.slug || m.question);
          if (seen.has(id)) continue;
          seen.add(id);
          let outcomes = [], prices = [];
          try {
            outcomes = typeof m.outcomes === 'string' ? JSON.parse(m.outcomes) : (m.outcomes || []);
            prices = typeof m.outcomePrices === 'string' ? JSON.parse(m.outcomePrices) : (m.outcomePrices || []);
          } catch { /* ignore */ }
          const kIdx = outcomes.findIndex((o) => keywords.some((k) => String(o).toLowerCase().includes(k)));
          const idx = kIdx >= 0 ? kIdx : Math.max(0, outcomes.findIndex((o) => String(o).toLowerCase() === 'yes'));
          const prob = prices[idx] !== undefined ? Number(prices[idx]) * 100 : null;
          if (prob === null || !Number.isFinite(prob) || prob < 0.2 || prob > 99.8) continue;
          const d1 = typeof m.oneDayPriceChange === 'number' ? m.oneDayPriceChange * 100 : null;
          const w1 = typeof m.oneWeekPriceChange === 'number' ? m.oneWeekPriceChange * 100 : null;
          const title = m.groupItemTitle && item.title && !m.question?.toLowerCase().includes(keywords[0]) ? `${item.title}: ${m.groupItemTitle}` : (m.question || item.title);
          const rec = await recordFuturesPoint({
            marketId: `${prefix}_poly_${id}`,
            title,
            category: text.includes(' vs ') ? 'match' : (text.includes('ipl') ? 'ipl' : 'futures'),
            latestProb: Number(prob.toFixed(1)),
            change24h: d1,
            oneDayAgoProb: d1 !== null ? Math.max(0.1, Math.min(99.9, prob - d1)) : null,
            oneWeekAgoProb: w1 !== null ? Math.max(0.1, Math.min(99.9, prob - w1)) : null,
            volume: Number(m.volumeNum || m.volume || (subs.length === 1 ? item.volume : 0) || 0),
            url: item.slug ? `https://polymarket.com/event/${item.slug}` : 'https://polymarket.com/sports/cricket'
          });
          out.push(rec);
        }
      }
    }
  } catch { /* ignore */ }
  const stored = out.length ? out : (await safeListCollection('futuresHistory', 25)).filter((f) => String(f.marketId || f.id).startsWith(`${prefix}_`));
  return { futures: stored.slice(0, 12), updatedAt: new Date().toISOString() };
}

function estimateDateFromRelative(label) {
  const now = Date.now();
  if (!label) return new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const s = String(label).toLowerCase().trim();
  if (s.includes('just now') || s === 'live' || s.startsWith('live ')) return new Date(now).toISOString();
  const m = s.match(/(\d+)\s*(seconds?|secs?|s|minutes?|mins?|months?|mos?|mo|m|hours?|hrs?|h|days?|d|weeks?|wks?|w|years?|yrs?|y)\b/);
  if (!m) return new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  const n = Number(m[1]);
  const u = m[2];
  let mult = 3600 * 1000;
  if (u === 's' || u.startsWith('sec')) mult = 1000;
  else if (u === 'mo' || u.startsWith('mo')) mult = 30 * 24 * 3600 * 1000;
  else if (u === 'm' || u.startsWith('min')) mult = 60 * 1000;
  else if (u === 'h' || u.startsWith('hr') || u.startsWith('hour')) mult = 3600 * 1000;
  else if (u === 'd' || u.startsWith('day')) mult = 24 * 3600 * 1000;
  else if (u === 'w' || u.startsWith('wk') || u.startsWith('week')) mult = 7 * 24 * 3600 * 1000;
  else if (u === 'y' || u.startsWith('yr') || u.startsWith('year')) mult = 365 * 24 * 3600 * 1000;
  return new Date(now - n * mult).toISOString();
}

async function searchYouTubeCricket(query, playerFilters, keywords, maxItems = 12) {
  try {
    const html = await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIIBA%253D%253D`, 9000);
    const idx = html.indexOf('var ytInitialData = ');
    if (idx < 0) return [];
    const sub = html.slice(idx + 20);
    const end = sub.indexOf(';</script>');
    if (end < 0) return [];
    const data = JSON.parse(sub.slice(0, end));
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const out = [];
    for (const sec of sections) {
      for (const it of sec?.itemSectionRenderer?.contents || []) {
        const vr = it.videoRenderer;
        if (!vr?.videoId) continue;
        const title = vr.title?.runs?.map((r) => r.text).join('') || '';
        const channel = vr.ownerText?.runs?.[0]?.text || 'YouTube';
        const lower = title.toLowerCase();
        if (!keywords.some((k) => `${lower} ${channel.toLowerCase()}`.includes(k))) continue;
        const players = playerFilters.filter((p) => lower.includes(p.toLowerCase().split(' ').pop()));
        const category = lower.includes('analysis') || lower.includes('auction') || lower.includes('preview') || lower.includes('review') || lower.includes('podcast') ? 'analysis'
          : (players.length && !lower.includes('match highlights') ? 'player' : 'match');
        const duration = vr.lengthText?.simpleText || '';
        if (category !== 'analysis' && parseDurationMinutes(duration) >= 25) continue;
        const publishedLabel = vr.publishedTimeText?.simpleText || '';
        out.push({
          videoId: vr.videoId, title, channel,
          publishedLabel,
          publishedAt: estimateDateFromRelative(publishedLabel),
          duration,
          views: vr.shortViewCountText?.simpleText || '',
          thumbnail: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          category, players
        });
        if (out.length >= maxItems) break;
      }
      if (out.length >= maxItems) break;
    }
    return out;
  } catch { return []; }
}

function tsToSec(ts) {
  const p = ts.split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : (p.length === 2 ? p[0] * 60 + p[1] : 0);
}

async function fetchCricketPodcastsFor(keywords) {
  if (!cricketPodCache || (Date.now() - cricketPodCachedAt) > 12 * 3600 * 1000) {
    try {
      const data = await fetchJson(`https://itunes.apple.com/lookup?id=${CRICKET_PODCASTS.map((s) => s.appleId).join(',')}`);
      const byId = new Map((data.results || []).map((r) => [String(r.collectionId || r.trackId), r]));
      cricketPodCache = CRICKET_PODCASTS.map((s) => {
        const r = byId.get(s.appleId) || {};
        return { ...s, feedUrl: r.feedUrl, artwork: r.artworkUrl600 || r.artworkUrl100 || '', appleUrl: r.collectionViewUrl || '' };
      }).filter((s) => s.feedUrl);
      cricketPodCachedAt = Date.now();
    } catch { /* ignore */ }
  }
  const shows = cricketPodCache || [];
  const allEpisodes = [];
  const matchedMentions = [];

  await Promise.all(shows.map(async (show) => {
    try {
      const doc = xmlParser.parse(await fetchText(show.feedUrl, 8500));
      const items = asArray(doc?.rss?.channel?.item).slice(0, 14);
      for (const it of items) {
        const title = stripHtml(textVal(it.title));
        const rawDesc = textVal(it['content:encoded'] || it.description || it['itunes:summary']);
        const clean = stripHtml(rawDesc);
        const lines = clean.split(/\r?\n|(?=\(?\b\d{1,2}:\d{2}(?::\d{2})?\)?)/).map((l) => l.trim()).filter(Boolean);
        const re = /(?:[\(\[]?)(\d{1,2}:\d{2}(?::\d{2})?)(?:[\)\]]?)/;
        const segments = [];
        const seen = new Set();
        for (const line of lines) {
          if (!keywords.some((k) => line.toLowerCase().includes(k))) continue;
          const m = line.match(re);
          if (m) {
            const sec = tsToSec(m[1]);
            if (!seen.has(sec)) {
              seen.add(sec);
              segments.push({ timestamp: m[1], seconds: sec, label: line.replace(re, '').replace(/^[\s\-–—:•|]+/, '').slice(0, 130) || 'Discussion segment' });
            }
          }
        }
        const ep = {
          showName: show.name, hosts: show.hosts, title,
          description: clean.slice(0, 280),
          audioUrl: it.enclosure?.['@_url'] || '',
          link: textVal(it.link) || show.appleUrl,
          pubDate: parseDateSafe(it.pubDate),
          duration: formatDuration(it['itunes:duration']),
          artwork: it['itunes:image']?.['@_href'] || show.artwork,
          segments: segments.slice(0, 5),
          matchedTerms: keywords.filter((k) => `${title} ${clean}`.toLowerCase().includes(k)).slice(0, 4)
        };
        allEpisodes.push(ep);
        if (ep.matchedTerms.length > 0) matchedMentions.push(ep);
      }
    } catch { /* ignore */ }
  }));

  allEpisodes.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  matchedMentions.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return { shows, teamEpisodes: allEpisodes.slice(0, 14), nationalMentions: matchedMentions.slice(0, 14), updatedAt: new Date().toISOString() };
}

async function fetchRedditSub(subName) {
  const mapPost = (p) => {
    const text = `${p.title} ${p.link_flair_text || ''}`.toLowerCase();
    const isImg = p.post_hint === 'image' || /\.(jpg|jpeg|png|gif|webp)$/i.test(p.url || '');
    const category = text.includes('match thread') || text.includes('post match') ? 'gamethread'
      : (text.includes('auction') || text.includes('squad') || text.includes('selection') || text.includes('xi') || text.includes('trade') || text.includes('transfer') || text.includes('rumor') ? 'trade'
      : (text.includes('meme') || text.includes('shitpost') || isImg ? 'meme' : 'discussion'));
    const permalink = p.permalink && p.permalink.startsWith('/') ? `https://www.reddit.com${p.permalink}` : (p.full_link || `https://www.reddit.com/r/${subName}`);
    return {
      id: p.id || `${subName}_${p.created_utc}`,
      title: p.title,
      author: p.author ? `u/${p.author}` : '',
      flair: p.link_flair_text || '',
      score: p.score ?? 0,
      comments: p.num_comments ?? 0,
      createdAt: new Date((p.created_utc || 0) * 1000).toISOString(),
      url: permalink,
      externalUrl: p.url || '',
      selftext: (p.selftext || '').slice(0, 200),
      thumbnail: p.preview?.images?.[0]?.source?.url || (p.thumbnail?.startsWith('http') ? p.thumbnail : ''),
      category,
      stickied: Boolean(p.stickied)
    };
  };

  try {
    const res = await fetch(`https://www.reddit.com/r/${subName}/hot.json?limit=30&raw_json=1`, {
      headers: { 'User-Agent': 'web:sportshub:v1.9 (by /u/sportshub_app)' },
      signal: AbortSignal.timeout(6500)
    });
    if (res.ok) {
      const data = await res.json();
      const rows = (data?.data?.children || []).map((c) => c.data).filter((p) => p?.title).map(mapPost);
      if (rows.length) return rows;
    }
  } catch { /* fallback to Pullpush */ }

  try {
    const res = await fetch(`https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(subName)}&size=30&sort=desc&sort_type=created_utc`, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(6500)
    });
    if (res.ok) {
      const data = await res.json();
      const rows = (data?.data || []).filter((p) => p?.title && !p.removed_by_category).map(mapPost);
      if (rows.length) return rows;
    }
  } catch { /* fallback to RSS */ }

  const rssRows = (await fetchRssItems(`https://www.reddit.com/r/${subName}/hot/.rss?limit=25`, `r/${subName}`, 'reddit')).map((r, i) => ({
    id: `${subName}_${i}`, title: r.title, author: r.source || `r/${subName}`, flair: '', score: null, comments: null,
    createdAt: r.pubDate, url: r.link, externalUrl: '', selftext: r.description.slice(0, 180), thumbnail: '', category: 'discussion', stickied: false
  }));
  if (rssRows.length) return rssRows;

  // Final Cloud-Run-safe fallback: recent threads indexed from r/<subName>
  const gRows = await fetchRssItems(
    `https://news.google.com/rss/search?q=site:reddit.com/r/${encodeURIComponent(subName)}+when:14d&hl=en-US&gl=US&ceid=US:en`,
    `r/${subName}`,
    'reddit'
  );
  return gRows.slice(0, 22).map((r, i) => ({
    id: `${subName}_g_${i}`,
    title: r.title.replace(/\s*:\s*r\/\w+\s*$/i, '').trim(),
    author: `r/${subName}`,
    flair: '',
    score: null,
    comments: null,
    createdAt: r.pubDate,
    url: r.link,
    externalUrl: '',
    selftext: r.description.slice(0, 180),
    thumbnail: '',
    category: 'discussion',
    stickied: false
  }));
}

// ---------- INDIA EXPORTS ----------
async function fetchIndiaSchedule() {
  const cb = await fetchCricbuzzTeamMatches('india', 2, 'T20I').catch(() => ({ liveMatches: [], recentGames: [], upcomingGames: [] }));
  const now = Date.now();
  const fallbackUpcoming = INDIA_FIXTURES_2026_27.filter((f) => new Date(f.date).getTime() > now - 4 * 3600 * 1000);
  const fallbackRecent = INDIA_FIXTURES_2026_27.filter((f) => new Date(f.date).getTime() <= now - 4 * 3600 * 1000).reverse();

  const liveMatches = cb.liveMatches || [];
  const recentGames = (cb.recentGames && cb.recentGames.length) ? cb.recentGames : fallbackRecent;
  const upcomingGames = (cb.upcomingGames && cb.upcomingGames.length) ? cb.upcomingGames : fallbackUpcoming;

  return {
    liveMatches,
    nextMatch: upcomingGames[0] || null,
    lastMatch: recentGames[0] || null,
    upcomingGames,
    recentGames,
    iccRankings: INDIA_CONTRACTS_2026.iccRankings,
    updatedAt: new Date().toISOString()
  };
}

async function fetchIndiaNews() {
  const [cricinfo, googleBeat, googleSelection] = await Promise.all([
    fetchRssItems('https://www.espncricinfo.com/rss/content/story/feeds/6.xml', 'ESPNcricinfo', 'beat'),
    fetchRssItems('https://news.google.com/rss/search?q=%22India+cricket%22+OR+%22Team+India%22+(T20I+OR+ODI+OR+Test+OR+BCCI)+when:7d&hl=en-US&gl=US&ceid=US:en', 'Cricket Wire', 'national'),
    fetchRssItems('https://news.google.com/rss/search?q=%22Team+India%22+(squad+OR+injury+OR+Border-Gavaskar+OR+Bumrah)+when:14d&hl=en-US&gl=US&ceid=US:en', 'Squad Watch', 'rumor')
  ]);
  const seen = new Set();
  const articles = [...cricinfo, ...googleBeat, ...googleSelection].filter((a) => {
    const k = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 36);
  return { articles, reporters: INDIA_BEAT, updatedAt: new Date().toISOString() };
}

async function fetchIndiaVideos() {
  const playerFilters = ['Shubman Gill', 'Yashasvi Jaiswal', 'Jasprit Bumrah', 'Suryakumar Yadav', 'Abhishek Sharma', 'Rishabh Pant', 'Hardik Pandya', 'Virat Kohli', 'Rohit Sharma'];
  const classifyInd = (title) => {
    const lower = String(title || '').toLowerCase();
    const players = playerFilters.filter((p) => lower.includes(p.toLowerCase().split(' ').pop()));
    const category = lower.includes('analysis') || lower.includes('preview') || lower.includes('review') || lower.includes('podcast') || lower.includes('press conference') ? 'analysis'
      : (players.length && !lower.includes('highlights') ? 'player' : 'match');
    return { category, players };
  };
  const WOMENS_EXCLUDE_RE = /\b(women|women's|wpl|indw|ausw|engw|slw|mandhana|harmanpreet|amanjot|shafali|jemimah|deepti|sree charani|renuka|richa ghosh|pooja vastrakar|potchefstroom)\b/i;
  const all = (await Promise.all([
    fetchStaylivePortalVideos('https://www.bcci.tv/international/men/videos', 'https://www.bcci.tv', 'BCCI.tv', {
      excludeRe: WOMENS_EXCLUDE_RE,
      classifyFn: classifyInd,
      maxItems: 10,
      sourceBadge: 'BCCI.TV'
    }),
    fetchOfficialChannelRss('UCXnFh8S94wQCPw-p6j6bX9A', 'BCCI', { maxItems: 8, classifyFn: classifyInd }),
    fetchOfficialChannelRss('UCt2JXOLNxqry7B_4rRZME3Q', 'ICC', { keywords: INDIA_KEYWORDS, maxItems: 8, classifyFn: classifyInd }),
    fetchOfficialChannelRss('UC2iihojySb58j_Q4zL7VI5w', 'Star Sports', { keywords: INDIA_KEYWORDS, maxItems: 8, classifyFn: classifyInd }),
    fetchOfficialChannelRss('UCSRQXk5yErn4e14vN76upOw', 'Cricbuzz', { keywords: INDIA_KEYWORDS, maxItems: 8, classifyFn: classifyInd }),
    fetchOfficialChannelRss('UCujuVKmt_utAQZJghxlRMIQ', 'ESPNcricinfo', { keywords: INDIA_KEYWORDS, maxItems: 8, classifyFn: classifyInd }),
    fetchOfficialChannelRss('UCkBY0aHJP9BwjZLDYxAQrKg', 'cricket.com.au', { keywords: INDIA_KEYWORDS, maxItems: 6, classifyFn: classifyInd }),
    searchYouTubeCricket('India cricket highlights BCCI OR Star Sports OR JioHotstar OR Sony LIV', playerFilters, INDIA_KEYWORDS, 12),
    searchYouTubeCricket('Team India cricket highlights Bumrah OR Jaiswal OR Suryakumar OR Gill', playerFilters, INDIA_KEYWORDS, 10)
  ])).flat();
  const mensOnly = all.filter((v) => !WOMENS_EXCLUDE_RE.test(v?.title || ''));
  const videos = curateTeamVideos(mensOnly, { maxItems: 28 });
  return { videos, playerFilters, updatedAt: new Date().toISOString() };
}

async function fetchIndiaSocials() {
  const [indiaSub, selectionWire] = await Promise.all([
    fetchRedditSub('IndiaCricket'),
    fetchRssItems('https://news.google.com/rss/search?q=%22Team+India%22+(squad+OR+selection+OR+injury+OR+captain)+when:14d&hl=en-US&gl=US&ceid=US:en', 'Selection Wire', 'rumor')
  ]);
  return { reddit: indiaSub, tradeRumors: selectionWire.slice(0, 12), beatDirectory: INDIA_BEAT, updatedAt: new Date().toISOString() };
}

async function getOrSeedIndiaContracts() {
  const ex = await safeGetDoc('capAssets', 'india-cricket-2026-27');
  if (ex && Array.isArray(ex.players) && ex.players.length) return ex;
  await safeSetDoc('capAssets', 'india-cricket-2026-27', INDIA_CONTRACTS_2026);
  return INDIA_CONTRACTS_2026;
}

// ---------- SUNRISERS HYDERABAD EXPORTS ----------
async function fetchSrhSchedule() {
  const cb = await fetchCricbuzzTeamMatches('sunrisers-hyderabad', 255, 'IPL').catch(() => ({ liveMatches: [], recentGames: [], upcomingGames: [] }));
  const liveMatches = cb.liveMatches || [];
  const recentGames = cb.recentGames || [];
  const upcomingGames = cb.upcomingGames || [];
  const fallbackNext = {
    id: 'srh_ipl_2027',
    date: '2027-03-22T14:00:00Z',
    format: 'IPL 2027',
    series: 'TATA IPL 2027',
    matchLabel: 'IPL 2027 Season Opener Window',
    venue: 'Rajiv Gandhi Intl Stadium, Uppal, Hyderabad',
    broadcast: 'JioHotstar / Star Sports / Willow TV'
  };
  return {
    liveMatches,
    nextMatch: upcomingGames[0] || fallbackNext,
    lastMatch: recentGames[0] || null,
    upcomingGames,
    recentGames,
    ipl2026Standings: SRH_IPL_2027_ASSETS.ipl2026Standings,
    updatedAt: new Date().toISOString()
  };
}

async function fetchSrhNews() {
  const [srhNews, auctionNews, cricGlobal, cricIndia] = await Promise.all([
    fetchRssItems('https://news.google.com/rss/search?q=Sunrisers+Hyderabad+IPL&hl=en-US&gl=US&ceid=US:en', 'SRH Wire', 'beat'),
    fetchRssItems('https://news.google.com/rss/search?q=IPL+2027+Sunrisers+OR+Klaasen+OR+Cummins+OR+%22Abhishek+Sharma%22&hl=en-US&gl=US&ceid=US:en', 'IPL Auction & Rumors', 'rumor'),
    fetchRssItems('https://www.espncricinfo.com/rss/content/story/feeds/0.xml', 'ESPNcricinfo', 'national'),
    fetchRssItems('https://www.espncricinfo.com/rss/content/story/feeds/6.xml', 'ESPNcricinfo', 'national')
  ]);
  const srhFilter = (a) => /sunrisers|hyderabad|\bsrh\b|ipl|cummins|klaasen|abhishek|ishan kishan|nitish|hetmyer|rachin|natarajan|khaleel/i.test(a.title);
  const cricMatched = [...cricGlobal, ...cricIndia].filter(srhFilter);
  const seen = new Set();
  let articles = [...srhNews, ...auctionNews, ...cricMatched].filter((a) => {
    const k = a.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!k || seen.has(k)) return false;
    seen.add(k); return true;
  }).sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate)).slice(0, 32);

  // If external RSS feeds are quiet/rate-limited, surface top r/SunrisersHyderabad news/discussion items
  if (articles.length < 3) {
    const subPosts = await fetchRedditSub('SunrisersHyderabad').catch(() => []);
    for (const p of subPosts.slice(0, 8)) {
      const k = p.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      articles.push({
        title: p.title,
        link: p.url,
        pubDate: p.createdAt,
        description: p.selftext || '',
        source: 'r/SunrisersHyderabad',
        tier: 'beat'
      });
    }
  }
  return { articles: articles.slice(0, 32), reporters: INDIA_BEAT, updatedAt: new Date().toISOString() };
}

async function fetchSrhVideos() {
  const playerFilters = ['Abhishek Sharma', 'Heinrich Klaasen', 'Pat Cummins', 'Ishan Kishan', 'Nitish Kumar Reddy', 'Bailapudi Yeswanth', 'Shimron Hetmyer', 'Rachin Ravindra', 'Shai Hope'];
  const classifySrh = (title) => {
    const lower = String(title || '').toLowerCase();
    const players = playerFilters.filter((p) => lower.includes(p.toLowerCase().split(' ').pop()));
    const category = lower.includes('analysis') || lower.includes('auction') || lower.includes('preview') || lower.includes('review') ? 'analysis'
      : (players.length && !lower.includes('highlights') ? 'player' : 'match');
    return { category, players };
  };
  const all = (await Promise.all([
    fetchStaylivePortalVideos('https://www.iplt20.com/teams/sunrisers-hyderabad/videos', 'https://www.iplt20.com', 'IPLT20.com', {
      classifyFn: classifySrh,
      maxItems: 10,
      sourceBadge: 'IPLT20.COM'
    }),
    fetchStaylivePortalVideos('https://www.iplt20.com/videos/highlights', 'https://www.iplt20.com', 'IPLT20.com', {
      keywords: SRH_KEYWORDS,
      classifyFn: classifySrh,
      maxItems: 6,
      sourceBadge: 'IPLT20.COM'
    }),
    fetchOfficialChannelRss('UCaxHbDV5tHkLOzAdUiauSNg', 'Sunrisers Hyderabad', { maxItems: 10, classifyFn: classifySrh }),
    fetchOfficialChannelRss('UCSRQXk5yErn4e14vN76upOw', 'Cricbuzz', { keywords: SRH_KEYWORDS, maxItems: 6, classifyFn: classifySrh }),
    fetchOfficialChannelRss('UCujuVKmt_utAQZJghxlRMIQ', 'ESPNcricinfo', { keywords: SRH_KEYWORDS, maxItems: 6, classifyFn: classifySrh }),
    searchYouTubeCricket('Sunrisers Hyderabad SRH IPL highlights', playerFilters, SRH_KEYWORDS, 12),
    searchYouTubeCricket('Abhishek Sharma OR Heinrich Klaasen OR Pat Cummins SRH highlights', playerFilters, SRH_KEYWORDS, 10)
  ])).flat();
  const videos = curateTeamVideos(all, { maxItems: 28 });
  return { videos, playerFilters, updatedAt: new Date().toISOString() };
}

async function fetchSrhSocials() {
  const [srhSub, rumorWire] = await Promise.all([
    fetchRedditSub('SunrisersHyderabad'),
    fetchRssItems('https://news.google.com/rss/search?q=%22Sunrisers+Hyderabad%22+(auction+OR+playing+XI+OR+Cummins+injury+OR+trade)+when:21d&hl=en-US&gl=US&ceid=US:en', 'SRH Chatter', 'rumor')
  ]);
  return { reddit: srhSub, tradeRumors: rumorWire.slice(0, 12), beatDirectory: INDIA_BEAT, updatedAt: new Date().toISOString() };
}

async function getOrSeedSrhAssets() {
  const ex = await safeGetDoc('capAssets', 'srh-ipl-2027');
  if (ex && Array.isArray(ex.players) && ex.players.length) return ex;
  await safeSetDoc('capAssets', 'srh-ipl-2027', SRH_IPL_2027_ASSETS);
  return SRH_IPL_2027_ASSETS;
}

module.exports = {
  fetchCricketScorecard,
  fetchCricbuzzTeamMatches,
  fetchCricketPolymarket,
  searchYouTubeCricket,
  fetchCricketPodcastsFor,
  fetchRedditSub,
  fetchRssItems,
  INDIA_BEAT,
  // India
  fetchIndiaSchedule,
  fetchIndiaNews,
  fetchIndiaVideos,
  fetchIndiaSocials,
  fetchIndiaPodcasts: () => fetchCricketPodcastsFor(INDIA_KEYWORDS),
  fetchIndiaMarkets: () => fetchCricketPolymarket('ind', ['india', 'border-gavaskar', 'world test championship', 'cricket']),
  getOrSeedIndiaContracts,
  // SRH
  fetchSrhSchedule,
  fetchSrhNews,
  fetchSrhVideos,
  fetchSrhSocials,
  fetchSrhPodcasts: () => fetchCricketPodcastsFor(SRH_KEYWORDS),
  fetchSrhMarkets: () => fetchCricketPolymarket('srh', ['sunrisers', 'hyderabad', 'ipl', 'srh']),
  getOrSeedSrhAssets
};
