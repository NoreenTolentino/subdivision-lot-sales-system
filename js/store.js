const STORAGE_KEY = 'lot-sales-v3';
const DAY_MS = 24 * 60 * 60 * 1000;
const BLOCKS = { A: 9500, B: 9000, C: 8500, D: 8000 };
const AREAS = [120, 150, 150, 180, 120, 150, 200, 150, 180, 120];

const pesos = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);

export const $ = (selector) => document.querySelector(selector);
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const formatPeso = (amount) => pesos.format(amount);
export const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
export const formatDate = (ts) => new Date(ts).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
export const STATUS_LABELS = { available: 'Available', reserved: 'Reserved', installment: 'Current', overdue: 'Overdue', paid: 'Fully paid' };

export function addMonths(ts, count) {
  const date = new Date(ts);
  date.setMonth(date.getMonth() + count);
  return date.getTime();
}

export function monthlyPayment(principal, months, rate) {
  if (principal <= 0) return 0;
  const monthlyRate = rate / 1200;
  return Math.round(monthlyRate ? (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -months)) : principal / months);
}

export function getContractStats(contract, penaltyRate, now = Date.now()) {
  const monthly = monthlyPayment(contract.price - contract.down, contract.months, contract.rate);
  const totalPayable = contract.down + monthly * contract.months;
  const paid = sum(contract.payments, (payment) => payment.amount);
  const toInstallments = Math.max(paid - contract.down, 0);

  const schedule = Array.from({ length: contract.months }, (_, index) => {
    const covered = Math.min(Math.max(toInstallments - index * monthly, 0), monthly);
    return { number: index + 1, dueAt: addMonths(contract.startAt, index + 1), amount: monthly, paid: covered, settled: covered >= monthly };
  });

  const overdue = schedule.filter((item) => !item.settled && item.dueAt < now);
  const overdueAmount = sum(overdue, (item) => item.amount - item.paid);
  const penalty = Math.round(sum(overdue, (item) => (item.amount - item.paid) * (penaltyRate / 100) * Math.ceil((now - item.dueAt) / (30 * DAY_MS))));
  const remaining = Math.max(totalPayable - paid, 0);

  return {
    monthly,
    totalPayable,
    paid,
    remaining,
    schedule,
    overdue,
    overdueAmount,
    penalty,
    oldestOverdueDays: overdue.length ? Math.floor((now - overdue[0].dueAt) / DAY_MS) : 0,
    next: schedule.find((item) => !item.settled) ?? null,
    status: remaining <= 0 ? 'paid' : overdue.length ? 'overdue' : 'installment',
  };
}

export const findContract = (data, lotId) => data.contracts.find((contract) => contract.lotId === lotId);

export function getLotStatus(data, lot) {
  const contract = findContract(data, lot.id);
  if (contract) return getContractStats(contract, data.settings.penalty).status;
  return lot.reserved ? 'reserved' : 'available';
}

export function getSummary(data) {
  const stats = data.contracts.map((contract) => ({ contract, ...getContractStats(contract, data.settings.penalty) }));
  const late = stats.filter((item) => item.status === 'overdue');
  const counts = { available: 0, reserved: 0, installment: 0, overdue: 0, paid: 0 };
  data.lots.forEach((lot) => { counts[getLotStatus(data, lot)] += 1; });

  return {
    stats,
    counts,
    sales: sum(data.contracts, (contract) => contract.price),
    collected: sum(stats, (item) => item.paid),
    receivable: sum(stats, (item) => item.remaining),
    lateCount: late.length,
    lateAmount: sum(late, (item) => item.overdueAmount + item.penalty),
  };
}

