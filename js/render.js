import {
  $,
  STATUS_LABELS,
  escapeHtml,
  findContract,
  formatDate,
  formatPeso,
  getContractStats,
  getLotStatus,
  getSummary,
  getAging,
  getAgentStats,
  getDueSoon,
  getMonthlyCollections,
  compactPeso,
} from './store.js';

const BLOCK_IDS = ['A', 'B', 'C', 'D'];
const TERMS = [12, 24, 36, 48, 60];

export function renderSummary(data) {
  const summary = getSummary(data);
  $('#project').textContent = data.settings.project;
  $('#kSales').textContent = formatPeso(summary.sales);
  $('#kSalesNote').textContent = `${data.contracts.length} contracts`;
  $('#kCollected').textContent = formatPeso(summary.collected);
  $('#kCollectedNote').textContent = `${Math.round((summary.collected / Math.max(summary.collected + summary.receivable, 1)) * 100)}% of total payable`;
  $('#kReceivable').textContent = formatPeso(summary.receivable);
  $('#kOverdue').textContent = summary.lateCount;
  $('#kOverdueNote').textContent = `${formatPeso(summary.lateAmount)} due with penalties`;
  return summary;
}

export function renderMap(data, summary, filter) {
  $('#legend').innerHTML = Object.entries(STATUS_LABELS).map(([status, label]) => `
    <button class="key ${status} ${filter === status ? 'on' : ''}" data-filter="${status}"><i></i>${label}<b>${summary.counts[status]}</b></button>`).join('');

  const renderBlock = (block) => {
    const lots = data.lots.filter((lot) => lot.block === block);
    const sold = lots.filter((lot) => findContract(data, lot.id)).length;
    return `
      <article class="block">
        <header><h2>Block ${block}</h2><span>${sold} of ${lots.length} sold</span></header>
        <div class="lots">${lots.map((lot) => {
          const status = getLotStatus(data, lot);
          return `<button class="lot ${status} ${filter !== 'all' && filter !== status ? 'dim' : ''}" data-lot="${lot.id}" title="${lot.id}, ${lot.area} sqm, ${formatPeso(lot.price)}"><b>${String(lot.no).padStart(2, '0')}</b><small>${lot.area} m&sup2;</small></button>`;
        }).join('')}</div>
      </article>`;
  };

  $('#map').innerHTML = `
    <div class="plan">
      <div class="north" aria-hidden="true"><i></i></div>
      <div class="gate">Main gate</div>
      ${['A', 'B'].map(renderBlock).join('')}
      <div class="road" aria-hidden="true"><span>${escapeHtml(data.settings.project)} Avenue</span></div>
      ${['C', 'D'].map(renderBlock).join('')}
      <div class="amenities" aria-hidden="true"><span>Clubhouse</span><span>Park</span><span>Basketball court</span></div>
    </div>`;
}

export function renderAccounts(data, { search, status }) {
  const query = search.trim().toLowerCase();
  const rows = data.contracts
    .map((contract) => ({ contract, ...getContractStats(contract, data.settings.penalty) }))
    .filter((item) => `${item.contract.buyer.name} ${item.contract.lotId}`.toLowerCase().includes(query) && (status === 'all' || item.status === status))
    .sort((a, b) => (b.status === 'overdue') - (a.status === 'overdue') || b.overdueAmount - a.overdueAmount);

  $('#accountRows').innerHTML = rows.map(({ contract, paid, remaining, totalPayable, next, status: state }) => `
    <tr>
      <td><strong>${escapeHtml(contract.buyer.name)}</strong><small>${escapeHtml(contract.buyer.phone)}</small></td>
      <td><button class="link" data-lot="${contract.lotId}">${contract.lotId}</button></td>
      <td class="num">${formatPeso(contract.price)}</td>
      <td class="paid-cell"><div class="meter"><span style="width:${Math.min((paid / totalPayable) * 100, 100)}%"></span></div><small>${formatPeso(paid)}</small></td>
      <td class="num">${formatPeso(remaining)}</td>
      <td>${next ? formatDate(next.dueAt) : '<span class="muted">None</span>'}</td>
      <td><span class="chip ${state}">${STATUS_LABELS[state]}</span></td>
      <td class="row-actions"><button class="chip-btn" data-lot="${contract.lotId}">Open</button></td>
    </tr>`).join('');
  $('#accountsEmpty').hidden = rows.length > 0;
}

