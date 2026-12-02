import qrcode from '/vendor/qrcode.mjs';

const storageKey = 'qr-base-url';
const base = document.querySelector('#base');
const binderSelect = document.querySelector('#binder');
const grid = document.querySelector('#grid');
const errorMessage = document.querySelector('#error');
const retry = document.querySelector('#retry');
const print = document.querySelector('#print');
let binders = null;

base.value = localStorage.getItem(storageKey) || location.origin;

function cleanBase() {
  try {
    const url = new URL(base.value.trim());
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function svgFor(text) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  return code.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

function render() {
  if (!binders) return;
  const root = cleanBase();
  const local = !root || /^https?:\/\/(localhost|127\.|\[::1\])/.test(root);
  document.querySelector('#warning').hidden = !local;
  grid.replaceChildren();
  print.disabled = !root;
  if (!root) {
    document.querySelector('#count').textContent = 'Bitte eine gültige Adresse eingeben.';
    return;
  }
  const selected = binderSelect.value;
  const entries = binders
    .filter((binder) => selected === 'all' || String(binder.id) === selected)
    .flatMap((binder) => binder.entries.filter((entry) => entry.kind === 'home'));
  for (const entry of entries) {
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.innerHTML = svgFor(`${root}/?pokemon=${entry.dex}`);
    const name = document.createElement('strong');
    name.textContent = entry.name;
    const number = document.createElement('span');
    number.textContent = `#${String(entry.dex).padStart(3, '0')}`;
    tag.append(name, number);
    grid.append(tag);
  }
  document.querySelector('#count').textContent = `${entries.length} QR-Codes`;
}

base.addEventListener('input', () => {
  if (cleanBase()) localStorage.setItem(storageKey, base.value.trim());
  render();
});
binderSelect.addEventListener('change', render);
print.addEventListener('click', () => window.print());

async function loadBinders() {
  retry.disabled = true;
  errorMessage.hidden = true;
  document.querySelector('#count').textContent = 'Binder werden geladen …';
  try {
    const response = await fetch('/api/binders');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data?.binders) || data.binders.some((binder) =>
      !binder || !Number.isInteger(binder.id) || typeof binder.name !== 'string' ||
      !Array.isArray(binder.entries) || binder.entries.some((entry) =>
        !entry || !['home', 'placeholder'].includes(entry.kind) ||
        !Number.isInteger(entry.dex) || entry.dex < 1 || typeof entry.name !== 'string'))) {
      throw new Error('Ungültige Binderdaten');
    }
    binders = data.binders;
    for (const binder of binders) {
      const option = document.createElement('option');
      option.value = String(binder.id);
      option.textContent = `${binder.name}-Binder`;
      binderSelect.append(option);
    }
    binderSelect.disabled = false;
    retry.hidden = true;
    render();
  } catch (error) {
    binders = null;
    binderSelect.replaceChildren(binderSelect.querySelector('option[value="all"]'));
    binderSelect.disabled = true;
    print.disabled = true;
    grid.replaceChildren();
    errorMessage.textContent = `Binder konnten nicht geladen werden: ${error.message}.`;
    errorMessage.hidden = false;
    document.querySelector('#count').textContent = '';
    retry.hidden = false;
  } finally {
    retry.disabled = false;
  }
}

retry.addEventListener('click', loadBinders);
await loadBinders();
