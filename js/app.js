import {
  $,
  findContract,
  formatPeso,
  getContractStats,
  getLotStatus,
  loadData,
  monthlyPayment,
  saveData,
  uid,
} from './store.js';
import { renderAccounts, renderDrawer, renderMap, renderSettings, renderSummary } from './render.js';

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
  renderAccounts(data, { search: $('#search').value, status: $('#statusFilter').value });
  if (activeLot && $('#drawer').open) {
    $('#drawerBody').innerHTML = renderDrawer(data, activeLot);
    updatePreview();
  }
}

function showToast(message, onUndo) {
  $('#toastMessage').textContent = message;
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
      buyer,
      price: lot.price,
      down: Math.round((lot.price * Number(form.down.value)) / 100),
      months: Number(form.months.value),
      rate: Number(form.rate.value),
      startAt: Date.now(),
      payments: [{ id: uid(), at: Date.now(), amount: Math.round((lot.price * Number(form.down.value)) / 100), note: 'Down payment' }],
    });
    lot.reserved = null;
  }, `Contract created for lot ${lot.id}`);
}

function submitPayment(event) {
  event.preventDefault();
  const contract = findContract(data, activeLot);
  const amount = Number(event.target.amount.value);
  const number = contract.payments.length;
  mutate(() => contract.payments.push({ id: uid(), at: Date.now(), amount, note: `Payment ${number}` }), `${formatPeso(amount)} received`);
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

  if (button.dataset.act === 'release') mutate(() => { lot.reserved = null; }, `Lot ${lot.id} released`);
  if (button.dataset.act === 'delete-payment') mutate(() => { contract.payments = contract.payments.filter((payment) => payment.id !== button.dataset.id); }, 'Payment deleted');
  if (button.dataset.act === 'cancel-contract') mutate(() => { data.contracts = data.contracts.filter((item) => item.id !== contract.id); }, `Contract for lot ${lot.id} cancelled`);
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

  render();
}

init();