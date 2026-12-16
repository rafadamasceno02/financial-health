const STORAGE_KEY = 'pipi_fintech_v1';
const $ = id => document.getElementById(id);

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const currentMonth = () => today().slice(0, 7);
const money = value => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(Number(value) || 0);
const formatDate = date => date ? new Date(date + 'T12:00:00').toLocaleDateString('pt-PT') : '';
const monthName = () => new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric' }).format(new Date());

const defaultData = {
  settings: { initialBalance: 0, initialTravel: 0, monthlyBudget: 0, monthlyTravelGoal: 0, theme: 'light' },
  transactions: [], bills: [], reservations: []
};

let data = loadData();
function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return structuredClone(defaultData);
    return {
      ...structuredClone(defaultData), ...saved,
      settings: { ...defaultData.settings, ...(saved.settings || {}) },
      transactions: Array.isArray(saved.transactions) ? saved.transactions : [],
      bills: Array.isArray(saved.bills) ? saved.bills : [],
      reservations: Array.isArray(saved.reservations) ? saved.reservations : []
    };
  } catch { return structuredClone(defaultData); }
}
function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function notify(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  setTimeout(() => $('toast').classList.remove('show'), 2600);
}
function openModal(id) { $(id).classList.remove('hidden'); }
function closeModal(id) { $(id).classList.add('hidden'); }

document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => closeModal(button.dataset.close)));
document.querySelectorAll('.modal').forEach(modal => modal.addEventListener('click', e => { if (e.target === modal) closeModal(modal.id); }));

// CÁLCULOS FINANCEIROS
function getMonthTransactions() { return data.transactions.filter(t => (t.date || '').startsWith(currentMonth())); }
function getBalance() {
  const income = data.transactions.filter(t => t.type === 'income').reduce((sum, t) => sum + Number(t.amount), 0);
  const expenses = data.transactions.filter(t => t.type === 'expense').reduce((sum, t) => sum + Number(t.amount), 0);
  const travelContributions = data.transactions.filter(t => t.type === 'reserve').reduce((sum, t) => sum + Number(t.amount), 0);
  const goalContributions = data.transactions.filter(t => t.type === 'goal-reserve').reduce((sum, t) => sum + Number(t.amount), 0);
  return Number(data.settings.initialBalance) + income - expenses - travelContributions - goalContributions;
}
function getTravelBalance() {
  const contributions = data.transactions.filter(t => t.type === 'reserve').reduce((sum, t) => sum + Number(t.amount), 0);
  return Number(data.settings.initialTravel) + contributions;
}
function getSuperfluousSpent() {
  return getMonthTransactions().filter(t => t.type === 'expense' && t.category === 'superfluous').reduce((sum, t) => sum + Number(t.amount), 0);
}
function getSuperfluousRemaining() { return Math.max(0, Number(data.settings.monthlyBudget) - getSuperfluousSpent()); }
function getPaidBills() { return getMonthTransactions().filter(t => t.type === 'expense' && t.billId).map(t => t.billId); }
function isBillPaid(bill) { return getPaidBills().includes(bill.id); }
function getUnpaidBillsTotal() { return data.bills.filter(b => !isBillPaid(b)).reduce((sum, b) => sum + Number(b.amount), 0); }
function getMonthlyTravelContributions() { return getMonthTransactions().filter(t => t.type === 'reserve').reduce((sum, t) => sum + Number(t.amount), 0); }
function getDailyBudget() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const daysRemaining = lastDay - now.getDate() + 1;
  const unpaidBills = getUnpaidBillsTotal();
  const travelRemaining = Math.max(0, Number(data.settings.monthlyTravelGoal) - getMonthlyTravelContributions());
  const available = getBalance() - unpaidBills - travelRemaining;
  return { amount: available / daysRemaining, days: daysRemaining, available };
}

// NAVEGAÇÃO E TEMA
function setView(viewId) {
  ['dashboardView', 'reservationsView'].forEach(id => $(id).classList.toggle('hidden', id !== viewId));
  document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === viewId));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
