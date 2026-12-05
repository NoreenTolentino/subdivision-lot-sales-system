import {
  $,
  findContract,
  formatPeso,
  getContractStats,
  getLotStatus,
  addLog,
  loadData,
  monthlyPayment,
  nextOr,
  resetData,
  saveData,
  uid,
} from './store.js';
import {
  renderAccounts,
  renderActivity,
  renderAgents,
  renderDashboard,
  renderDrawer,
  renderMap,
  renderReceipt,
  renderSettings,
  renderStatement,
  renderSummary,
} from './render.js';

const TOAST_MS = 6000;

let data = loadData();
let mapFilter = 'all';
let activeLot = null;
let toastTimer = null;

const num = (selector) => Number($(selector).value) || 0;
const findLot = (id) => data.lots.find((lot) => lot.id === id);

function render() {
  const summary = renderSummary(data);
  renderMap(data, summary, mapFilter);
  renderDashboard(data);
  renderAgents(data);
  renderActivity(data);
  renderAccounts(data, { search: $('#search').value, status: $('#statusFilter').value });
  if (activeLot && $('#drawer').open) {
    $('#drawerBody').innerHTML = renderDrawer(data, activeLot);
    updatePreview();
  }
}

function showToast(message, onUndo) {
  $('#toastMessage').textContent = message;
  $('#toastUndo').hidden = !onUndo;
  $('#toastUndo').onclick = () => {
    $('#toast').hidden = true;
    onUndo();
  };
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, TOAST_MS);
}

function mutate(change, message) {
  const snapshot = JSON.stringify(data);
  change();
  addLog(data, message);
  saveData(data);
  render();
  showToast(message, () => {
    data = JSON.parse(snapshot);
    saveData(data);
    render();
  });
}

function openDrawer(lotId) {
  activeLot = lotId;
  $('#drawerBody').innerHTML = renderDrawer(data, lotId);
  if (!$('#drawer').open) $('#drawer').show();
  $('#scrim').hidden = false;
  updatePreview();
}

function closeDrawer() {
  $('#drawer').close();
  $('#scrim').hidden = true;
  activeLot = null;
}

function updatePreview() {
  const form = $('#contractForm');
  if (!form) return;
  const price = Number(form.dataset.price);
  const down = Math.round((price * Number(form.down.value)) / 100);
  const months = Number(form.months.value);
  const monthly = monthlyPayment(price - down, months, Number(form.rate.value));
  $('#contractPreview').textContent = `Down payment ${formatPeso(down)}. Then ${formatPeso(monthly)} a month for ${months} months. Total payable ${formatPeso(down + monthly * months)}.`;
}

function submitContract(event) {
  event.preventDefault();
  const form = event.target;
  const lot = findLot(activeLot);
  const buyer = { name: form.name.value.trim(), phone: form.phone.value.trim() };

  if (event.submitter?.value === 'reserve') {
    mutate(() => { lot.reserved = { ...buyer, at: Date.now() }; }, `Lot ${lot.id} reserved`);
    return;
  }

  mutate(() => {
    data.contracts.push({
      id: uid(),
      lotId: lot.id,
      agentId: form.agentId.value,
      buyer,
      price: lot.price,
      down: Math.round((lot.price * Number(form.down.value)) / 100),
      months: Number(form.months.value),
      rate: Number(form.rate.value),
      startAt: Date.now(),
      payments: [{ id: uid(), at: Date.now(), amount: Math.round((lot.price * Number(form.down.value)) / 100), note: 'Down payment', or: nextOr(data) }],
    });
    lot.reserved = null;
  }, `Contract created for lot ${lot.id}`);
}

function submitPayment(event) {
  event.preventDefault();
  const contract = findContract(data, activeLot);
  const amount = Number(event.target.amount.value);
  const number = contract.payments.length;
  mutate(() => contract.payments.push({ id: uid(), at: Date.now(), amount, note: `Payment ${number}`, or: nextOr(data) }), `${formatPeso(amount)} received`);
}

function submitLot(event) {
  event.preventDefault();
  const lot = findLot(activeLot);
  mutate(() => {
    lot.area = Number(event.target.area.value);
    lot.price = Number(event.target.price.value);
  }, `Lot ${lot.id} updated`);
}

function handleDrawerClick(event) {
  if (event.target.closest('[data-close]')) return closeDrawer();

  const button = event.target.closest('[data-act]');
  if (!button) return;
  const lot = findLot(activeLot);
  const contract = findContract(data, activeLot);

  if (button.dataset.act === 'print-statement') return printHtml(renderStatement(data, contract));
  if (button.dataset.act === 'print-receipt') return printHtml(renderReceipt(data, contract, contract.payments.find((payment) => payment.id === button.dataset.id)));
  if (button.dataset.act === 'release') mutate(() => { lot.reserved = null; }, `Lot ${lot.id} released`);
  if (button.dataset.act === 'delete-payment') mutate(() => { contract.payments = contract.payments.filter((payment) => payment.id !== button.dataset.id); }, 'Payment deleted');
  if (button.dataset.act === 'cancel-contract') mutate(() => { data.contracts = data.contracts.filter((item) => item.id !== contract.id); }, `Contract for lot ${lot.id} cancelled`);
}

function printHtml(html) {
  $('#printArea').innerHTML = html;
  window.print();
}