function createSeed() {
  const now = Date.now();
  const lots = [];
  Object.entries(BLOCKS).forEach(([block, perSqm]) => {
    AREAS.forEach((area, index) => {
      lots.push({ id: `${block}-${String(index + 1).padStart(2, '0')}`, block, no: index + 1, area, price: area * perSqm, reserved: null });
    });
  });


  const people = ['Creeper', 'Villager', 'Enderman', 'Zombie', 'Skeleton', 'Herobrine', 'Blaze', 'Ghast', 'Piglin', 'Witch', 'Drowned', 'Pillager', 'Slime', 'Spider', 'Wither', 'Phantom', 'Warden', 'Iron Golem'];

  const specs = [
    ['A-01', 30, 24, 0, 30, 0], ['A-02', 14, 60, 0, 20, 12], ['A-03', 20, 36, 3, 20, 12], ['A-04', 8, 60, 0, 15, 12],
    ['A-05', 26, 24, 0, 25, 0], ['A-07', 11, 48, 1, 20, 10], ['B-01', 5, 60, 0, 20, 12], ['B-02', 18, 36, 5, 20, 12],
    ['B-03', 9, 24, 0, 30, 8], ['B-05', 22, 60, 0, 20, 12], ['B-06', 3, 48, 0, 15, 12], ['C-02', 12, 36, 2, 20, 10],
    ['C-03', 7, 60, 0, 20, 12], ['C-04', 30, 24, 0, 30, 0], ['C-07', 15, 48, 0, 20, 12], ['D-01', 2, 60, 0, 20, 12],
    ['D-03', 10, 36, 1, 25, 10], ['D-05', 4, 60, 0, 20, 12],
  ];

  const contracts = specs.map(([lotId, monthsAgo, months, behind, downPct, rate], index) => {
    const lot = lots.find((item) => item.id === lotId);
    const startAt = addMonths(now, -monthsAgo);
    const down = Math.round((lot.price * downPct) / 100);
    const monthly = monthlyPayment(lot.price - down, months, rate);
    const paidCount = Math.max(Math.min(monthsAgo, months) - behind, 0);
    const payments = [{ id: uid(), at: startAt, amount: down, note: 'Down payment' }];
    for (let number = 1; number <= paidCount; number += 1) payments.push({ id: uid(), at: addMonths(startAt, number), amount: monthly, note: `Installment ${number}` });
    return { id: uid(), lotId, buyer: { name: people[index], phone: `09${17 + (index % 5)} 555 ${String(1000 + index * 37).slice(0, 4)}` }, price: lot.price, down, months, rate, startAt, payments };
  });

  ['A-06', 'B-04', 'C-05'].forEach((lotId, index) => {
    lots.find((lot) => lot.id === lotId).reserved = { name: ['Evoker', 'Vindicator', 'Allay'][index], phone: '0920 555 0188', at: now - (index + 2) * DAY_MS };
  });

  const agents = [{ id: uid(), name: 'Cartographer', rate: 5 }, { id: uid(), name: 'Librarian', rate: 4 }, { id: uid(), name: 'Fletcher', rate: 5 }];
  contracts.forEach((contract, index) => { contract.agentId = agents[index % agents.length].id; });
  const payments = contracts.flatMap((contract) => contract.payments).sort((a, b) => a.at - b.at);
  payments.forEach((payment, index) => { payment.or = formatOr(index + 1); });
  const log = [
    { at: now - 2 * 3600000, message: 'Contract created for lot D-05' },
    { at: now - 26 * 3600000, message: 'Lot B-04 reserved' },
    { at: now - 50 * 3600000, message: 'Payment received for lot B-06' },
  ];

  return { settings: { project: "N's", rate: 12, down: 20, penalty: 2, nextOr: payments.length + 1 }, lots, contracts, agents, log };
}
export function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && saved.settings && Array.isArray(saved.lots) && Array.isArray(saved.agents) && Array.isArray(saved.contracts)) {
      saved.log ??= [];
      saved.settings.nextOr ??= 1;
      return saved;
    }
  } catch {
    return createSeed();
  }
  return createSeed();
}

export const saveData = (data) => localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

export const resetData = () => localStorage.removeItem(STORAGE_KEY);

export const formatOr = (number) => `OR-${String(number).padStart(5, '0')}`;

export function nextOr(data) {
  const number = data.settings.nextOr;
  data.settings.nextOr += 1;
  return formatOr(number);
}

export function addLog(data, message) {
  data.log.unshift({ at: Date.now(), message });
  data.log = data.log.slice(0, 150);
}

export function compactPeso(amount) {
  if (amount >= 1e6) return `\u20b1${(amount / 1e6).toFixed(1)}M`;
  if (amount >= 1e3) return `\u20b1${Math.round(amount / 1e3)}K`;
  return `\u20b1${amount}`;
}

export function getMonthlyCollections(data) {
  const payments = data.contracts.flatMap((contract) => contract.payments);
  return Array.from({ length: 6 }, (_, index) => {
    const month = new Date();
    month.setDate(1);
    month.setMonth(month.getMonth() - (5 - index));
    const total = sum(payments.filter((payment) => {
      const date = new Date(payment.at);
      return date.getMonth() === month.getMonth() && date.getFullYear() === month.getFullYear();
    }), (payment) => payment.amount);
    return { label: month.toLocaleDateString('en-PH', { month: 'short' }), total };
  });
}

export function getAging(data) {
  const late = data.contracts.map((contract) => getContractStats(contract, data.settings.penalty)).filter((stats) => stats.overdue.length);
  return [[1, 30, '1 to 30 days'], [31, 60, '31 to 60 days'], [61, 90, '61 to 90 days'], [91, Infinity, 'Over 90 days']].map(([min, max, label]) => {
    const inRange = late.filter((stats) => stats.oldestOverdueDays >= min && stats.oldestOverdueDays <= max);
    return { label, count: inRange.length, amount: sum(inRange, (stats) => stats.overdueAmount + stats.penalty) };
  });
}

export function getDueSoon(data) {
  const limit = Date.now() + 14 * DAY_MS;
  return data.contracts
    .map((contract) => ({ contract, ...getContractStats(contract, data.settings.penalty) }))
    .filter((item) => item.next && item.next.dueAt <= limit)
    .sort((a, b) => a.next.dueAt - b.next.dueAt)
    .slice(0, 8);
}

export function getAgentStats(data) {
  return data.agents.map((agent) => {
    const sold = data.contracts.filter((contract) => contract.agentId === agent.id);
    const value = sum(sold, (contract) => contract.price);
    const ready = sold.filter((contract) => sum(contract.payments, (payment) => payment.amount) >= contract.down);
    return {
      agent,
      count: sold.length,
      value,
      earned: Math.round((value * agent.rate) / 100),
      eligible: Math.round((sum(ready, (contract) => contract.price) * agent.rate) / 100),
    };
  });
}

