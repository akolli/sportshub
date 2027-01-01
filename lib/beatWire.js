// Live Journalist & Beat-Writer Wire Aggregator (All 7 Teams)
// Pulls verified active Bluesky journalist timelines (free official public API, zero key)
// + journalist-attributed X reposts ([Slater], [Shams], [Barrows], [Ornstein], etc.) from Reddit.

const UA = 'Mozilla/5.0 (compatible; SportsHub/1.0)';

const NBA_INSIDERS = [
  { handle: 'mikeascotto.bsky.social', name: 'Michael Scotto', outlet: 'HoopsHype', dedicated: false },
  { handle: 'jakelfischer.bsky.social', name: 'Jake Fischer', outlet: 'The Stein Line', dedicated: false },
  { handle: 'shamsbot.bsky.social', name: 'Shams Charania (Wire)', outlet: 'ESPN', dedicated: false }
];

const TEAM_WIRE_CFG = {
  pistons: {
    keywords: ['pistons', 'detroit pistons', 'cade', 'cunningham', 'jalen duren', 'duren', 'ausar', 'ron holland', 'bickerstaff', 'trajan langdon', 'duncan robinson', 'john collins', 'isaiah joe', 'kevin huerter', 'daniss jenkins', 'little caesars arena'],
    searchQuery: 'Detroit Pistons',
    accounts: [
      { handle: 'omarisankofa.bsky.social', name: 'Omari Sankofa II', outlet: 'Detroit Free Press', dedicated: true },
      { handle: 'hunterpatterson.bsky.social', name: 'Hunter Patterson', outlet: 'The Athletic', dedicated: true },
      { handle: 'oobh.bsky.social', name: 'Order of the Blazing Horse', outlet: 'Detroit Bad Boys / Pod', dedicated: true },
      { handle: 'detroitnews.com', name: 'The Detroit News', outlet: 'The Detroit News', dedicated: false },
      ...NBA_INSIDERS
    ]
  },
  warriors: {
    keywords: ['warriors', 'golden state', 'gsw', 'curry', 'steph', 'jimmy butler', 'butler', 'draymond', 'porzingis', 'moody', 'podziemski', 'horford', 'melton', 'kerr', 'chase center', 'dubs'],
    searchQuery: 'Golden State Warriors',
    accounts: [
      { handle: 'anthonyvslater.bsky.social', name: 'Anthony Slater', outlet: 'ESPN', dedicated: true },
      { handle: 'montepoole.bsky.social', name: 'Monte Poole', outlet: 'NBC Sports Bay Area', dedicated: true },
      { handle: 'kerithburke.bsky.social', name: 'Kerith Burke', outlet: 'NBC Sports Bay Area', dedicated: true },
      { handle: 'nbcswarriors.bsky.social', name: 'Warriors on NBCSBA', outlet: 'NBC Sports Bay Area', dedicated: true },
      { handle: 'goldenstateofmind.bsky.social', name: 'Golden State of Mind', outlet: 'SB Nation', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  // All 28 additional NBA teams (verified Bluesky beat writers + keyword-filtered NBA insiders)
  'nba-1': {
    keywords: ['hawks', 'atlanta hawks', 'trae young', 'jalen johnson', 'risacher', 'dyson daniels', 'okongwu'],
    accounts: [
      { handle: 'williamslaurenl.bsky.social', name: 'Lauren L. Williams', outlet: 'AJC', dedicated: true },
      { handle: 'klchouinard.bsky.social', name: 'Kevin Chouinard', outlet: 'Hawks.com', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-2': {
    keywords: ['celtics', 'boston celtics', 'tatum', 'jaylen brown', 'derrick white', 'pritchard', 'mazzulla'],
    accounts: [
      { handle: 'johnkaralis.com', name: 'John Karalis', outlet: 'Celtics on SI / Locked On', dedicated: true },
      { handle: 'byjayking.bsky.social', name: 'Jay King', outlet: 'The Athletic', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-3': {
    keywords: ['pelicans', 'new orleans pelicans', 'zion', 'trey murphy', 'herb jones', 'dejounte'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-4': {
    keywords: ['bulls', 'chicago bulls', 'giddey', 'coby white', 'buzelis', 'vucevic'],
    accounts: [
      { handle: 'jxlorenzi.bsky.social', name: 'Joel Lorenzi', outlet: 'The Athletic', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-5': {
    keywords: ['cavaliers', 'cavs', 'cleveland cavaliers', 'donovan mitchell', 'mobley', 'garland', 'jarrett allen'],
    accounts: [
      { handle: 'tonypesta.bsky.social', name: 'Tony Pesta', outlet: 'SB Nation / Fear The Sword', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-6': {
    keywords: ['mavericks', 'mavs', 'dallas mavericks', 'kyrie', 'cooper flagg', 'klay', 'lively', 'pj washington'],
    accounts: [
      { handle: 'mikecurtis2.bsky.social', name: 'Mike Curtis', outlet: 'Dallas Morning News', dedicated: true },
      { handle: 'grantafseth.bsky.social', name: 'Grant Afseth', outlet: 'Dallas Hoops Journal', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-7': {
    keywords: ['nuggets', 'denver nuggets', 'jokic', 'jamal murray', 'aaron gordon', 'christian braun'],
    accounts: [
      { handle: 'milehighrachel.bsky.social', name: 'Rachel Strand', outlet: 'ClutchPoints', dedicated: true },
      { handle: 'bennettdurando.bsky.social', name: 'Bennett Durando', outlet: 'Denver Post', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-10': {
    keywords: ['rockets', 'houston rockets', 'sengun', 'amen thompson', 'jalen green', 'jabari smith', 'udoka'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-11': {
    keywords: ['pacers', 'indiana pacers', 'haliburton', 'siakam', 'nembhard', 'mathurin', 'nesmith', 'carlisle'],
    accounts: [
      { handle: 'scottagness.bsky.social', name: 'Scott Agness', outlet: 'Fieldhouse Files', dedicated: true },
      { handle: 'dustindopirak.bsky.social', name: 'Dustin Dopirak', outlet: 'Indianapolis Star', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-12': {
    keywords: ['clippers', 'la clippers', 'kawhi', 'harden', 'zubac', 'ty lue'],
    accounts: [
      { handle: 'lawmurraythenu.bsky.social', name: 'Law Murray', outlet: 'The Athletic', dedicated: true },
      { handle: 'tomerazarly.bsky.social', name: 'Tomer Azarly', outlet: 'ClutchPoints', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-13': {
    keywords: ['lakers', 'los angeles lakers', 'luka', 'doncic', 'reaves', 'jj redick', 'rui hachimura'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-14': {
    keywords: ['heat', 'miami heat', 'bam adebayo', 'herro', 'spoelstra', 'jaquez', 'ware'],
    accounts: [
      { handle: 'irawinderman.bsky.social', name: 'Ira Winderman', outlet: 'South Florida Sun Sentinel', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-15': {
    keywords: ['bucks', 'milwaukee bucks', 'giannis', 'antetokounmpo', 'kuzma', 'doc rivers'],
    accounts: [
      { handle: 'fmaddennba.bsky.social', name: 'Frank Madden', outlet: 'Locked On Bucks', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-16': {
    keywords: ['timberwolves', 'wolves', 'minnesota timberwolves', 'anthony edwards', 'gobert', 'randle', 'naz reid', 'mcdaniels'],
    accounts: [
      { handle: 'jonkrawczynski.bsky.social', name: 'Jon Krawczynski', outlet: 'The Athletic', dedicated: true },
      { handle: 'nbasarah.bsky.social', name: 'Sarah Todd', outlet: 'Minnesota Star Tribune', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-17': {
    keywords: ['nets', 'brooklyn nets', 'cam thomas', 'claxton', 'jordi fernandez', 'egor demin'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-18': {
    keywords: ['knicks', 'new york knicks', 'brunson', 'towns', 'anunoby', 'mikal bridges', 'josh hart'],
    accounts: [
      { handle: 'jledwardsiii.bsky.social', name: 'James L. Edwards III', outlet: 'The Athletic', dedicated: true },
      { handle: 'stevepopper.bsky.social', name: 'Steve Popper', outlet: 'Newsday', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-19': {
    keywords: ['magic', 'orlando magic', 'banchero', 'franz wagner', 'suggs', 'mosley', 'bane'],
    accounts: [
      { handle: 'jbeede.bsky.social', name: 'Jason Beede', outlet: 'Orlando Sentinel', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-20': {
    keywords: ['76ers', 'sixers', 'philadelphia 76ers', 'embiid', 'maxey', 'paul george', 'edgecombe', 'nick nurse'],
    accounts: [
      { handle: 'kyleneubeck.bsky.social', name: 'Kyle Neubeck', outlet: 'PHLY', dedicated: true },
      { handle: 'pompeyonsixers.bsky.social', name: 'Keith Pompey', outlet: 'Philadelphia Inquirer', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-21': {
    keywords: ['suns', 'phoenix suns', 'devin booker', 'booker', 'dillon brooks', 'jalen green'],
    accounts: [
      { handle: 'kellanolson.bsky.social', name: 'Kellan Olson', outlet: 'Arizona Sports', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-22': {
    keywords: ['trail blazers', 'blazers', 'portland trail blazers', 'scoot henderson', 'shaedon sharpe', 'avdija', 'clingan'],
    accounts: [
      { handle: 'freemanjoe.bsky.social', name: 'Joe Freeman', outlet: 'The Oregonian', dedicated: true },
      { handle: 'jwquick.bsky.social', name: 'Jason Quick', outlet: 'The Athletic', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-23': {
    keywords: ['kings', 'sacramento kings', 'sabonis', 'keegan murray', 'lavine', 'derozan', 'monk'],
    accounts: [
      { handle: 'jameshamnba.bsky.social', name: 'James Ham', outlet: 'ESPN 1320 / The Kings Beat', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-24': {
    keywords: ['spurs', 'san antonio spurs', 'wembanyama', 'wemby', 'de\'aaron fox', 'stephon castle', 'dylan harper'],
    accounts: [
      { handle: 'jmcdonaldsa.bsky.social', name: 'Jeff McDonald', outlet: 'San Antonio Express-News', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-25': {
    keywords: ['thunder', 'okc thunder', 'oklahoma city thunder', 'shai', 'gilgeous-alexander', 'chet holmgren', 'jalen williams', 'daigneault'],
    accounts: [
      { handle: 'rylanstiles.bsky.social', name: 'Rylan Stiles', outlet: 'Locked On Thunder / SI', dedicated: true },
      { handle: 'okcdreamteam.bsky.social', name: 'OKC Dream Team', outlet: 'Rahbar & Stiles', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-26': {
    keywords: ['jazz', 'utah jazz', 'markkanen', 'keyonte george', 'walker kessler', 'ace bailey', 'will hardy'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-27': {
    keywords: ['wizards', 'washington wizards', 'alex sarr', 'bilal coulibaly', 'bub carrington', 'tre johnson'],
    accounts: [
      { handle: 'joshrobbins.bsky.social', name: 'Josh Robbins', outlet: 'The Athletic', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-28': {
    keywords: ['raptors', 'toronto raptors', 'scottie barnes', 'rj barrett', 'quickley', 'brandon ingram', 'gradey dick'],
    accounts: [
      { handle: 'jlewenberg.bsky.social', name: 'Josh Lewenberg', outlet: 'TSN', dedicated: true },
      { handle: 'michaelgrangenba.bsky.social', name: 'Michael Grange', outlet: 'Sportsnet', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  'nba-29': {
    keywords: ['grizzlies', 'memphis grizzlies', 'ja morant', 'jaren jackson', 'zach edey', 'jaylen wells'],
    accounts: [...NBA_INSIDERS]
  },
  'nba-30': {
    keywords: ['hornets', 'charlotte hornets', 'lamelo', 'brandon miller', 'kon knueppel', 'miles bridges', 'charles lee'],
    accounts: [
      { handle: 'britishbuzz.bsky.social', name: 'James Plowright', outlet: 'CLTure / Buzz Beat', dedicated: true },
      ...NBA_INSIDERS
    ]
  },
  lions: {
    keywords: ['lions', 'detroit', 'goff', 'gibbs', 'st. brown', 'amon-ra', 'hutchinson', 'sewell', 'laporta', 'campbell', 'holmes', 'branch', 'jameson', 'mcneill', 'ford field'],
    searchQuery: 'Detroit Lions',
    accounts: [
      { handle: 'davebirkett.bsky.social', name: 'Dave Birkett', outlet: 'Detroit Free Press', dedicated: true },
      { handle: 'erikschlitt.bsky.social', name: 'Erik Schlitt', outlet: 'Pride of Detroit', dedicated: true }
    ]
  },
  niners: {
    keywords: ['49ers', 'niners', 'san francisco', 'purdy', 'mccaffrey', 'kittle', 'bosa', 'warner', 'trent williams', 'pearsall', 'shanahan', 'john lynch', 'lenoir', 'levi'],
    searchQuery: 'San Francisco 49ers',
    accounts: [
      { handle: 'mattbarrows.bsky.social', name: 'Matt Barrows', outlet: 'The Athletic', dedicated: true },
      { handle: 'mattmaiocco.bsky.social', name: 'Matt Maiocco', outlet: 'NBC Sports Bay Area', dedicated: true },
      { handle: 'jenniferleechan.bsky.social', name: 'Jennifer Lee Chan', outlet: 'NBC Sports Bay Area', dedicated: true },
      { handle: 'nbcs49ers.bsky.social', name: '49ers on NBCSBA', outlet: 'NBC Sports Bay Area', dedicated: true }
    ]
  },
  manutd: {
    keywords: ['man utd', 'manchester united', 'man united', 'mufc', 'old trafford', 'pochettino', 'bruno fernandes', 'mainoo', 'amad', 'rashford', 'sesko', 'cunha', 'mbeumo', 'de ligt', 'yoro', 'ineos'],
    searchQuery: 'Manchester United',
    accounts: [
      { handle: 'david-ornstein.bsky.social', name: 'David Ornstein', outlet: 'The Athletic', dedicated: false },
      { handle: 'fabrizioromano.yopro20.com', name: 'Fabrizio Romano (Mirror)', outlet: 'Transfer Wire', dedicated: false }
    ]
  },
  india: {
    keywords: ['india', 'bcci', 'bumrah', 'gill', 'jaiswal', 'pant', 'suryakumar', 'hardik', 'jadeja', 'kohli', 'rohit', 'sharma', 'arshdeep', 'kuldeep', 'gambhir', 't20i', 'odi', 'border-gavaskar'],
    searchQuery: 'India cricket',
    accounts: [
      { handle: 'jarrodkimber.bsky.social', name: 'Jarrod Kimber', outlet: 'Good Areas', dedicated: false },
      { handle: 'georgedobell.bsky.social', name: 'George Dobell', outlet: 'The Cricketer', dedicated: false }
    ]
  },
  srh: {
    keywords: ['sunrisers', 'srh', 'hyderabad', 'cummins', 'klaasen', 'abhishek sharma', 'ishan kishan', 'nitish reddy', 'ipl', 'natarajan', 'hetmyer', 'rachin'],
    searchQuery: 'Sunrisers Hyderabad IPL',
    accounts: [
      { handle: 'jarrodkimber.bsky.social', name: 'Jarrod Kimber', outlet: 'Good Areas', dedicated: false },
      { handle: 'georgedobell.bsky.social', name: 'George Dobell', outlet: 'The Cricketer', dedicated: false }
    ]
  }
};

async function fetchBskyAuthorPosts(acct, keywords) {
  try {
    const limit = acct.dedicated ? 10 : 25;
    const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(acct.handle)}&limit=${limit}&filter=posts_no_replies`;
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(5500)
    });
    if (!res.ok) return [];
    const data = await res.json();
    const out = [];

    for (const item of data?.feed || []) {
      // Skip reposts of unrelated accounts on non-dedicated insiders
      const isRepost = Boolean(item.reason && item.reason.$type?.includes('reasonRepost'));
      if (!acct.dedicated && isRepost) continue;

      const post = item.post;
      if (!post?.record?.text) continue;
      const text = String(post.record.text).trim();
      if (!text || text.length < 15) continue;

      // Filter national/multi-sport insiders AND any reposts strictly to this team so off-topic reposts never leak in
      if (!acct.dedicated || isRepost) {
        const lower = text.toLowerCase();
        if (!keywords.some((k) => lower.includes(k))) continue;
      }

      const handle = post.author?.handle || acct.handle;
      const rkey = (post.uri || '').split('/').pop();
      const createdAt = post.record?.createdAt || post.indexedAt || '';
      // Skip posts older than 60 days
      if (createdAt && (Date.now() - new Date(createdAt).getTime()) > 60 * 24 * 3600 * 1000) continue;

      const embedLink = post.embed?.external?.uri || '';
      const embedTitle = post.embed?.external?.title || '';

      out.push({
        id: post.cid || `${handle}_${rkey}`,
        authorName: (isRepost && handle !== acct.handle) ? `${post.author?.displayName || handle} (via ${acct.name})` : acct.name,
        handle: `@${handle}`,
        outlet: acct.outlet,
        avatar: post.author?.avatar || '',
        text,
        embedTitle,
        embedLink,
        createdAt,
        likes: post.likeCount || 0,
        reposts: post.repostCount || 0,
        replies: post.replyCount || 0,
        platform: 'Bluesky',
        url: handle && rkey ? `https://bsky.app/profile/${handle}/post/${rkey}` : `https://bsky.app/profile/${acct.handle}`
      });
    }
    return out;
  } catch {
    return [];
  }
}

// Extract journalist-attributed X tweets reposted on team subreddits: e.g. "[Slater] Steph Curry is probable..."
const REPORTER_BRACKET_RE = /^\[([A-Za-z][A-Za-z0-9 .'\-/@]{1,34})\]\s*(.+)$/;
const IGNORED_TAGS = new Set([
  'highlight', 'highlights', 'post game thread', 'game thread', 'pregame thread',
  'oc', 'discussion', 'meme', 'shitpost', 'video', 'image', 'photo', 'poll',
  'megathread', 'daily discussion', 'free talk', 'serious', 'meta', 'question',
  'request', 'rivalry', 'ticket', 'tickets', 'jersey', 'watch party', 'rumor', 'tier 1', 'tier 2'
]);

function extractJournalistRedditPosts(redditPosts = []) {
  const out = [];
  for (const p of redditPosts || []) {
    const title = String(p.title || '').trim();
    const m = title.match(REPORTER_BRACKET_RE);
    if (!m) continue;
    const rawReporter = m[1].trim();
    const body = m[2].trim();
    if (IGNORED_TAGS.has(rawReporter.toLowerCase()) || body.length < 18) continue;

    const isDirectX = /^https?:\/\/(x\.com|twitter\.com|bsky\.app)\//i.test(p.externalUrl || '');
    out.push({
      id: `rx_${p.id || title.slice(0, 20)}`,
      authorName: rawReporter,
      handle: isDirectX ? 'X Post' : 'Reporter Quote',
      outlet: isDirectX ? 'X · via Reddit' : 'Beat Quote · Reddit',
      avatar: '',
      text: body,
      embedTitle: '',
      embedLink: '',
      createdAt: p.createdAt || '',
      likes: p.score || 0,
      reposts: 0,
      replies: p.comments || 0,
      platform: isDirectX ? 'X' : 'Wire',
      url: isDirectX ? p.externalUrl : p.url
    });
  }
  return out;
}

const CRICKET_WIRE_RSS = {
  india: 'https://news.google.com/rss/search?q=(%22Team+India%22+OR+%22India+cricket%22+OR+BCCI+OR+%22India+vs%22)+(site:espncricinfo.com+OR+site:cricbuzz.com+OR+site:wisden.com+OR+site:sportstar.thehindu.com/cricket)+when:14d&hl=en-US&gl=US&ceid=US:en',
  srh: 'https://news.google.com/rss/search?q=(%22Sunrisers+Hyderabad%22+OR+%22SRH%22+IPL)+(site:espncricinfo.com+OR+site:cricbuzz.com+OR+site:wisden.com+OR+site:sportstar.thehindu.com/cricket)+when:30d&hl=en-US&gl=US&ceid=US:en'
};

async function fetchCricketJournalistWire(teamKey) {
  const rssUrl = CRICKET_WIRE_RSS[teamKey];
  if (!rssUrl) return [];
  try {
    const res = await fetch(rssUrl, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(6500) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 18);
    const decode = (s) => String(s || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/<[^>]+>/g, '').trim();
    const cricketRe = /cricket|india|bcci|ipl|srh|sunrisers|t20|odi|test|wicket|bat|bowl|bumrah|kohli|rohit|gill|pant|jaiswal|suryakumar|hardik|jadeja|gambhir|cummins|klaasen|abhishek|ranji|vijay hazare/i;

    return items.map((m, idx) => {
      const block = m[1];
      let title = decode((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
      const link = decode((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
      const pubDate = decode((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1]);
      const source = decode((block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1]) || 'Cricket Beat';
      const dashIdx = title.lastIndexOf(' - ');
      if (dashIdx > 22 && title.length - dashIdx < 45) title = title.slice(0, dashIdx).trim();
      if (!title || !link || !cricketRe.test(title)) return null;
      return {
        id: `cw_${teamKey}_${idx}_${title.slice(0, 12)}`,
        authorName: source,
        handle: teamKey === 'india' ? 'India Cricket Beat' : 'SRH / IPL Beat',
        outlet: 'Cricket Journalist',
        avatar: '',
        text: title,
        embedTitle: '',
        embedLink: '',
        createdAt: pubDate ? new Date(pubDate).toISOString() : new Date().toISOString(),
        likes: 0,
        reposts: 0,
        replies: 0,
        platform: 'Wire',
        url: link
      };
    }).filter(Boolean).slice(0, 14);
  } catch {
    return [];
  }
}

async function fetchTeamBeatWire(teamKey, redditPosts = [], fallbackBskyPosts = []) {
  const cfg = TEAM_WIRE_CFG[teamKey];
  if (!cfg) return [];

  const [authorBatches, cricketWire] = await Promise.all([
    Promise.all(cfg.accounts.map((acct) => fetchBskyAuthorPosts(acct, cfg.keywords))),
    CRICKET_WIRE_RSS[teamKey] ? fetchCricketJournalistWire(teamKey) : Promise.resolve([])
  ]);

  const fromAuthors = authorBatches.flat();
  const fromReddit = extractJournalistRedditPosts(redditPosts);

  // Combine: verified journalist Bluesky posts + journalist-attributed X posts from Reddit + Cricket journalist wire
  let combined = [...fromAuthors, ...fromReddit, ...cricketWire];

  // If still fewer than 6 items, top up from any pre-fetched Bluesky search posts
  if (combined.length < 6 && Array.isArray(fallbackBskyPosts) && fallbackBskyPosts.length > 0) {
    for (const bp of fallbackBskyPosts.slice(0, 12)) {
      if (!bp.text || bp.text.length < 25) continue;
      combined.push({
        id: `bs_${bp.id}`,
        authorName: bp.authorName || bp.handle,
        handle: bp.handle || '',
        outlet: 'Bluesky Pulse',
        avatar: bp.avatar || '',
        text: bp.text,
        embedTitle: '',
        embedLink: '',
        createdAt: bp.createdAt || '',
        likes: bp.likes || 0,
        reposts: bp.reposts || 0,
        replies: bp.replies || 0,
        platform: 'Bluesky',
        url: bp.url
      });
    }
  }

  // Deduplicate by normalized first 48 chars of text
  const seen = new Set();
  const deduped = [];
  for (const item of combined) {
    const key = String(item.text || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 48);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  deduped.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  return deduped.slice(0, 24);
}

function getTeamBeatDirectory(teamKey) {
  const cfg = TEAM_WIRE_CFG[teamKey];
  if (!cfg) return [];
  return cfg.accounts
    .filter((a) => a.dedicated)
    .map((a) => ({
      name: a.name,
      outlet: a.outlet,
      role: 'Beat Writer',
      bsky: `https://bsky.app/profile/${a.handle}`
    }));
}

module.exports = {
  TEAM_WIRE_CFG,
  fetchTeamBeatWire,
  getTeamBeatDirectory
};