function renderContractForm(lot, data) {
  const { settings } = data;
  const reserved = lot.reserved;
  return `
    <form id="contractForm" class="panel" data-price="${lot.price}">
      <h3>${reserved ? 'Convert reservation to contract' : 'New sale'}</h3>
      <label>Buyer name<input name="name" required maxlength="40" value="${escapeHtml(reserved?.name ?? '')}"></label>
      <label>Phone<input name="phone" maxlength="20" value="${escapeHtml(reserved?.phone ?? '')}"></label>
      <label>Sales agent<select name="agentId"><option value="">No agent</option>${data.agents.map((agent) => `<option value="${agent.id}">${escapeHtml(agent.name)}</option>`).join('')}</select></label>
      <div class="three">
        <label>Down payment %<input name="down" type="number" min="0" max="90" step="1" value="${settings.down}" required></label>
        <label>Term<select name="months">${TERMS.map((months) => `<option value="${months}" ${months === 36 ? 'selected' : ''}>${months} months</option>`).join('')}</select></label>
        <label>Interest % per year<input name="rate" type="number" min="0" max="40" step="0.5" value="${settings.rate}" required></label>
      </div>
      <p id="contractPreview" class="preview"></p>
      <div class="actions">
        ${reserved ? '<button type="button" class="btn" data-act="release">Release lot</button>' : '<button class="btn" value="reserve" formnovalidate>Reserve only</button>'}
        <button class="btn primary" value="contract">Create contract</button>
      </div>
    </form>`;
}

function renderContractView(data, lot, contract) {
  const stats = getContractStats(contract, data.settings.penalty);
  const percent = Math.min((stats.paid / stats.totalPayable) * 100, 100);
  const dueNow = stats.overdueAmount + stats.penalty;

  return `
    <div class="facts">
      <div><span>Monthly</span><strong>${formatPeso(stats.monthly)}</strong></div>
      <div><span>Paid</span><strong>${formatPeso(stats.paid)}</strong></div>
      <div><span>Balance</span><strong>${formatPeso(stats.remaining)}</strong></div>
    </div>
    <div class="meter big"><span style="width:${percent}%"></span></div>
    <p class="muted small">${Math.round(percent)}% paid of ${formatPeso(stats.totalPayable)} total payable, ${contract.months} months at ${contract.rate}% per year.</p>
    ${stats.overdue.length ? `<p class="alert-box">${stats.overdue.length} overdue installment${stats.overdue.length > 1 ? 's' : ''}: ${formatPeso(stats.overdueAmount)} plus ${formatPeso(stats.penalty)} penalty. Settle ${formatPeso(dueNow)} to be current.</p>` : ''}
    ${stats.remaining > 0 ? `
    <form id="payForm" class="panel">
      <h3>Record payment</h3>
      <div class="pay-row"><label>Amount<input name="amount" type="number" min="1" step="1" value="${dueNow || stats.next?.amount || ''}" required></label><button class="btn primary">Save payment</button></div>
    </form>` : '<p class="ok-box">This account is fully paid.</p>'}
    <h3 class="sub">Payment history</h3>
    <ul class="history">${[...contract.payments].sort((a, b) => b.at - a.at).map((payment) => `
      <li><div><strong>${formatPeso(payment.amount)}</strong><small>${escapeHtml(payment.note)}, ${formatDate(payment.at)}${payment.or ? `, ${payment.or}` : ''}</small></div><div class="row-actions"><button class="link" data-act="print-receipt" data-id="${payment.id}">Receipt</button><button class="link danger" data-act="delete-payment" data-id="${payment.id}">Delete</button></div></li>`).join('')}</ul>
    <h3 class="sub">Schedule</h3>
    <div class="schedule">${stats.schedule.slice(0, 60).map((item) => `<span class="slot ${item.settled ? 'done' : item.dueAt < Date.now() ? 'late' : ''}" title="${formatDate(item.dueAt)}, ${formatPeso(item.amount)}">${item.number}</span>`).join('')}</div>
    <div class="actions end"><button class="btn danger" data-act="cancel-contract">Cancel contract</button></div>`;
}

export function renderDrawer(data, lotId) {
  const lot = data.lots.find((item) => item.id === lotId);
  const contract = findContract(data, lotId);
  const status = getLotStatus(data, lot);

  return `
    <header class="drawer-head">
      <div><span class="chip ${status}">${STATUS_LABELS[status]}</span><h2>Lot ${lot.id}</h2><p class="muted">${lot.area} sqm, ${formatPeso(lot.price)}${contract ? `, sold to ${escapeHtml(contract.buyer.name)}` : ''}</p></div>
      <button class="close" data-close aria-label="Close">&times;</button>
    </header>
    ${contract ? `<div class="sub-head"><p class="muted small">${escapeHtml(contract.buyer.phone)}. Contract signed ${formatDate(contract.startAt)}.</p><button class="chip-btn" data-act="print-statement">Print statement</button></div>${renderContractView(data, lot, contract)}` : `
      ${renderContractForm(lot, data)}
      <form id="lotForm" class="panel">
        <h3>Lot details</h3>
        <div class="two"><label>Area (sqm)<input name="area" type="number" min="1" step="1" value="${lot.area}" required></label><label>Price<input name="price" type="number" min="1" step="1" value="${lot.price}" required></label></div>
        <div class="actions"><button class="btn">Save lot</button></div>
      </form>`}`;
}

export function renderSettings(settings) {
  $('#sProject').value = settings.project;
  $('#sRate').value = settings.rate;
  $('#sDown').value = settings.down;
  $('#sPenalty').value = settings.penalty;
}

