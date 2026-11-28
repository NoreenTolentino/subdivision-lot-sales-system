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

  $('#map').innerHTML = BLOCK_IDS.map((block) => {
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
  }).join('');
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

function renderContractForm(lot, settings) {
  const reserved = lot.reserved;
  return `
    <form id="contractForm" class="panel" data-price="${lot.price}">
      <h3>${reserved ? 'Convert reservation to contract' : 'New sale'}</h3>
      <label>Buyer name<input name="name" required maxlength="40" value="${escapeHtml(reserved?.name ?? '')}"></label>
      <label>Phone<input name="phone" maxlength="20" value="${escapeHtml(reserved?.phone ?? '')}"></label>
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
      <li><div><strong>${formatPeso(payment.amount)}</strong><small>${escapeHtml(payment.note)}, ${formatDate(payment.at)}</small></div><button class="link danger" data-act="delete-payment" data-id="${payment.id}">Delete</button></li>`).join('')}</ul>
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
    ${contract ? `<p class="muted small">${escapeHtml(contract.buyer.phone)}. Contract signed ${formatDate(contract.startAt)}.</p>${renderContractView(data, lot, contract)}` : `
      ${renderContractForm(lot, data.settings)}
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