function copyReminder(contractId) {
  const contract = data.contracts.find((item) => item.id === contractId);
  const stats = getContractStats(contract, data.settings.penalty);
  const late = stats.overdue.length > 0;
  const amount = formatPeso(late ? stats.overdueAmount + stats.penalty : stats.next.amount);
  const due = new Date(stats.next.dueAt).toLocaleDateString('en-PH', { month: 'long', day: 'numeric' });
  const text = late
    ? `Good day, ${contract.buyer.name}. Your amortization for Lot ${contract.lotId} at ${data.settings.project} is overdue. Amount to settle: ${amount}. Thank you.`
    : `Good day, ${contract.buyer.name}. This is a reminder that your amortization of ${amount} for Lot ${contract.lotId} at ${data.settings.project} is due on ${due}. Thank you.`;
  const done = () => showToast('Reminder copied. Paste it in a text message.');
  const failed = () => showToast('Could not copy automatically. Allow clipboard access and try again.');
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, failed);
  else failed();
}

function openAgentForm(agent = null) {
  $('#agentTitle').textContent = agent ? 'Edit agent' : 'Add agent';
  $('#agentId').value = agent?.id ?? '';
  $('#agentName').value = agent?.name ?? '';
  $('#agentRate').value = agent?.rate ?? 5;
  $('#agentDialog').showModal();
}

function saveAgent(event) {
  event.preventDefault();
  const id = $('#agentId').value;
  const values = { name: $('#agentName').value.trim(), rate: num('#agentRate') };
  mutate(() => {
    if (id) Object.assign(data.agents.find((agent) => agent.id === id), values);
    else data.agents.push({ id: uid(), ...values });
  }, id ? 'Agent updated' : 'Agent added');
  $('#agentDialog').close();
}

function handleAgentClick(event) {
  const button = event.target.closest('button[data-act]');
  if (!button) return;
  const agent = data.agents.find((item) => item.id === button.dataset.id);
  if (button.dataset.act === 'edit-agent') openAgentForm(agent);
  if (button.dataset.act === 'delete-agent') {
    mutate(() => {
      data.agents = data.agents.filter((item) => item.id !== agent.id);
      data.contracts.forEach((contract) => { if (contract.agentId === agent.id) contract.agentId = ''; });
    }, `Agent ${agent.name} removed`);
  }
}

function resetToSample() {
  if (!confirm('Replace all current data with the sample data?')) return;
  resetData();
  location.reload();
}

function downloadBackup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  link.download = 'lot-sales-backup.json';
  link.click();
  URL.revokeObjectURL(link.href);
}

function restoreBackup(event) {
  const [file] = event.target.files;
  if (!file) return;
  file.text().then((text) => {
    const restored = JSON.parse(text);
    if (!restored.settings || !Array.isArray(restored.lots) || !Array.isArray(restored.contracts) || !Array.isArray(restored.agents)) throw new Error('invalid');
    restored.log ??= [];
    restored.settings.nextOr ??= 1;
    mutate(() => { data = restored; }, 'Backup restored');
    $('#settingsDialog').close();
  }).catch(() => showToast('That file is not a valid backup.'));
  event.target.value = '';
}

function saveSettings(event) {
  event.preventDefault();
  mutate(() => {
    data.settings.project = $('#sProject').value.trim();
    data.settings.rate = num('#sRate');
    data.settings.down = num('#sDown');
    data.settings.penalty = num('#sPenalty');
  }, 'Settings saved');
  $('#settingsDialog').close();
}

function exportCsv() {
  const rows = [['Buyer', 'Phone', 'Lot', 'Contract price', 'Paid', 'Balance', 'Status']];
  data.contracts.forEach((contract) => {
    const stats = getContractStats(contract, data.settings.penalty);
    rows.push([contract.buyer.name, contract.buyer.phone, contract.lotId, contract.price, stats.paid, stats.remaining, stats.status]);
  });
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  link.download = 'accounts.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function init() {
  document.querySelectorAll('[data-nav]').forEach((button) => button.addEventListener('click', () => {
    document.body.dataset.view = button.dataset.nav;
    document.querySelectorAll('[data-nav]').forEach((item) => item.classList.toggle('active', item === button));
  }));
  document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));

  $('#legend').addEventListener('click', (event) => {
    const key = event.target.closest('[data-filter]');
    if (!key) return;
    mapFilter = mapFilter === key.dataset.filter ? 'all' : key.dataset.filter;
    render();
  });

  const openFromClick = (event) => {
    const target = event.target.closest('[data-lot]');
    if (target) openDrawer(target.dataset.lot);
  };
  $('#map').addEventListener('click', openFromClick);
  $('#accountRows').addEventListener('click', openFromClick);

  $('#drawerBody').addEventListener('click', handleDrawerClick);
  $('#drawerBody').addEventListener('input', (event) => { if (event.target.closest('#contractForm')) updatePreview(); });
  $('#drawerBody').addEventListener('submit', (event) => {
    if (event.target.id === 'contractForm') submitContract(event);
    if (event.target.id === 'payForm') submitPayment(event);
    if (event.target.id === 'lotForm') submitLot(event);
  });
  $('#scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && $('#drawer').open) closeDrawer(); });

  $('#search').addEventListener('input', render);
  $('#statusFilter').addEventListener('change', render);
  $('#exportCsv').addEventListener('click', exportCsv);
  $('#openSettings').addEventListener('click', () => { renderSettings(data.settings); $('#settingsDialog').showModal(); });
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#backupBtn').addEventListener('click', downloadBackup);
  $('#resetBtn').addEventListener('click', resetToSample);
  $('#restoreInput').addEventListener('change', restoreBackup);
  $('#newAgent').addEventListener('click', () => openAgentForm());
  $('#agentForm').addEventListener('submit', saveAgent);
  $('#agentRows').addEventListener('click', handleAgentClick);
  $('#dueSoon').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remind]');
    if (button) copyReminder(button.dataset.remind);
  });

  render();
}

init();