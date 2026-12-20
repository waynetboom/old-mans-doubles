      const override = forceAdmin && document.getElementById('overrideToggle').checked;
      if (!match && !override) {
        alert(`Sub required to drop out! No eligible sub is waiting for ${prefLabel(entry.slot)}.`);
        return;
      }
      const vacatedSlot = entry.slot;
      weekData.entries.splice(idx, 1);
      if (match) {
        match.slot = vacatedSlot;
        showToast(`${getPlayer(match.playerId).name} stepped in for ${getPlayer(playerId).name}!`);
      } else {
        showToast(`${getPlayer(playerId).name} removed (Override).`);
      }
    } else {
      weekData.entries.splice(idx, 1);
      showToast(`${getPlayer(playerId).name} removed from Sub Queue.`);
    }
    await saveWeekToFirebase();
    renderAll();
  }

  // Self-service bindings
  function saveSelectedPlayer() {
    const id = document.getElementById('selfPlayerSelect').value;
    localStorage.setItem('omd_self_player', id);
    renderSelfService();
  }
  function selfSignUp(pref) {
    const id = document.getElementById('selfPlayerSelect').value;
    if (!id) { showToast('Pick your name first'); return; }
    signUpPlayer(id, pref);
  }
  function selfDropOrSubOut() {
    const id = document.getElementById('selfPlayerSelect').value;
    if (!id) return;
    dropOrSubOut(id, false);
  }

  // Admin Court & Roster Controls
  async function adjustCourts(slot, delta) {
    if (slot === '430') weekData.courts430Count = Math.max(1, weekData.courts430Count + delta);
    else weekData.courts600Count = Math.max(1, weekData.courts600Count + delta);
    weekData = normalizeWeek(weekData);
    await saveWeekToFirebase();
    renderAll();
  }
  async function updateMeta(slot, idx, field, val) {
    const arr = slot === '430' ? weekData.courts430Meta : weekData.courts600Meta;
    if (!arr[idx]) arr[idx] = { booked: false, courtNum: '', bookedBy: '' };
    arr[idx][field] = val;
    await saveWeekToFirebase();
    renderAll();
  }
  function shuffleArray(a) {
    const arr = [...a];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  async function mixFoursomes() {
    const { c430, c600 } = getPartitioned();
    const confirmed = [...c430, ...c600];
    if (!weekData.slot2Enabled) {
      const mixed = shuffleArray(confirmed);
      mixed.forEach((e, idx) => { e.slot = '430'; e.order = idx + 1; });
      await saveWeekToFirebase();
      showToast('Foursomes mixed!');
      renderAll();
      return;
    }
    const cap430 = weekData.courts430Count * 4;
    const locked430 = confirmed.filter(e => e.pref === '430');
    const locked600 = confirmed.filter(e => e.pref === '600');
    const either = shuffleArray(confirmed.filter(e => e.pref === 'EITHER'));
    const next430 = [...locked430];
    const next600 = [...locked600];
    for (const e of either) {
      if (next430.length < cap430) next430.push(e);
      else next600.push(e);
    }
    let ord = 1;
    next430.forEach(e => { e.slot = '430'; e.order = ord++; });
    next600.forEach(e => { e.slot = '600'; e.order = ord++; });
    await saveWeekToFirebase();
    showToast('Foursomes mixed (time preferences kept)!');
    renderAll();
  }
  async function promptAddPlayer() {
    const name = prompt('Player name:');
    if (!name || !name.trim()) return;
    const phone = prompt('10-digit phone number:') || '';
    roster.push({ id: `p_${Date.now()}`, name: name.trim(), phone: phone.replace(/\D/g, '') });
    roster.sort((a, b) => a.name.localeCompare(b.name));
    await saveRosterToFirebase();
    renderAll();
  }
  async function deletePlayer(id) {
    if (!confirm(`Remove ${getPlayer(id).name} from the roster?`)) return;
    roster = roster.filter(p => p.id !== id);
    weekData.entries = weekData.entries.filter(e => e.playerId !== id);
    await saveRosterToFirebase();
    await saveWeekToFirebase();
    renderAll();
  }

  // Week Navigation & Custom Date Jump
  function shiftWeek(days) {
    const [y, m, d] = currentIso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    currentIso = toIso(dt);
    loadWeekFromFirebase(currentIso);
  }
  function jumpToDate(iso) {
    if (!iso) return;
    currentIso = iso;
    loadWeekFromFirebase(currentIso);
  }
  function makeCalLink(title, details, rruleDay) {
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&details=${encodeURIComponent(details)}&recur=${encodeURIComponent('RRULE:FREQ=WEEKLY;BYDAY=' + rruleDay)}`;
  }

  // Rendering
  function renderAll() {
    document.getElementById('weekLabel').textContent = formatDateLabel(currentIso);
    document.getElementById('jumpDatePicker').value = currentIso;

    const banner = document.getElementById('eventBanner');
    if (weekData.eventNote) {
      banner.textContent = weekData.eventNote;
      banner.style.display = 'block';
    } else {
      banner.style.display = 'none';
    }

    document.getElementById('headerSubtitle').textContent = weekData.slot2Enabled
      ? `${weekData.slot1Label} & ${weekData.slot2Label}`
      : `Special Session • ${weekData.slot1Label}`;
    document.getElementById('hdrSlot1').textContent = `${weekData.slot1Label} Doubles Session`;
    document.getElementById('hdrSlot2').textContent = `${weekData.slot2Label} Doubles Session`;
    document.getElementById('session2Card').style.display = weekData.slot2Enabled ? 'block' : 'none';

    document.getElementById('btnSelfSlot1').textContent = `+ I'm In (${weekData.slot1Label})`;
    document.getElementById('btnSelfSlot2').textContent = `+ I'm In (${weekData.slot2Label})`;
    document.getElementById('btnSelfSlot2').style.display = weekData.slot2Enabled ? 'inline-block' : 'none';
    document.getElementById('btnSelfEither').style.display = weekData.slot2Enabled ? 'inline-block' : 'none';

    const { c430, c600, subs } = getPartitioned();
    renderSession('430', c430, subs, 'courts430Container', 'sub430Text');
    if (weekData.slot2Enabled) {
      renderSession('600', c600, subs, 'courts600Container', 'sub600Text');
    }
    renderSubs(subs);
    renderSelfService();
    renderRoster();
    if (isAdmin) updatePushPreview();
  }
  function renderSelfService() {
    const sel = document.getElementById('selfPlayerSelect');
    const saved = localStorage.getItem('omd_self_player') || '';
    const currentVal = sel.value || saved;
    sel.innerHTML = `<option value="">-- Select Your Name --</option>` +
      roster.map(p => `<option value="${p.id}" ${p.id === currentVal ? 'selected' : ''}>${p.name}</option>`).join('');

    const btn = document.getElementById('selfDropBtn');
    const line = document.getElementById('selfStatusLine');
    if (!sel.value) {
      btn.style.display = 'none';
      line.textContent = 'Pick your name above to sign up or check your status for ' + formatDateLabel(currentIso) + '.';
      return;
    }
    const entry = weekData.entries.find(e => e.playerId === sel.value);
    if (!entry) {
      btn.style.display = 'none';
      line.textContent = `${getPlayer(sel.value).name}: Not signed up yet for ${formatDateLabel(currentIso)}.`;
    } else if (entry.slot === 'SUB') {
      btn.style.display = 'inline-block';
      btn.textContent = 'Leave Sub Queue';
      line.textContent = `${getPlayer(sel.value).name}: Currently in the Sub Queue (${prefLabel(entry.pref)}).`;
    } else {
      btn.style.display = 'inline-block';
      btn.textContent = 'Sub Out / Drop';
      line.textContent = `${getPlayer(sel.value).name}: Confirmed IN for ${prefLabel(entry.slot)}!`;
    }
  }
  function renderSession(slot, list, subs, containerId, subTextId) {
    const count = slot === '430' ? weekData.courts430Count : weekData.courts600Count;
    const metaArr = slot === '430' ? weekData.courts430Meta : weekData.courts600Meta;
    const label = slot === '430' ? weekData.slot1Label : weekData.slot2Label;
    document.getElementById(subTextId).textContent = `${count} Court${count > 1 ? 's' : ''} • ${list.length} / ${count * 4} players`;

    const el = document.getElementById(containerId);
    let html = '';
    for (let c = 0; c < count; c++) {
      const slice = list.slice(c * 4, c * 4 + 4);
      const meta = metaArr[c] || { booked: false, courtNum: '', bookedBy: '' };
      const eligible = getEligibleSub(slot, subs);
      const title = count > 1 ? `${label} Court ${c + 1}` : `${label} Court`;

      html += `<div class="court-box">
        <div class="court-top">
          <strong>${title}</strong>
          <span class="badge ${slice.length === 4 ? 'badge-green' : 'badge-gray'}">${slice.length === 4 ? 'Full 4/4' : `${slice.length}/4 Spots`}</span>
        </div>
        ${eligible ? `<div class="sub-ready-banner">✓ Sub Ready: ${getPlayer(eligible.playerId).name} can step in if someone drops</div>` : ''}
        <div class="court-meta">
          <span>Court #: <strong>${meta.courtNum || 'TBD'}</strong></span>
          <span>Booked by: <strong>${meta.bookedBy || '—'}</strong></span>
          <span class="badge ${meta.booked ? 'badge-green' : 'badge-amber'}">${meta.booked ? 'Booked ✓' : 'Pending Booking'}</span>
          <div class="admin-only" style="gap:6px;align-items:center;flex-wrap:wrap;">
            <input type="text" placeholder="e.g. Court 4" value="${meta.courtNum || ''}" onchange="updateMeta('${slot}', ${c}, 'courtNum', this.value)" />
            <input type="text" placeholder="Booked by" value="${meta.bookedBy || ''}" onchange="updateMeta('${slot}', ${c}, 'bookedBy', this.value)" />
            <button class="btn btn-sm" onclick="updateMeta('${slot}', ${c}, 'booked', ${!meta.booked})">${meta.booked ? 'Unbook' : 'Mark Booked'}</button>
          </div>
        </div>`;

      for (let i = 0; i < 4; i++) {
        const e = slice[i];
        if (e) {
          const p = getPlayer(e.playerId);
          html += `<div class="slot-row">
            <div class="slot-left">
              <div class="slot-num">${i + 1}</div>
              <div>
                <div class="player-name">${p.name}</div>
                <div class="player-tags">
                  ${p.isOrganizer ? `<span class="badge badge-green">Organizer</span>` : ''}
                  <span class="badge badge-blue">${weekData.slot2Enabled ? prefLabel(e.pref) : weekData.slot1Label}</span>
                </div>
              </div>
            </div>
            <button class="btn btn-sm btn-danger admin-only" onclick="dropOrSubOut('${p.id}', true)">Drop</button>
          </div>`;
        } else {
          html += `<div class="slot-row">
            <div class="slot-left">
              <div class="slot-num empty">${i + 1}</div>
              <div style="color:var(--muted);font-size:0.88rem;">Open Spot</div>
            </div>
          </div>`;
        }
      }
      html += `</div>`;
    }
    el.innerHTML = html;
  }
  function renderSubs(subs) {
    document.getElementById('subCountBadge').textContent = `${subs.length} Sub${subs.length === 1 ? '' : 's'} Waiting`;
    const needed = 4 - (subs.length % 4);
    const targetLabel = weekData.slot2Enabled ? weekData.slot2Label : weekData.slot1Label;
    document.getElementById('expandNote').textContent =
      subs.length === 0 ? `4 more players are needed to open an extra ${targetLabel} court.` :
      `${needed === 4 ? 0 : needed} more player${needed === 1 ? '' : 's'} needed to open an extra ${targetLabel} court.`;

    const el = document.getElementById('subQueueContainer');
    if (subs.length === 0) {
      el.innerHTML = `<div style="color:var(--muted);font-size:0.88rem;">No players currently in the sub queue.</div>`;
      return;
    }
    el.innerHTML = subs.map((s, idx) => {
      const p = getPlayer(s.playerId);
      return `<div class="slot-row">
        <div class="slot-left">
          <strong>Sub #${idx + 1}: ${p.name}</strong>
          <span class="badge badge-gray">${weekData.slot2Enabled ? prefLabel(s.pref) : weekData.slot1Label}</span>
        </div>
        <button class="btn btn-sm btn-danger admin-only" onclick="dropOrSubOut('${p.id}', true)">Remove</button>
      </div>`;
    }).join('');
  }
  function renderRoster() {
    document.getElementById('rosterTitle').textContent = `🎾 Team Roster (${roster.length} Players)`;
    const q = (document.getElementById('rosterSearch').value || '').toLowerCase();
    const { c430, c600, subs } = getPartitioned();
    const statusMap = {};
    c430.forEach(e
