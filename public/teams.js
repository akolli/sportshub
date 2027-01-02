// Detailed 7-Tab Minimalist Renderers for Manchester United, India Men's Cricket & Sunrisers Hyderabad

function cricketOppEmblem(opponent) {
  const o = String(opponent || '').toLowerCase();
  let code = (opponent || 'INT').slice(0, 3).toUpperCase();
  let bg = 'rgba(255,255,255,0.08)', fg = '#f3f4f6';
  if (o.includes('sri lanka')) { code = 'SL'; bg = 'rgba(29, 78, 216, 0.22)'; fg = '#facc15'; }
  else if (o.includes('australia')) { code = 'AUS'; bg = 'rgba(22, 163, 74, 0.22)'; fg = '#facc15'; }
  else if (o.includes('zimbabwe')) { code = 'ZIM'; bg = 'rgba(220, 38, 38, 0.22)'; fg = '#fde047'; }
  else if (o.includes('england')) { code = 'ENG'; bg = 'rgba(37, 99, 235, 0.24)'; fg = '#93c5fd'; }
  else if (o.includes('south africa')) { code = 'SA'; bg = 'rgba(21, 128, 61, 0.24)'; fg = '#86efac'; }
  else if (o.includes('new zealand')) { code = 'NZ'; bg = 'rgba(148, 163, 184, 0.2)'; fg = '#f8fafc'; }
  else if (o.includes('ipl')) { code = 'IPL'; bg = 'rgba(249, 115, 22, 0.2)'; fg = '#fb923c'; }
  return `<span class="opp-emblem" style="background:${bg};color:${fg};">${esc(code)}</span>`;
}

function acqTagClass(acq) {
  const a = String(acq || '').toLowerCase();
  if (a.includes('retain')) return 'tag-accent';
  if (a.includes('trade')) return 'tag-purple';
  if (a.includes('auction')) return 'tag-blue';
  return '';
}