export function renderDashboard(data) {
  const months = getMonthlyCollections(data);
  const peak = Math.max(...months.map((month) => month.total), 1);
  $('#bars').innerHTML = months.map((month) => `
    <div class="bar-col"><span class="bar-value">${compactPeso(month.total)}</span><span class="bar" style="height:${Math.max((month.total / peak) * 100, 3)}%"></span><span class="bar-label">${month.label}</span></div>`).join('');

  const aging = getAging(data);
  const top = Math.max(...aging.map((row) => row.amount), 1);
  $('#aging').innerHTML = aging.map((row) => `
    <div class="age-row"><div><strong>${row.label}</strong><small>${row.count} account${row.count === 1 ? '' : 's'}</small></div><div class="age-bar"><span style="width:${(row.amount / top) * 100}%"></span></div><b>${formatPeso(row.amount)}</b></div>`).join('');

  $('#dueSoon').innerHTML = getDueSoon(data).map(({ contract, next, status }) => `
    <li><div><strong>${escapeHtml(contract.buyer.name)}</strong><small>Lot ${contract.lotId}, ${status === 'overdue' ? 'overdue since' : 'due'} ${formatDate(next.dueAt)}</small></div><b class="${status === 'overdue' ? 'late' : ''}">${formatPeso(next.amount)}</b><button class="chip-btn" data-remind="${contract.id}">Copy reminder</button></li>`).join('') || '<li class="list-empty">Nothing due soon.</li>';
}

export function renderAgents(data) {
  $('#agentRows').innerHTML = getAgentStats(data).map(({ agent, count, value, earned, eligible }) => `
    <tr>
      <td><strong>${escapeHtml(agent.name)}</strong></td>
      <td>${agent.rate}%</td>
      <td class="num">${count}</td>
      <td class="num">${formatPeso(value)}</td>
      <td class="num">${formatPeso(earned)}</td>
      <td class="num"><b>${formatPeso(eligible)}</b></td>
      <td class="row-actions"><button class="link" data-act="edit-agent" data-id="${agent.id}">Edit</button><button class="link danger" data-act="delete-agent" data-id="${agent.id}">Delete</button></td>
    </tr>`).join('');
}

export function renderActivity(data) {
  $('#activity').innerHTML = data.log.map((entry) => `
    <li><div><strong>${escapeHtml(entry.message)}</strong><small>${new Date(entry.at).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}, Administrator</small></div></li>`).join('') || '<li class="list-empty">No activity yet.</li>';
}

const docHead = (data, title) => `
  <header class="doc-head"><div><h1>${escapeHtml(data.settings.project)}</h1><p>${title}</p></div><p>${formatDate(Date.now())}</p></header>`;

const row = (label, value) => `<tr><th>${label}</th><td>${value}</td></tr>`;

export function renderStatement(data, contract) {
  const stats = getContractStats(contract, data.settings.penalty);
  return `
    <section class="doc">
      ${docHead(data, 'Statement of Account')}
      <table class="kv">
        ${row('Buyer', escapeHtml(contract.buyer.name))}
        ${row('Lot', contract.lotId)}
        ${row('Contract price', formatPeso(contract.price))}
        ${row('Down payment', formatPeso(contract.down))}
        ${row('Terms', `${contract.months} months at ${contract.rate}% per year, ${formatPeso(stats.monthly)} a month`)}
        ${row('Total paid', formatPeso(stats.paid))}
        ${row('Remaining balance', formatPeso(stats.remaining))}
        ${stats.overdue.length ? row('Overdue', `${formatPeso(stats.overdueAmount)} plus ${formatPeso(stats.penalty)} penalty`) : ''}
      </table>
      <h3>Payment schedule</h3>
      <table class="grid-table"><thead><tr><th>No.</th><th>Due date</th><th>Amount</th><th>Paid</th><th>Status</th></tr></thead><tbody>
        ${stats.schedule.map((item) => `<tr><td>${item.number}</td><td>${formatDate(item.dueAt)}</td><td>${formatPeso(item.amount)}</td><td>${formatPeso(item.paid)}</td><td>${item.settled ? 'Paid' : item.dueAt < Date.now() ? 'Overdue' : 'Upcoming'}</td></tr>`).join('')}
      </tbody></table>
    </section>`;
}

export function renderReceipt(data, contract, payment) {
  const stats = getContractStats(contract, data.settings.penalty);
  return `
    <section class="doc receipt">
      ${docHead(data, 'Official Receipt')}
      <p class="or">${payment.or ?? ''}</p>
      <p>Received from <strong>${escapeHtml(contract.buyer.name)}</strong> the amount of <strong>${formatPeso(payment.amount)}</strong> as ${escapeHtml(payment.note.toLowerCase())} for Lot ${contract.lotId}.</p>
      <table class="kv">
        ${row('Date', formatDate(payment.at))}
        ${row('Total paid to date', formatPeso(stats.paid))}
        ${row('Remaining balance', formatPeso(stats.remaining))}
      </table>
      <p class="sign">Received by: ______________________________</p>
    </section>`;
}