function applyTheme() {
  const theme = data.settings.theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#111014' : '#f8f5f6');
}

// DASHBOARD
function renderDashboard() {
  const balance = getBalance(), daily = getDailyBudget(), superfluous = getSuperfluousRemaining();
  $('currentBalance').textContent = money(balance);
  $('dailyBudget').textContent = money(Math.max(0, daily.amount));
  $('dailyDescription').textContent = daily.available < 0 ? 'Atenção: seu orçamento está comprometido.' : `${daily.days} dias restantes neste mês`;
  $('superfluousBalance').textContent = money(superfluous);
  $('superfluousDescription').textContent = `${money(getSuperfluousSpent())} utilizados neste mês`;
  $('travelBalance').textContent = money(getTravelBalance());
  const budget = Number(data.settings.monthlyBudget);
  const percentage = budget > 0 ? Math.min(100, getSuperfluousSpent() / budget * 100) : 0;
  $('superfluousProgress').style.width = `${percentage}%`;
  $('budgetTotal').textContent = money(budget);
  $('budgetSpent').textContent = money(getSuperfluousSpent());
  $('travelGoal').textContent = money(data.settings.monthlyTravelGoal);
  $('monthLabel').textContent = monthName();
  $('currentDate').textContent = new Intl.DateTimeFormat('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date()).toUpperCase();
}

// CONTAS RECORRENTES
function billDueDate(bill) {
  const [year, month] = currentMonth().split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const day = Math.min(Number(bill.day), lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
function renderBills() {
  if (!data.bills.length) {
    $('billsList').innerHTML = '<div class="empty-state"><div class="empty-icon">♡</div><p>Nenhuma conta cadastrada.</p><small>Adicione o aluguel e suas contas mensais.</small></div>';
    return;
  }
  const sorted = [...data.bills].sort((a, b) => a.day - b.day);
  $('billsList').innerHTML = sorted.map(bill => {
    const paid = isBillPaid(bill), due = billDueDate(bill), overdue = !paid && due < today();
    return `<div class="bill-row"><div class="bill-info"><div class="bill-name">${escapeHTML(bill.name)}</div><div class="bill-meta">Vencimento dia ${bill.day}${paid ? ' <span class="paid-label">PAGA</span>' : ''}${overdue ? ' <span class="overdue-label">ATRASADA</span>' : ''}</div></div><div class="bill-right"><strong>${money(bill.amount)}</strong>${paid ? '<span class="bill-status">Concluída</span>' : `<button class="pay-button" data-pay="${bill.id}">Marcar paga</button>`}</div><button class="bill-delete" data-delete-bill="${bill.id}" aria-label="Excluir conta">×</button></div>`;
  }).join('');
  document.querySelectorAll('[data-pay]').forEach(button => button.addEventListener('click', () => payBill(button.dataset.pay)));
  document.querySelectorAll('[data-delete-bill]').forEach(button => button.addEventListener('click', () => deleteBill(button.dataset.deleteBill)));
}
function payBill(id) {
  const bill = data.bills.find(b => b.id === id);
  if (!bill || isBillPaid(bill)) return;
  data.transactions.push({ id: createId(), type: 'expense', description: bill.name, amount: Number(bill.amount), category: 'mandatory', date: today(), billId: bill.id });
  saveData(); render(); notify('Conta marcada como paga!');
}
function deleteBill(id) {
  if (!confirm('Deseja excluir esta conta recorrente?')) return;
  data.bills = data.bills.filter(b => b.id !== id);
  saveData(); render(); notify('Conta excluída.');
}
$('addBill').addEventListener('click', () => { $('billForm').reset(); $('billMessage').textContent = ''; openModal('billModal'); });
$('billForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('billName').value.trim(), amount = Number($('billAmount').value), day = Number($('billDay').value);
  if (!name || amount <= 0 || day < 1 || day > 31) { $('billMessage').textContent = 'Confira os dados informados.'; return; }
  data.bills.push({ id: createId(), name, amount, day });
  saveData(); closeModal('billModal'); render(); notify('Conta adicionada!');
});

// MOVIMENTAÇÕES
function createId() { return `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`; }
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function openTransaction(type) {
  $('transactionForm').reset(); $('transactionMessage').textContent = '';
  $('transactionType').value = type; $('transactionDate').value = today();
  const config = {
    expense: { title: 'Registrar gasto', eyebrow: 'NOVA DESPESA', description: 'Ex: Mercado, café, transporte...', category: true, button: 'Salvar gasto' },
    income: { title: 'Dinheiro recebido', eyebrow: 'NOVA ENTRADA', description: 'Ex: Salário, trabalho...', category: false, button: 'Registrar entrada' },
    reserve: { title: 'Guardar para viagem', eyebrow: 'RESERVA DE VIAGEM', description: 'Ex: Aporte mensal para viagem...', category: false, button: 'Guardar dinheiro' }
  };
  const selected = config[type];
  $('transactionTitle').textContent = selected.title; $('transactionEyebrow').textContent = selected.eyebrow;
  $('description').placeholder = selected.description; $('categoryField').classList.toggle('hidden', !selected.category);
  $('saveTransaction').textContent = selected.button; openModal('transactionModal');
  setTimeout(() => $('amount').focus(), 100);
}
$('addExpense').addEventListener('click', () => openTransaction('expense'));
$('addIncome').addEventListener('click', () => openTransaction('income'));
$('addTravel').addEventListener('click', () => openTransaction('reserve'));
$('transactionForm').addEventListener('submit', e => {
  e.preventDefault();
  const type = $('transactionType').value, description = $('description').value.trim(), amount = Number($('amount').value), date = $('transactionDate').value;
  if (!description || !Number.isFinite(amount) || amount <= 0 || !date) { $('transactionMessage').textContent = 'Confira os dados informados.'; return; }
  if ((type === 'reserve' || type === 'expense') && amount > getBalance()) {
    if (type === 'reserve') { $('transactionMessage').textContent = 'O valor não pode ser maior que seu saldo disponível.'; return; }
    if (!confirm('Este gasto é maior que seu saldo disponível. Deseja continuar?')) return;
  }
  data.transactions.push({ id: createId(), type, description, amount, category: type === 'expense' ? $('category').value : null, date });
  saveData(); closeModal('transactionModal'); render();
  notify(({ expense: 'Gasto registrado!', income: 'Dinheiro recebido registrado!', reserve: 'Dinheiro guardado para a viagem!' })[type]);
});
function transactionLabel(t) {
  if (t.type === 'income') return 'Dinheiro recebido';
  if (t.type === 'reserve') return 'Reserva viagem';
  if (t.type === 'goal-reserve') return 'Aporte em reserva';
  return t.category === 'superfluous' ? 'Supérfluos' : 'Gastos obrigatórios';
}
function transactionIcon(t) {
  if (t.type === 'income') return '+';
  if (t.type === 'reserve') return '✈';
  if (t.type === 'goal-reserve') return '♡';
  return '−';
}
function transactionClass(t) {
  if (t.type === 'income') return 'income';
  if (t.type === 'reserve' || t.type === 'goal-reserve') return 'reserve';
  return 'expense';
}
function renderTransactionHTML(t, full = false) {
  const sign = t.type === 'income' ? '+' : '−';
  return `<div class="transaction-row"><div class="transaction-icon ${transactionClass(t)}">${transactionIcon(t)}</div><div class="transaction-info"><strong>${escapeHTML(t.description)}</strong><small>${transactionLabel(t)} · ${formatDate(t.date)}</small></div><div class="transaction-value ${transactionClass(t)}">${sign}${money(t.amount)}</div>${full ? `<button class="transaction-delete" data-delete-transaction="${t.id}" aria-label="Excluir lançamento">×</button>` : ''}</div>`;
}
function renderTransactions() {
  const sorted = [...data.transactions].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
  const recent = sorted.slice(0, 5);
  $('transactionsList').innerHTML = recent.length ? recent.map(t => renderTransactionHTML(t)).join('') : '<div class="empty-state"><p>Nenhuma movimentação ainda.</p><small>Seus registros aparecerão aqui.</small></div>';
  $('fullHistory').innerHTML = sorted.length ? sorted.map(t => renderTransactionHTML(t, true)).join('') : '<div class="empty-state"><p>Seu histórico está vazio.</p></div>';
  document.querySelectorAll('[data-delete-transaction]').forEach(button => button.addEventListener('click', () => deleteTransaction(button.dataset.deleteTransaction)));
}
function deleteTransaction(id) {
  if (!confirm('Deseja excluir esta movimentação?')) return;
  data.transactions = data.transactions.filter(t => t.id !== id);
  saveData(); render(); notify('Movimentação excluída.');
}

// RESERVAS E APORTES
function getReservationContributions(reservationId) {
  return data.transactions.filter(t => t.type === 'goal-reserve' && t.reserveId === reservationId).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
function getReservationTotal(reservationId) {
  return getReservationContributions(reservationId).reduce((sum, t) => sum + Number(t.amount), 0);
}
function renderReservations() {
  const totalSaved = data.reservations.reduce((sum, r) => sum + getReservationTotal(r.id), 0);
  $('reservationSummary').innerHTML = `<div class="summary-item"><span>Total reservado</span><strong>${money(totalSaved)}</strong></div><div class="summary-item"><span>Objetivos ativos</span><strong>${data.reservations.length}</strong></div>`;
  if (!data.reservations.length) {
    $('reservationsList').innerHTML = '<div class="empty-state reservation-empty"><div class="empty-icon">♡</div><p>Você ainda não criou nenhuma reserva.</p><small>Crie um objetivo e comece a guardar dinheiro para ele.</small></div>';
    return;
  }
  $('reservationsList').innerHTML = data.reservations.map(reservation => {
    const contributions = getReservationContributions(reservation.id);
    const saved = contributions.reduce((sum, t) => sum + Number(t.amount), 0);
    const target = Number(reservation.target) || 0;
    const remaining = Math.max(0, target - saved);
    const progress = target > 0 ? Math.min(100, saved / target * 100) : 0;
    const history = contributions.length ? contributions.map(t => `<div class="reservation-contribution-row"><span>${formatDate(t.date)}</span><strong>${money(t.amount)}</strong></div>`).join('') : '<p class="no-contributions">Nenhum aporte realizado ainda.</p>';
    return `<article class="reservation-card"><div class="reservation-card-top"><div><p class="eyebrow">OBJETIVO</p><h3>${escapeHTML(reservation.name)}</h3></div><button class="reservation-delete" data-delete-reservation="${reservation.id}" aria-label="Excluir reserva" title="Excluir reserva">×</button></div><div class="reservation-amounts"><div><span>Acumulado</span><strong>${money(saved)}</strong></div><div class="target-amount"><span>Meta</span><strong>${money(target)}</strong></div></div><div class="reservation-progress-track"><div style="width:${progress}%"></div></div><div class="reservation-progress-label"><span>${progress.toFixed(0)}% concluído</span><span>${remaining > 0 ? `Faltam ${money(remaining)}` : 'Meta alcançada!'}</span></div><button class="primary-button full-button contribute-button" data-contribute-reservation="${reservation.id}">+ Adicionar aporte</button><div class="contribution-history"><div class="contribution-heading"><strong>Histórico de aportes</strong><span>${contributions.length} ${contributions.length === 1 ? 'aporte' : 'aportes'}</span></div>${history}</div></article>`;
  }).join('');
  document.querySelectorAll('[data-contribute-reservation]').forEach(button => button.addEventListener('click', () => openContribution(button.dataset.contributeReservation)));
  document.querySelectorAll('[data-delete-reservation]').forEach(button => button.addEventListener('click', () => deleteReservation(button.dataset.deleteReservation)));
}
$('addReservation').addEventListener('click', () => {
  $('reservationForm').reset(); $('reservationMessage').textContent = ''; openModal('reservationModal');
});
$('reservationForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('reservationName').value.trim(), target = Number($('reservationTarget').value);
  if (!name || !Number.isFinite(target) || target <= 0) { $('reservationMessage').textContent = 'Informe um nome e uma meta válida.'; return; }
  data.reservations.push({ id: createId(), name, target, createdAt: today() });
  saveData(); closeModal('reservationModal'); render(); notify('Reserva criada!');
});
function openContribution(id) {
  const reservation = data.reservations.find(r => r.id === id);
  if (!reservation) return;
  $('contributionForm').reset(); $('contributionMessage').textContent = '';
  $('contributionReservationId').value = id;
  $('contributionReservationName').textContent = reservation.name;
  $('contributionDate').value = today();
  openModal('contributionModal');
}
$('contributionForm').addEventListener('submit', e => {
  e.preventDefault();
  const reservationId = $('contributionReservationId').value;
  const amount = Number($('contributionAmount').value), date = $('contributionDate').value;
  if (!data.reservations.some(r => r.id === reservationId) || !Number.isFinite(amount) || amount <= 0 || !date) { $('contributionMessage').textContent = 'Confira os dados informados.'; return; }
  if (amount > getBalance()) { $('contributionMessage').textContent = 'O aporte não pode ser maior que seu saldo disponível.'; return; }
  const reservation = data.reservations.find(r => r.id === reservationId);
  data.transactions.push({ id: createId(), type: 'goal-reserve', reserveId: reservationId, description: `Aporte: ${reservation.name}`, amount, date });
  saveData(); closeModal('contributionModal'); render(); notify('Aporte adicionado à reserva!');
});
function deleteReservation(id) {
  const reservation = data.reservations.find(r => r.id === id);
  if (!reservation) return;
  const contributions = data.transactions.filter(t => t.type === 'goal-reserve' && t.reserveId === id);
  const message = contributions.length
    ? `Excluir a reserva "${reservation.name}" e seus ${contributions.length} aporte(s)? O dinheiro aportado voltará ao saldo disponível.`
    : `Deseja excluir a reserva "${reservation.name}"?`;
  if (!confirm(message)) return;
  data.reservations = data.reservations.filter(r => r.id !== id);
  data.transactions = data.transactions.filter(t => !(t.type === 'goal-reserve' && t.reserveId === id));
  saveData(); render(); notify('Reserva excluída.');
}

// CONFIGURAÇÕES
$('settingsButton').addEventListener('click', openSettings);
$('editBudget').addEventListener('click', openSettings);
function openSettings() {
  $('initialBalance').value = data.settings.initialBalance;
  $('initialTravel').value = data.settings.initialTravel;
  $('monthlyBudget').value = data.settings.monthlyBudget;
  $('monthlyTravelGoal').value = data.settings.monthlyTravelGoal;
  $('themeSelect').value = data.settings.theme || 'light';
  $('settingsMessage').textContent = '';
  openModal('settingsModal');
}
$('settingsForm').addEventListener('submit', e => {
  e.preventDefault();
  const values = {
    initialBalance: Number($('initialBalance').value), initialTravel: Number($('initialTravel').value),
    monthlyBudget: Number($('monthlyBudget').value), monthlyTravelGoal: Number($('monthlyTravelGoal').value),
    theme: $('themeSelect').value === 'dark' ? 'dark' : 'light'
  };
  if (Object.entries(values).some(([key, value]) => key !== 'theme' && (!Number.isFinite(value) || value < 0))) { $('settingsMessage').textContent = 'Informe valores válidos.'; return; }
  data.settings = values; saveData(); applyTheme(); closeModal('settingsModal'); render(); notify('Configurações atualizadas!');
});

// BACKUP
$('backupButton').addEventListener('click', () => {
  const backup = { application: 'Pipi FINtech', exportedAt: new Date().toISOString(), data };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = `pipi-fintech-backup-${today()}.json`; link.click(); URL.revokeObjectURL(url);
  notify('Backup exportado!');
});

// ATUALIZAÇÃO GERAL
function render() {
  renderDashboard(); renderBills(); renderTransactions(); renderReservations();
}
function initialize() {
  $('transactionDate').value = today();
  applyTheme();
  render();
}
initialize();