// ================= MANCHESTER UNITED =================
window.renderManUtd = function renderManUtd(tab) {
  if (tab === 'overview') {
    const ov = APP.cache.manutd_overview;
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const team = ov.team || {}, next = ov.schedule?.nextGame, last = ov.schedule?.lastGame, live = ov.schedule?.liveGame, st = ov.standings?.manUtdStanding;
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${live ? `<span class="tag tag-live">LIVE</span> <span class="muted">${esc(live.statusDetail)}</span>` : `<span class="tag tag-accent">${esc(next?.competition || 'Next Match')}</span> <span class="muted">${esc(fmtDate(next?.date))}</span>`}</div>
            ${live ? `<button class="quiet-btn" onclick="openBox('${esc(live.id)}','soccer','${esc(live.leagueSlug)}')">Match Stats</button>` : (last ? `<button class="quiet-btn" onclick="openBox('${esc(last.id)}','soccer','${esc(last.leagueSlug)}')">Last: ${esc(last.resultText)} ${last.isHome ? 'vs' : '@'} ${esc(last.opponent.shortName)} →</button>` : '')}
          </div>
          ${live ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo, 'lg')}<div class="hero-team-name">Man Utd</div></div>
              <div class="hero-score">${esc(live.utdScore)} — ${esc(live.oppScore)}</div>
              <div class="hero-team right"><div class="hero-team-name">${esc(live.opponent?.shortName || '')}</div>${crestHtml(live.opponent?.logo, 'lg')}</div>
            </div>
            <div class="hero-foot">
              <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>${esc(live.competition)}</span>${watchPillHtml(live.broadcasts, 'manutd', live.competition)}</span>
              <span>${esc(live.venue)}</span>
            </div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo, 'lg')}<div><div class="hero-team-name">Man Utd</div><div class="muted">${st ? `${st.w}-${st.d}-${st.l}` : esc(team.record || 'Premier League')} · ${next.isHome ? 'Home' : 'Away'}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent.name)}</div><div class="muted">${next.isHome ? 'Visiting Old Trafford' : 'Host'}</div></div>${crestHtml(next.opponent.logo, 'lg')}</div>
            </div>
            <div class="hero-foot">
              <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>${esc(next.competition)}</span>${watchPillHtml(next.broadcasts, 'manutd', next.competition)}</span>
              <span>${esc(next.venue)}</span>
            </div>
          ` : '<div class="empty">No upcoming fixtures loaded.</div>'}
        </div>

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">EPL Position</div><div class="metric-val accent">${st ? `#${st.rank}` : '—'}</div><div class="metric-sub">${st ? `${st.pts} pts (${st.mp} played)` : ''}</div></div>
          <div class="metric"><div class="metric-label">Record</div><div class="metric-val">${st ? `${st.w}-${st.d}-${st.l}` : '—'}</div><div class="metric-sub">W-D-L in Premier League</div></div>
          <div class="metric"><div class="metric-label">Goal Diff</div><div class="metric-val ${(st?.gdNum ?? 0) >= 0 ? 'pos-val' : 'neg-val'}">${esc(st?.gd || '—')}</div><div class="metric-sub">GF ${st?.gf ?? '—'} · GA ${st?.ga ?? '—'}</div></div>
          <div class="metric"><div class="metric-label">Recent Form</div><div class="metric-val">${esc(ov.schedule?.form5 || '—')}</div><div class="metric-sub">Last 5 all comps</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; r/reddevils →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    const ov = APP.cache.manutd_overview;
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const gm = APP.ui.gamesMode || 'recent';
    const matchRows = gm === 'upcoming'
      ? ((ov.schedule?.upcomingGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','soccer','${esc(g.leagueSlug)}')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">${crestHtml(g.opponent.logo, 'xs')}<div class="row-main"><div class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</div><div class="row-sub"><span class="tag">${esc(g.competition)}</span><span>${esc(fmtDate(g.date))}</span></div></div></div>
            ${watchPillHtml(g.broadcasts, 'manutd', g.competition)}
          </div>
        `).join('') || '<div class="empty">No upcoming fixtures scheduled right now.</div>')
      : ((ov.schedule?.recentGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','soccer','${esc(g.leagueSlug)}')">
            <div style="display:flex;align-items:center;gap:10px;"><span class="tag ${g.outcome === 'W' ? 'tag-win' : g.outcome === 'L' ? 'tag-loss' : ''}">${esc(g.outcome)}</span>${crestHtml(g.opponent.logo, 'xs')}<div><div class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</div><div class="row-sub">${esc(g.competition)}</div></div></div>
            <div class="mono" style="font-weight:600;">${esc(g.utdScore)}–${esc(g.oppScore)}</div>
          </div>
        `).join('') || '<div class="empty">No recent matches found.</div>');

    return `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">Matches</div><div class="panel-sub">${gm === 'recent' ? 'Tap for match stats &amp; XI' : 'EPL, UCL &amp; FA Cup'}</div></div>
          <div class="seg-bar">
            <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
            <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
          </div>
        </div>
        <div class="list-rows">${matchRows}</div>
      </div>
    `;
  }

  if (tab === 'standings') {
    const ov = APP.cache.manutd_overview;
    if (!ov) return `<div class="skel" style="height:280px"></div>`;
    const table = ov.standings?.table || [];
    if (!table.length) return `<div class="panel"><div class="empty">Premier League table unavailable right now.</div></div>`;
    return `
      <div class="panel">
        <div class="panel-head"><div class="panel-title">Premier League Table</div><span class="panel-sub">Top 4 UCL · 18–20 Relegation</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Club</th><th class="num">MP</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">GD</th><th class="num">PTS</th></tr></thead>
          <tbody>${table.map((t, i) => `
            <tr class="${t.isManUtd ? 'hl' : ''} ${i === 3 || i === 16 ? 'cutline' : ''}">
              <td><span class="mono dim" style="display:inline-block;width:20px;">${t.rank}</span>${crestHtml(t.logo, 'xs', 'margin-right:7px;')}${esc(t.name)}</td>
              <td class="num">${t.mp}</td><td class="num">${t.w}</td><td class="num">${t.d}</td><td class="num">${t.l}</td>
              <td class="num ${t.gdNum >= 0 ? 'pos-val' : 'neg-val'}">${esc(t.gd)}</td>
              <td class="num" style="font-weight:600;">${t.pts}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache.manutd_markets, 'Man Utd', 'No active Man Utd markets.');

  if (tab === 'stats') {
    const r = APP.cache.manutd_roster;
    if (!r) return `<div class="skel" style="height:260px"></div>`;
    return `
      <div class="stack">
        ${(r.injuryUpdates || []).length ? `
          <div class="panel">
            <div class="panel-head"><div class="panel-title">Team News &amp; Injury Watch</div></div>
            <div class="list-rows">${r.injuryUpdates.slice(0, 5).map((u) => `<a class="row-item clickable" href="${esc(u.link)}" target="_blank" rel="noopener"><div class="row-main"><span class="row-title">${esc(u.title)}</span><div class="row-sub"><span>${esc(u.source)}</span><span>·</span><span>${esc(fmtRel(u.pubDate))}</span></div></div></a>`).join('')}</div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head"><div class="panel-title">2026–27 Squad &amp; Output</div><span class="panel-sub">Appearances, Goals, Assists, Shots &amp; G+A/90</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Player</th><th>Pos</th><th class="num">APP</th><th class="num">G</th><th class="num">A</th><th class="num">G+A</th><th class="num">SH</th><th class="num">ACC%</th><th class="num">G+A/90</th></tr></thead>
            <tbody>${(r.players || []).map((p) => `
              <tr>
                <td><div style="display:flex;align-items:center;gap:8px;"><img class="avatar-xs" src="${esc(p.headshot)}" alt="" loading="lazy"/><span>${esc(p.name)}</span></div></td>
                <td class="dim">${esc(p.position)}</td>
                <td class="num">${p.stats.apps}</td><td class="num accent">${p.stats.goals}</td><td class="num">${p.stats.assists}</td>
                <td class="num pos-val">${p.stats.ga}</td><td class="num">${p.stats.shots}</td><td class="num">${p.stats.shotAcc ? `${p.stats.shotAcc}%` : '—'}</td><td class="num">${p.stats.ga90 || '—'}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache.manutd_videos, APP.cache.manutd_podcasts, 'manutd');
  if (tab === 'buzz') return renderSharedBuzz(APP.cache.manutd_news, APP.cache.manutd_socials, 'r/reddevils');

  if (tab === 'cap') {
    const c = APP.cache.manutd_cap;
    if (!c) return `<div class="skel" style="height:260px"></div>`;
    const th = c.thresholds;
    const sel = (c.payroll || []).filter((p) => APP.ui.calcSelected.has(`m_${p.player}`));
    const freedAnnual = sel.reduce((s, p) => s + (p.annual || 0), 0);
    return `
      <div class="stack">
        <div class="metrics-row">
          <div class="metric"><div class="metric-label">Annual Wage Bill</div><div class="metric-val accent">${fmtMoney(th.annualBill, '£')}</div><div class="metric-sub">${fmtMoney(th.weeklyBill, '£')} / wk</div></div>
          <div class="metric"><div class="metric-label">PSR Headroom</div><div class="metric-val pos-val">${fmtMoney(th.psrHeadroom + freedAnnual, '£')}</div><div class="metric-sub">${freedAnnual ? `+${fmtMoney(freedAnnual, '£')} freed` : 'Est. Jan/Summer room'}</div></div>
          <div class="metric"><div class="metric-label">UCL Swing</div><div class="metric-val">${fmtMoney(th.uclRevenueBoost, '£')}</div><div class="metric-sub">Qualifying revenue boost</div></div>
          <div class="metric"><div class="metric-label">Manager</div><div class="metric-val" style="font-size:1rem;">${esc(th.manager)}</div><div class="metric-sub">${th.squadSize} senior deals</div></div>
        </div>
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">2026–27 Weekly Wages &amp; PSR Simulator</div><div class="panel-sub">${freedAnnual ? `Selected departures free ${fmtMoney(freedAnnual, '£')}/yr in wages` : 'Check players to simulate wage bill relief for upcoming transfer windows'}</div></div>
            ${sel.length ? `<button class="quiet-btn" onclick="clearCalc()">Reset</button>` : ''}
          </div>
          <div class="table-wrap"><table class="tbl has-chk">
            <thead><tr><th></th><th>Player</th><th class="num">Weekly</th><th class="num">Annual</th><th class="num">Expires</th><th>Status</th></tr></thead>
            <tbody>${(c.payroll || []).map((p) => {
              const chk = APP.ui.calcSelected.has(`m_${p.player}`);
              return `<tr class="${chk ? 'hl' : ''}"><td><input type="checkbox" ${chk ? 'checked' : ''} onchange="toggleCalc('m_${esc(p.player).replace(/'/g, '&#39;')}')"/></td><td>${esc(p.player)} <span class="dim">${esc(p.pos)}</span></td><td class="num">${fmtMoney(p.weekly, '£')}</td><td class="num">${fmtMoney(p.annual, '£')}</td><td class="num">${esc(p.expires)}</td><td><span class="tag">${esc(p.status)}</span></td></tr>`;
            }).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }
  return '';
};

// ================= INDIA MEN'S CRICKET =================
function renderCricketScoreRow(g, { showDate = true } = {}) {
  const hasBox = Boolean(g.matchId);
  const tagCls = g.isLive ? 'tag-live' : (g.outcome === 'W' ? 'tag-win' : g.outcome === 'L' ? 'tag-loss' : '');
  const badge = g.isLive ? 'LIVE' : (g.outcome || g.format || 'FT');
  const dateLbl = showDate && g.date ? new Date(g.date).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '';
  const scoreBlock = g.myScore || g.oppScore
    ? `<div class="mono" style="font-size:0.78rem;font-weight:600;line-height:1.35;">${esc(g.myShort || 'IND')} ${esc(g.myScore || '—')}</div><div class="mono muted" style="font-size:0.74rem;line-height:1.3;">${esc(g.opponentShort || g.opponent)} ${esc(g.oppScore || '—')}</div>`
    : `<div class="muted" style="font-size:0.76rem;">${esc(g.result || g.status || 'Final')}</div>`;

  return `
    <div class="row-item ${hasBox ? 'clickable' : ''}" ${hasBox ? `onclick="openBox('${esc(g.matchId)}','cricket')"` : ''}>
      <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
        <span class="tag ${tagCls}">${esc(badge)}</span>
        <div class="row-main">
          <div class="row-title">${esc(g.matchLabel)}</div>
          <div class="row-sub">
            <span class="tag">${esc(g.format || 'Cricket')}</span>
            <span>${esc(g.status || g.result || g.venue || '')}</span>
            ${dateLbl ? `<span>·</span><span>${esc(dateLbl)}</span>` : ''}
          </div>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0;">
        ${scoreBlock}
        ${hasBox ? `<div class="accent" style="font-size:0.68rem;margin-top:2px;">Scorecard →</div>` : ''}
      </div>
    </div>
  `;
}

window.renderIndia = function renderIndia(tab) {
  const ov = APP.cache.india_overview;

  if (tab === 'overview') {
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const sched = ov.schedule || {}, live = sched.liveMatches?.[0], next = sched.nextMatch, last = sched.lastMatch, rk = sched.iccRankings || {};
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${live ? `<span class="tag tag-live">LIVE · ${esc(live.format || 'CRICKET')}</span>` : `<span class="tag tag-accent">${esc(next?.format || 'Next Match')} · ${esc(next?.series || '')}</span>`}</div>
            <button class="quiet-btn" onclick="goTab('games')">All Matches →</button>
          </div>
          ${live ? `
            <div style="margin:12px 0;">
              <div class="hero-team-name" style="font-size:1.2rem;">${esc(live.matchLabel)}</div>
              ${live.scoreLine ? `<div class="mono accent" style="font-size:1.15rem;font-weight:700;margin-top:8px;">${esc(live.scoreLine)}</div>` : ''}
              <div class="muted" style="margin-top:6px;font-size:0.84rem;">${esc(live.status || live.venue || '')}</div>
              <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                ${live.matchId ? `<button class="seg-btn active" onclick="openBox('${esc(live.matchId)}','cricket')">Open Live Scorecard →</button>` : ''}
                ${watchPillHtml(live.broadcast || 'Cricbuzz', 'india', live.series, live.matchId)}
              </div>
            </div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml('https://a.espncdn.com/i/teamlogos/cricket/500/6.png', 'lg')}<div><div class="hero-team-name">India</div><div class="muted">${esc(next.matchLabel)}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent)}</div><div class="muted">${esc(next.venue)}</div></div>${cricketOppEmblem(next.opponent)}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>Watch:</span>${watchPillHtml(next.broadcast || 'Cricbuzz', 'india', next.series, next.matchId)}</span><span>${esc(fmtDate(next.date))}</span></div>
          ` : ''}
        </div>

        ${last ? `
          <div class="panel" style="padding:14px 16px;">
            <div class="panel-head" style="margin-bottom:8px;">
              <div class="panel-title">Last Match Scoreboard</div>
              <button class="quiet-btn" onclick="goTab('games')">Recent &amp; Schedule →</button>
            </div>
            <div class="list-rows">${renderCricketScoreRow(last)}</div>
          </div>
        ` : ''}

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">ICC Test Rank</div><div class="metric-val accent">${esc(rk.test || '#2')}</div><div class="metric-sub">BGT vs AUS starts Jan 21</div></div>
          <div class="metric"><div class="metric-label">ICC ODI Rank</div><div class="metric-val pos-val">${esc(rk.odi || '#1')}</div><div class="metric-sub">vs ZIM (Jan 3–9)</div></div>
          <div class="metric"><div class="metric-label">ICC T20I Rank</div><div class="metric-val pos-val">${esc(rk.t20i || '#1')}</div><div class="metric-sub">vs SL T20I Series</div></div>
          <div class="metric"><div class="metric-label">Contracted Pool</div><div class="metric-val">${(ov.contracts?.players || []).length}</div><div class="metric-sub">BCCI Grades A / B / C</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest Cricket Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; r/IndiaCricket →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const sched = ov.schedule || {};
    const liveList = sched.liveMatches || [];
    const gm = APP.ui.gamesMode || 'recent';
    const rows = gm === 'recent'
      ? ((sched.recentGames || []).map((g) => renderCricketScoreRow(g)).join('') || '<div class="empty">No recent India matches found.</div>')
      : ((sched.upcomingGames || []).map((g) => `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title">${esc(g.matchLabel)}</div>
              <div class="row-sub"><span class="tag tag-accent">${esc(g.format)}</span><span>${esc(g.series || '')}${g.venue ? ` · ${esc(g.venue)}` : ''}</span></div>
              <div style="margin-top:6px;">${watchPillHtml(g.broadcast || 'Cricbuzz', 'india', g.series, g.matchId)}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              <div class="mono accent" style="font-size:0.78rem;" data-tipoff="${esc(g.date)}"></div>
              <div class="dim" style="font-size:0.7rem;">${esc(fmtShort(g.date))}</div>
            </div>
          </div>
        `).join('') || '<div class="empty">No upcoming fixtures scheduled.</div>');

    return `
      <div class="stack">
        ${liveList.length ? `
          <div class="panel">
            <div class="panel-head"><div class="panel-title">India Live Now</div><span class="tag tag-live">LIVE</span></div>
            <div class="list-rows">${liveList.map((g) => renderCricketScoreRow(g, { showDate: false })).join('')}</div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">India Matches</div>
              <div class="panel-sub">${gm === 'recent' ? 'Tap any match for full batting &amp; bowling scorecard' : 'Upcoming India Men\'s schedule'}</div>
            </div>
            <div class="seg-bar">
              <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
              <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${rows}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache.india_markets, 'India Cricket', 'No active India cricket markets on Polymarket right now.');

  if (tab === 'stats') {
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const fmt = APP.ui.indiaFormat;
    const allP = ov.contracts?.players || [];
    const list = allP.filter((p) => fmt === 'ALL' || (p.formats || []).includes(fmt));
    const xiCount = APP.ui.indiaXi.size;
    return `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">Multi-Format Squad &amp; Playing XI Builder</div><div class="panel-sub">Selected Playing XI: <strong class="${xiCount === 11 ? 'pos-val' : 'accent'}">${xiCount} / 11</strong></div></div>
          <div class="seg-bar">
            ${['ALL', 'TEST', 'ODI', 'T20I'].map((f) => `<button class="seg-btn ${fmt === f ? 'active' : ''}" onclick="setIndiaFmt('${f}')">${f}</button>`).join('')}
          </div>
        </div>
        <div class="table-wrap"><table class="tbl has-chk">
          <thead><tr><th>XI</th><th>Player</th><th>Role</th><th>Grade</th><th class="num">Test Avg</th><th class="num">ODI Avg</th><th class="num">T20I SR</th><th class="num">Wkts</th><th>Status</th></tr></thead>
          <tbody>${list.map((p) => {
            const chk = APP.ui.indiaXi.has(p.name);
            const isWarn = String(p.status || '').toLowerCase().includes('workload') || String(p.status || '').toLowerCase().includes('watch');
            return `<tr class="${chk ? 'hl' : ''}"><td><input type="checkbox" ${chk ? 'checked' : ''} onchange="toggleIndiaXi('${esc(p.name).replace(/'/g, '&#39;')}')"/></td><td>${esc(p.name)}</td><td class="muted">${esc(p.role)}</td><td><span class="tag">${esc(p.grade)}</span></td><td class="num ${fmt === 'TEST' ? 'accent' : ''}">${p.testAvg ?? '—'}</td><td class="num ${fmt === 'ODI' ? 'accent' : ''}">${p.odiAvg ?? '—'}</td><td class="num ${fmt === 'T20I' ? 'accent' : ''}">${p.t20Sr ?? '—'}</td><td class="num">${p.wickets || '—'}</td><td>${isWarn ? `<span class="tag tag-warn">${esc(p.status)}</span>` : `<span class="dim">${esc(p.status)}</span>`}</td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache.india_videos, APP.cache.india_podcasts, 'india');
  if (tab === 'buzz') return renderSharedBuzz(APP.cache.india_news, APP.cache.india_socials, 'r/IndiaCricket');

  if (tab === 'cap') {
    if (!ov) return `<div class="skel" style="height:240px"></div>`;
    const grades = ov.contracts?.grades || [];
    return `
      <div class="stack">
        <div class="panel">
          <div class="panel-head"><div><div class="panel-title">BCCI Central Contracts (2026)</div><div class="panel-sub">${esc(ov.contracts?.sourceNote || '')}</div></div></div>
          <div class="list-rows">
            ${grades.map((g) => `
              <div class="row-item" style="align-items:flex-start;">
                <div style="width:110px;flex-shrink:0;"><div class="panel-title accent">${esc(g.grade)}</div><div class="mono muted" style="font-size:0.76rem;">${esc(g.retainer)}</div></div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">${g.players.map((p) => `<span class="tag">${esc(p)}</span>`).join('')}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }
  return '';
};

// ================= SUNRISERS HYDERABAD (IPL) =================
window.renderSrh = function renderSrh(tab) {
  const ov = APP.cache.srh_overview;

  if (tab === 'overview') {
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const sched = ov.schedule || {}, th = ov.assets?.thresholds || {}, live = sched.liveMatches?.[0], next = sched.nextMatch, last = sched.lastMatch;
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${live ? '<span class="tag tag-live">LIVE IPL</span>' : '<span class="tag tag-accent">TATA IPL 2027</span> <span class="muted">Orange Army Hub</span>'}</div>
            <button class="quiet-btn" onclick="goTab('games')">Matches &amp; Table →</button>
          </div>
          ${live ? `
            <div style="margin:12px 0;">
              <div class="hero-team-name" style="font-size:1.2rem;">${esc(live.matchLabel)}</div>
              ${live.scoreLine ? `<div class="mono accent" style="font-size:1.15rem;font-weight:700;margin-top:8px;">${esc(live.scoreLine)}</div>` : ''}
              <div class="muted" style="margin-top:6px;font-size:0.84rem;">${esc(live.status || live.venue || '')}</div>
              <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                ${live.matchId ? `<button class="seg-btn active" onclick="openBox('${esc(live.matchId)}','cricket')">Open Live Scorecard →</button>` : ''}
                ${watchPillHtml(live.broadcast || 'Cricbuzz', 'srh', live.series, live.matchId)}
              </div>
            </div>
          ` : `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(TEAM_META.srh.logo, 'lg')}<div><div class="hero-team-name">Sunrisers Hyderabad</div><div class="muted">${esc(th.ipl2026Finish || '')}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next?.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next?.opponent || 'IPL 2027 Opener')}</div><div class="muted">${esc(next?.venue || 'Uppal, Hyderabad')}</div></div>${cricketOppEmblem(next?.opponentShort || 'IPL')}</div>
            </div>
            <div class="hero-foot"><span>Captain: ${esc(th.captain || 'Pat Cummins')} · 25-Man Squad Locked</span><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>Watch:</span>${watchPillHtml(next?.broadcast || 'Cricbuzz', 'srh', 'IPL', next?.matchId)}</span></div>
          `}
        </div>

        ${last ? `
          <div class="panel" style="padding:14px 16px;">
            <div class="panel-head" style="margin-bottom:8px;">
              <div class="panel-title">Last SRH Match Scoreboard</div>
              <button class="quiet-btn" onclick="goTab('games')">All SRH Matches →</button>
            </div>
            <div class="list-rows">${renderCricketScoreRow(last)}</div>
          </div>
        ` : ''}

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">IPL 2026 Finish</div><div class="metric-val accent">3rd</div><div class="metric-sub">9-5 · NRR +0.524</div></div>
          <div class="metric"><div class="metric-label">Purse Spent</div><div class="metric-val">₹${th.spentCr ?? 119.4}Cr</div><div class="metric-sub">₹${th.remainingCr ?? 10.6}Cr left</div></div>
          <div class="metric"><div class="metric-label">Squad Depth</div><div class="metric-val">${th.squadCount ?? 25}</div><div class="metric-sub">${th.overseasCount ?? 8} overseas players</div></div>
          <div class="metric"><div class="metric-label">Top Retention</div><div class="metric-val">₹23Cr</div><div class="metric-sub">Heinrich Klaasen</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest SRH Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; r/SunrisersHyderabad →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const sched = ov.schedule || {};
    const liveList = sched.liveMatches || [];
    const gm = APP.ui.gamesMode || 'recent';
    const matchRows = gm === 'recent'
      ? ((sched.recentGames || []).map((g) => renderCricketScoreRow(g)).join('') || '<div class="empty">No recent SRH matches found.</div>')
      : ((sched.upcomingGames || []).length
          ? sched.upcomingGames.map((g) => `
              <div class="row-item">
                <div class="row-main">
                  <div class="row-title">${esc(g.matchLabel)}</div>
                  <div class="row-sub"><span class="tag tag-accent">${esc(g.format || 'IPL')}</span><span>${esc(g.venue || '')}</span></div>
                  <div style="margin-top:6px;">${watchPillHtml(g.broadcast || 'Cricbuzz', 'srh', 'IPL', g.matchId)}</div>
                </div>
                <div style="text-align:right;flex-shrink:0;">
                  <div class="mono accent" style="font-size:0.78rem;" data-tipoff="${esc(g.date)}"></div>
                  <div class="dim" style="font-size:0.7rem;">${esc(fmtShort(g.date))}</div>
                </div>
              </div>
            `).join('')
          : '<div class="empty">IPL 2027 match schedule TBA — expected March 2027.</div>');
    return `
      <div class="stack">
        ${liveList.length ? `
          <div class="panel">
            <div class="panel-head"><div class="panel-title">SRH Live Now</div><span class="tag tag-live">LIVE</span></div>
            <div class="list-rows">${liveList.map((g) => renderCricketScoreRow(g, { showDate: false })).join('')}</div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title">SRH Matches</div>
              <div class="panel-sub">${gm === 'recent' ? 'Tap any match for full batting &amp; bowling scorecard' : 'Upcoming TATA IPL schedule'}</div>
            </div>
            <div class="seg-bar">
              <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
              <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${matchRows}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'standings') {
    if (!ov) return `<div class="skel" style="height:280px"></div>`;
    const table = ov.schedule?.ipl2026Standings || [];
    if (!table.length) return `<div class="panel"><div class="empty">IPL points table unavailable right now.</div></div>`;
    return `
      <div class="panel">
        <div class="panel-head"><div class="panel-title">IPL 2026 Final Standings</div><span class="panel-sub">Top 4 Playoff Qualification</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Team</th><th class="num">P</th><th class="num">W</th><th class="num">L</th><th class="num">PTS</th><th class="num">NRR</th></tr></thead>
          <tbody>${table.map((t, i) => `
            <tr class="${t.isSrh ? 'hl' : ''} ${i === 3 ? 'cutline' : ''}">
              <td><span class="mono dim" style="display:inline-block;width:20px;">${t.pos}</span>${esc(t.team)}</td>
              <td class="num">${t.p}</td><td class="num">${t.w}</td><td class="num">${t.l}</td>
              <td class="num" style="font-weight:600;">${t.pts}</td>
              <td class="num ${t.nrr.startsWith('+') ? 'pos-val' : 'neg-val'}">${esc(t.nrr)}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache.srh_markets, 'Sunrisers Hyderabad', 'No active IPL 2027 markets open on Polymarket yet — check back closer to IPL launch.');

  if (tab === 'stats') {
    if (!ov) return `<div class="skel" style="height:280px"></div>`;
    const players = ov.assets?.players || [];
    const selList = players.filter((p) => APP.ui.srhXii.has(p.name));
    const osCount = selList.filter((p) => p.overseas).length;
    return `
      <div class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title">IPL 2027 25-Man Squad &amp; Impact XII Builder</div>
            <div class="panel-sub">Selected: <strong class="${selList.length === 12 ? 'pos-val' : 'accent'}">${selList.length} / 12</strong> · Overseas: <strong class="${osCount <= 4 ? 'pos-val' : 'neg-val'}">${osCount} / 4 max</strong></div>
          </div>
        </div>
        <div class="table-wrap"><table class="tbl has-chk">
          <thead><tr><th>XII</th><th>Player</th><th>Role</th><th class="num">Price</th><th class="num">T20 Avg</th><th class="num">T20 SR</th><th class="num">Econ</th><th>Acquisition</th></tr></thead>
          <tbody>${players.map((p) => {
            const chk = APP.ui.srhXii.has(p.name);
            return `<tr class="${chk ? 'hl' : ''}"><td><input type="checkbox" ${chk ? 'checked' : ''} onchange="toggleSrhXii('${esc(p.name).replace(/'/g, '&#39;')}')"/></td><td>${esc(p.name)} ${p.overseas ? '<span class="tag">OS</span>' : ''}</td><td class="muted">${esc(p.role)}</td><td class="num accent">₹${p.priceCr}Cr</td><td class="num">${p.batAvg ?? '—'}</td><td class="num pos-val">${p.batSr ?? '—'}</td><td class="num">${p.bowlEcon ?? '—'}</td><td><span class="tag ${acqTagClass(p.acq)}">${esc(p.acq)}</span></td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache.srh_videos, APP.cache.srh_podcasts, 'srh');
  if (tab === 'buzz') return renderSharedBuzz(APP.cache.srh_news, APP.cache.srh_socials, 'r/SunrisersHyderabad');

  if (tab === 'cap') {
    if (!ov) return `<div class="skel" style="height:240px"></div>`;
    const th = ov.assets?.thresholds || {};
    const players = ov.assets?.players || [];
    const pct = Math.min(100, ((th.spentCr || 119.4) / (th.totalPurseCr || 130)) * 100);
    return `
      <div class="stack">
        <div class="panel">
          <div class="panel-head"><div class="panel-title">IPL 2027 Auction Purse Breakdown</div><span class="mono accent">₹${th.spentCr} Cr / ₹${th.totalPurseCr} Cr</span></div>
          <div class="cap-track"><div class="cap-fill" style="width:${pct.toFixed(1)}%;"></div></div>
          <div class="panel-sub">₹${th.remainingCr} Cr remaining · ${th.squadCount} players signed (${th.overseasCount} overseas)</div>
        </div>
        <div class="panel">
          <div class="panel-head"><div class="panel-title">Top Contracts &amp; Auction Buys</div></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Player</th><th>Role</th><th class="num">Salary</th><th>Type</th><th>Note</th></tr></thead>
            <tbody>${players.slice(0, 17).map((p) => `<tr><td>${esc(p.name)} ${p.overseas ? '<span class="tag">OS</span>' : ''}</td><td class="muted">${esc(p.role)}</td><td class="num accent">₹${p.priceCr}Cr</td><td><span class="tag ${acqTagClass(p.acq)}">${esc(p.acq)}</span></td><td class="dim">${esc(p.status)}</td></tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }
  return '';
};

window.setIndiaFmt = (f) => { APP.ui.indiaFormat = f; renderCurrent(); };
window.toggleIndiaXi = (n) => { APP.ui.indiaXi.has(n) ? APP.ui.indiaXi.delete(n) : APP.ui.indiaXi.add(n); renderCurrent(); };
window.toggleSrhXii = (n) => { APP.ui.srhXii.has(n) ? APP.ui.srhXii.delete(n) : APP.ui.srhXii.add(n); renderCurrent(); };

// ================= GENERIC SOCCER TEAM RENDERER (EPL, LA LIGA, SERIE A, BUNDESLIGA, LIGUE 1, MLS) =================
window.renderDynamicSoccer = function renderDynamicSoccer(teamKey, meta, tab) {
  const ov = APP.cache[`${teamKey}_overview`];
  const leagueName = meta?.leagueName || ov?.team?.leagueName || 'League';
  const shortName = meta?.shortName || meta?.name || ov?.team?.shortName || 'Club';
  const subLabel = meta?.subreddit ? `r/${meta.subreddit}` : 'r/soccer';

  if (tab === 'overview') {
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const team = ov.team || {}, next = ov.schedule?.nextGame, last = ov.schedule?.lastGame, live = ov.schedule?.liveGame, st = ov.standings?.teamStanding;
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${live ? `<span class="tag tag-live">LIVE</span> <span class="muted">${esc(live.statusDetail)}</span>` : `<span class="tag tag-accent">${esc(next?.competition || leagueName)}</span> <span class="muted">${esc(fmtDate(next?.date))}</span>`}</div>
            ${live ? `<button class="quiet-btn" onclick="openBox('${esc(live.id)}','soccer','${esc(live.leagueSlug)}')">Match Stats</button>` : (last ? `<button class="quiet-btn" onclick="openBox('${esc(last.id)}','soccer','${esc(last.leagueSlug)}')">Last: ${esc(last.resultText)} ${last.isHome ? 'vs' : '@'} ${esc(last.opponent.shortName)} →</button>` : '')}
          </div>
          ${live ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo || meta?.logo, 'lg')}<div class="hero-team-name">${esc(shortName)}</div></div>
              <div class="hero-score">${esc(live.utdScore)} — ${esc(live.oppScore)}</div>
              <div class="hero-team right"><div class="hero-team-name">${esc(live.opponent?.shortName || '')}</div>${crestHtml(live.opponent?.logo, 'lg')}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>${esc(live.competition)}</span>${watchPillHtml(live.broadcasts, teamKey, live.competition)}</span><span>${esc(live.venue)}</span></div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${crestHtml(team.logo || meta?.logo, 'lg')}<div><div class="hero-team-name">${esc(shortName)}</div><div class="muted">${st ? `${st.w}-${st.d}-${st.l}` : esc(team.record || leagueName)} · ${next.isHome ? 'Home' : 'Away'}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent.name)}</div><div class="muted">${next.isHome ? 'Visiting' : 'Host'}</div></div>${crestHtml(next.opponent.logo, 'lg')}</div>
            </div>
            <div class="hero-foot">
              <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>${esc(next.competition)}</span>${watchPillHtml(next.broadcasts, teamKey, next.competition)}</span>
              <span>${esc(next.venue)}</span>
            </div>
          ` : '<div class="empty">No upcoming fixtures loaded.</div>'}
        </div>

        <div class="metrics-row">
          <div class="metric"><div class="metric-label">${esc(leagueName)} Pos</div><div class="metric-val accent">${st ? `#${st.rank}` : '—'}</div><div class="metric-sub">${st ? `${st.pts} pts (${st.mp} played)` : ''}</div></div>
          <div class="metric"><div class="metric-label">Record</div><div class="metric-val">${st ? `${st.w}-${st.d}-${st.l}` : '—'}</div><div class="metric-sub">W-D-L in ${esc(leagueName)}</div></div>
          <div class="metric"><div class="metric-label">Goal Diff</div><div class="metric-val ${(st?.gdNum ?? 0) >= 0 ? 'pos-val' : 'neg-val'}">${esc(st?.gd || '—')}</div><div class="metric-sub">GF ${st?.gf ?? '—'} · GA ${st?.ga ?? '—'}</div></div>
          <div class="metric"><div class="metric-label">Recent Form</div><div class="metric-val">${esc(ov.schedule?.form5 || '—')}</div><div class="metric-sub">Last 5 all comps</div></div>
        </div>

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; ${esc(subLabel)} →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('') || '<div class="empty">No headlines loaded yet.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const gm = APP.ui.gamesMode || 'recent';
    const matchRows = gm === 'upcoming'
      ? ((ov.schedule?.upcomingGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','soccer','${esc(g.leagueSlug)}')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">${crestHtml(g.opponent.logo, 'xs')}<div class="row-main"><div class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</div><div class="row-sub"><span class="tag">${esc(g.competition)}</span><span>${esc(fmtDate(g.date))}</span></div></div></div>
            ${watchPillHtml(g.broadcasts, teamKey, g.competition)}
          </div>
        `).join('') || '<div class="empty">No upcoming fixtures scheduled right now.</div>')
      : ((ov.schedule?.recentGames || []).slice(0, 12).map((g) => `
          <div class="row-item clickable" onclick="openBox('${esc(g.id)}','soccer','${esc(g.leagueSlug)}')">
            <div style="display:flex;align-items:center;gap:10px;"><span class="tag ${g.outcome === 'W' ? 'tag-win' : g.outcome === 'L' ? 'tag-loss' : ''}">${esc(g.outcome)}</span>${crestHtml(g.opponent.logo, 'xs')}<div><div class="row-title">${g.isHome ? 'vs' : '@'} ${esc(g.opponent.shortName)}</div><div class="row-sub">${esc(g.competition)}</div></div></div>
            <div class="mono" style="font-weight:600;">${esc(g.utdScore)}–${esc(g.oppScore)}</div>
          </div>
        `).join('') || '<div class="empty">No recent matches found.</div>');

    return `
      <div class="panel">
        <div class="panel-head">
          <div><div class="panel-title">Matches</div><div class="panel-sub">${gm === 'recent' ? 'Tap for match stats &amp; XI' : esc(leagueName)}</div></div>
          <div class="seg-bar">
            <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
            <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
          </div>
        </div>
        <div class="list-rows">${matchRows}</div>
      </div>
    `;
  }

  if (tab === 'standings') {
    if (!ov) return `<div class="skel" style="height:280px"></div>`;
    const table = ov.standings?.table || [];
    if (!table.length) return `<div class="panel"><div class="empty">${esc(leagueName)} standings unavailable right now.</div></div>`;
    return `
      <div class="panel">
        <div class="panel-head"><div class="panel-title">${esc(leagueName)} Table</div><span class="panel-sub">Live Standings</span></div>
        <div class="table-wrap"><table class="tbl">
          <thead><tr><th>Club</th><th class="num">MP</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">GD</th><th class="num">PTS</th></tr></thead>
          <tbody>${table.map((t, i) => `
            <tr class="${t.isTeam || t.isManUtd ? 'hl' : ''} ${i === 3 ? 'cutline' : ''}">
              <td><span class="mono dim" style="display:inline-block;width:20px;">${t.rank}</span>${crestHtml(t.logo, 'xs', 'margin-right:7px;')}${esc(t.name)}</td>
              <td class="num">${t.mp}</td><td class="num">${t.w}</td><td class="num">${t.d}</td><td class="num">${t.l}</td>
              <td class="num ${t.gdNum >= 0 ? 'pos-val' : 'neg-val'}">${esc(t.gd)}</td>
              <td class="num" style="font-weight:600;">${t.pts}</td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache[`${teamKey}_markets`], shortName, `No active ${shortName} markets right now.`);

  if (tab === 'stats') {
    const r = APP.cache[`${teamKey}_roster`];
    if (!r) return `<div class="skel" style="height:260px"></div>`;
    return `
      <div class="stack">
        ${(r.injuryUpdates || []).length ? `
          <div class="panel">
            <div class="panel-head"><div class="panel-title">Team News &amp; Injury Watch</div></div>
            <div class="list-rows">${r.injuryUpdates.slice(0, 5).map((u) => `<a class="row-item clickable" href="${esc(u.link)}" target="_blank" rel="noopener"><div class="row-main"><span class="row-title">${esc(u.title)}</span><div class="row-sub"><span>${esc(u.source)}</span><span>·</span><span>${esc(fmtRel(u.pubDate))}</span></div></div></a>`).join('')}</div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head"><div class="panel-title">Squad &amp; Output</div><span class="panel-sub">Appearances, Goals, Assists, Shots &amp; G+A/90</span></div>
          <div class="table-wrap"><table class="tbl">
            <thead><tr><th>Player</th><th>Pos</th><th class="num">APP</th><th class="num">G</th><th class="num">A</th><th class="num">G+A</th><th class="num">SH</th><th class="num">ACC%</th><th class="num">G+A/90</th></tr></thead>
            <tbody>${(r.players || []).map((p) => `
              <tr>
                <td><div style="display:flex;align-items:center;gap:8px;"><img class="avatar-xs" src="${esc(p.headshot)}" alt="" loading="lazy"/><span>${esc(p.name)}</span></div></td>
                <td class="dim">${esc(p.position)}</td>
                <td class="num">${p.stats.apps}</td><td class="num accent">${p.stats.goals}</td><td class="num">${p.stats.assists}</td>
                <td class="num pos-val">${p.stats.ga}</td><td class="num">${p.stats.shots}</td><td class="num">${p.stats.shotAcc ? `${p.stats.shotAcc}%` : '—'}</td><td class="num">${p.stats.ga90 || '—'}</td>
              </tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }

  if (tab === 'media') return renderSharedMedia(APP.cache[`${teamKey}_videos`], APP.cache[`${teamKey}_podcasts`], teamKey);
  if (tab === 'buzz') return renderSharedBuzz(APP.cache[`${teamKey}_news`], APP.cache[`${teamKey}_socials`], subLabel);
  return '';
};

// ================= GENERIC CRICKET TEAM RENDERER (INTL CRICKET & IPL) =================
window.renderDynamicCricket = function renderDynamicCricket(teamKey, meta, tab) {
  const ov = APP.cache[`${teamKey}_overview`];
  const shortName = meta?.shortName || meta?.name || 'Cricket';
  const fullName = meta?.name || shortName;
  const subLabel = meta?.subreddit ? `r/${meta.subreddit}` : 'r/Cricket';

  if (tab === 'overview') {
    if (!ov) return `<div class="stack"><div class="skel" style="height:170px"></div><div class="skel"></div></div>`;
    const sched = ov.schedule || {}, live = sched.liveMatches?.[0], next = sched.nextMatch, last = sched.lastMatch;
    return `
      <div class="stack">
        <div class="hero-card">
          <div class="hero-top">
            <div>${live ? `<span class="tag tag-live">LIVE · ${esc(live.format || 'CRICKET')}</span>` : `<span class="tag tag-accent">${esc(next?.format || meta?.leagueName || 'Cricket')}</span>`}</div>
            <button class="quiet-btn" onclick="goTab('games')">All Matches →</button>
          </div>
          ${live ? `
            <div style="margin:12px 0;">
              <div class="hero-team-name" style="font-size:1.2rem;">${esc(live.matchLabel)}</div>
              ${live.scoreLine ? `<div class="mono accent" style="font-size:1.15rem;font-weight:700;margin-top:8px;">${esc(live.scoreLine)}</div>` : ''}
              <div class="muted" style="margin-top:6px;font-size:0.84rem;">${esc(live.status || live.venue || '')}</div>
              <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                ${live.matchId ? `<button class="seg-btn active" onclick="openBox('${esc(live.matchId)}','cricket')">Open Live Scorecard →</button>` : ''}
                ${watchPillHtml(live.broadcast || 'Cricbuzz', teamKey, live.series, live.matchId)}
              </div>
            </div>
          ` : next ? `
            <div class="hero-match">
              <div class="hero-team">${meta?.logo ? crestHtml(meta.logo, 'lg') : cricketOppEmblem(shortName)}<div><div class="hero-team-name">${esc(fullName)}</div><div class="muted">${esc(next.matchLabel)}</div></div></div>
              <div class="hero-countdown" data-tipoff="${esc(next.date)}"></div>
              <div class="hero-team right"><div><div class="hero-team-name">${esc(next.opponent)}</div><div class="muted">${esc(next.venue || '')}</div></div>${cricketOppEmblem(next.opponent)}</div>
            </div>
            <div class="hero-foot"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;"><span>Watch:</span>${watchPillHtml(next.broadcast || 'Cricbuzz', teamKey, next.series, next.matchId)}</span><span>${esc(fmtDate(next.date))}</span></div>
          ` : `<div class="empty">No upcoming ${esc(shortName)} fixtures posted yet. Check Recent matches below.</div>`}
        </div>

        ${last ? `
          <div class="panel" style="padding:14px 16px;">
            <div class="panel-head" style="margin-bottom:8px;">
              <div class="panel-title">Last Match Scoreboard</div>
              <button class="quiet-btn" onclick="goTab('games')">Recent &amp; Schedule →</button>
            </div>
            <div class="list-rows">${renderCricketScoreRow(last)}</div>
          </div>
        ` : ''}

        <div class="panel">
          <div class="panel-head"><div class="panel-title">Latest ${esc(shortName)} Headlines</div><button class="quiet-btn" onclick="goTab('buzz')">All News &amp; ${esc(subLabel)} →</button></div>
          <div class="list-rows">
            ${(ov.topNews || []).slice(0, 6).map((a) => `
              <a class="row-item clickable" href="${esc(a.link)}" target="_blank" rel="noopener">
                <div class="row-main"><span class="row-title">${esc(a.title)}</span><div class="row-sub"><span>${esc(a.source)}</span><span>·</span><span>${esc(fmtRel(a.pubDate))}</span></div></div>
              </a>
            `).join('') || '<div class="empty">No headlines loaded yet.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'games') {
    if (!ov) return `<div class="skel" style="height:260px"></div>`;
    const sched = ov.schedule || {};
    const liveList = sched.liveMatches || [];
    const gm = APP.ui.gamesMode || 'recent';
    const rows = gm === 'recent'
      ? ((sched.recentGames || []).map((g) => renderCricketScoreRow(g)).join('') || `<div class="empty">No recent ${esc(shortName)} matches found.</div>`)
      : ((sched.upcomingGames || []).map((g) => `
          <div class="row-item">
            <div class="row-main">
              <div class="row-title">${esc(g.matchLabel)}</div>
              <div class="row-sub"><span class="tag tag-accent">${esc(g.format || 'Cricket')}</span><span>${esc(g.series || '')}${g.venue ? ` · ${esc(g.venue)}` : ''}</span></div>
              <div style="margin-top:6px;">${watchPillHtml(g.broadcast || 'Cricbuzz', teamKey, g.series, g.matchId)}</div>
            </div>
            <div style="text-align:right;flex-shrink:0;">
              <div class="mono accent" style="font-size:0.78rem;" data-tipoff="${esc(g.date)}"></div>
              <div class="dim" style="font-size:0.7rem;">${esc(fmtShort(g.date))}</div>
            </div>
          </div>
        `).join('') || '<div class="empty">No upcoming fixtures scheduled yet.</div>');

    return `
      <div class="stack">
        ${liveList.length ? `
          <div class="panel">
            <div class="panel-head"><div class="panel-title">${esc(shortName)} Live Now</div><span class="tag tag-live">LIVE</span></div>
            <div class="list-rows">${liveList.map((g) => renderCricketScoreRow(g, { showDate: false })).join('')}</div>
          </div>
        ` : ''}
        <div class="panel">
          <div class="panel-head">
            <div><div class="panel-title">${esc(shortName)} Matches</div><div class="panel-sub">${gm === 'recent' ? 'Tap any match for full batting &amp; bowling scorecard' : 'Upcoming schedule'}</div></div>
            <div class="seg-bar">
              <button class="seg-btn ${gm === 'recent' ? 'active' : ''}" onclick="setGamesMode('recent')">Recent</button>
              <button class="seg-btn ${gm === 'upcoming' ? 'active' : ''}" onclick="setGamesMode('upcoming')">Upcoming</button>
            </div>
          </div>
          <div class="list-rows">${rows}</div>
        </div>
      </div>
    `;
  }

  if (tab === 'markets') return renderSharedMarkets(APP.cache[`${teamKey}_markets`], fullName, `No active ${shortName} markets on Polymarket right now.`);
  if (tab === 'media') return renderSharedMedia(APP.cache[`${teamKey}_videos`], APP.cache[`${teamKey}_podcasts`], teamKey);
  if (tab === 'buzz') return renderSharedBuzz(APP.cache[`${teamKey}_news`], APP.cache[`${teamKey}_socials`], subLabel);
  return '';
};

