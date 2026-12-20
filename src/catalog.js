import { getBooks, getGenres } from './api.js';

const byId = (id) => document.getElementById(id);
const filterForm = byId('filter-form');
const minPrice = byId('min-price');
const maxPrice = byId('max-price');
const priceError = byId('price-error');
const genre = byId('genre');
const inStock = byId('in-stock');
const search = byId('search-input');
const sort = byId('sort');
const filterToggle = byId('filter-toggle');
const bookList = byId('books');
const template = byId('book-template');
const priceFormatter = new Intl.NumberFormat('ru-BY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const filterPriceFormatter = new Intl.NumberFormat('ru-BY', { maximumFractionDigits: 2 });
const plurals = new Intl.PluralRules('ru');
const pageSize = 8;
const emptyFilters = { minPrice: '', maxPrice: '', genreId: '', inStock: false };

let state = { ...emptyFilters, q: '', sort: 'relevance', page: 1 };
let activeRequest;

function bookCount(total) {
  const form = { one: 'книга', few: 'книги', many: 'книг', other: 'книги' }[plurals.select(total)];
  return `${total} ${form}`;
}

function closeFilters() {
  byId('catalog-filters').dataset.open = 'false';
  filterToggle.setAttribute('aria-expanded', 'false');
}

function renderFeedback(kind) {
  const messages = {
    loading: ['Загружаем каталог…', ''],
    empty: ['Книги не найдены', 'Измените запрос или сбросьте фильтры.'],
    error: ['Не удалось загрузить каталог', 'Проверьте соединение и повторите запрос.'],
  };
  const [title, detail] = messages[kind] ?? ['', ''];
  byId('feedback').hidden = !kind;
  byId('feedback').setAttribute('role', kind === 'error' ? 'alert' : 'status');
  byId('feedback-title').textContent = title;
  byId('feedback-detail').textContent = detail;
  byId('feedback-detail').hidden = !detail;
  byId('retry').hidden = kind !== 'error';
  byId('results-body').setAttribute('aria-busy', String(kind === 'loading'));
  bookList.hidden = Boolean(kind);
}

function renderBook(book) {
  const card = template.content.cloneNode(true);
  const cover = card.querySelector('.book-cover');
  cover.dataset.tone = String((Number.parseInt(book.id.slice(-2), 16) || 0) % 6);
  card.querySelector('.cover-title').textContent = book.title;
  const link = card.querySelector('.book-title a');
  link.textContent = book.title;
  link.href = `#book/${encodeURIComponent(book.id)}`;
  card.querySelector('.book-author').textContent = book.authors.map(({ name }) => name).join(', ');
  card.querySelector('.book-price span').textContent = priceFormatter.format(book.price);
  const availability = card.querySelector('.book-availability');
  availability.dataset.inStock = String(book.stock > 0);
  availability.textContent = book.stock > 0 ? 'В наличии' : 'Нет в наличии';

  if (book.coverUrl) {
    const image = new Image();
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = book.coverUrl;
    cover.append(image);
  }
  return card;
}

function renderAppliedFilters() {
  const labels = [];
  if (state.q) labels.push([`Поиск: ${state.q}`, { q: '' }]);
  if (state.genreId) labels.push([genre.selectedOptions[0].textContent, { genreId: '' }]);
  if (state.minPrice !== '' || state.maxPrice !== '') {
    const from = state.minPrice === '' ? '' : ` от ${filterPriceFormatter.format(state.minPrice)}`;
    const to = state.maxPrice === '' ? '' : ` до ${filterPriceFormatter.format(state.maxPrice)}`;
    labels.push([`Цена${from}${to} BYN`, { minPrice: '', maxPrice: '' }]);
  }
  if (state.inStock) labels.push(['В наличии', { inStock: false }]);

  const chips = byId('applied-filters');
  chips.hidden = labels.length === 0;
  chips.replaceChildren(...labels.map(([label, change]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.textContent = `${label} ×`;
    button.setAttribute('aria-label', `Снять фильтр «${label}»`);
    button.addEventListener('click', () => changeState(change));
    return button;
  }));
  const filterCount = labels.length - Number(Boolean(state.q));
  byId('filter-toggle-label').textContent = filterCount ? `Фильтры · ${filterCount}` : 'Фильтры';
}

function refreshPricePreset() {
  byId('price-preset').setAttribute('aria-pressed', String(maxPrice.value.trim() === '30' && !minPrice.value.trim()));
}

function setPriceError(message) {
  priceError.textContent = message;
  priceError.hidden = !message;
  for (const input of [minPrice, maxPrice]) {
    input.setAttribute('aria-invalid', String(Boolean(message)));
    input.setAttribute('aria-describedby', 'price-error');
  }
}

function setDraft() {
  search.value = state.q;
  sort.value = state.sort;
  minPrice.value = state.minPrice === '' ? '' : String(state.minPrice);
  maxPrice.value = state.maxPrice === '' ? '' : String(state.maxPrice);
  genre.value = state.genreId;
  inStock.checked = state.inStock;
  byId('newest').setAttribute('aria-pressed', String(state.sort === 'newest'));
  refreshPricePreset();
  setPriceError('');
}

function changeState(change, page = 1) {
  state = { ...state, ...change, page };
  setDraft();
  renderAppliedFilters();
  loadBooks();
}

async function loadBooks() {
  activeRequest?.abort();
  const request = new AbortController();
  activeRequest = request;
  byId('book-count').textContent = '';
  byId('result-range').textContent = '';
  byId('pages').hidden = true;
  renderFeedback('loading');

  try {
    const { items, total, page } = await getBooks({ ...state, pageSize }, request.signal);
    if (request.signal.aborted) return;
    if (!Array.isArray(items) || !Number.isInteger(total) || !Number.isInteger(page)) throw new Error('Invalid catalog response');

    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    if (total && page > lastPage) {
      changeState({}, lastPage);
      return;
    }
    const first = (page - 1) * pageSize + 1;
    byId('book-count').textContent = bookCount(total);
    byId('result-range').textContent = items.length ? `${first}–${first + items.length - 1} из ${total}` : '';
    bookList.replaceChildren(...items.map(renderBook));
    renderFeedback(items.length ? '' : 'empty');
    byId('pages').hidden = lastPage === 1;
    byId('page-counter').textContent = `${page} из ${lastPage}`;
    byId('previous-page').disabled = page <= 1;
    byId('next-page').disabled = page >= lastPage;
  } catch {
    if (!request.signal.aborted) renderFeedback('error');
  }
}

function parsePrice(value) {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return '';
  return /^\d+(?:\.\d{1,2})?$/.test(normalized) ? Number(normalized) : NaN;
}

filterToggle.addEventListener('click', () => {
  const open = filterToggle.getAttribute('aria-expanded') === 'false';
  byId('catalog-filters').dataset.open = String(open);
  filterToggle.setAttribute('aria-expanded', String(open));
});

byId('price-preset').addEventListener('click', () => {
  minPrice.value = '';
  maxPrice.value = '30';
  refreshPricePreset();
  setPriceError('');
});

for (const input of [minPrice, maxPrice]) {
  input.addEventListener('input', () => {
    refreshPricePreset();
    setPriceError('');
  });
}

filterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const minimum = parsePrice(minPrice.value);
  const maximum = parsePrice(maxPrice.value);
  if (Number.isNaN(minimum) || Number.isNaN(maximum) || (minimum !== '' && maximum !== '' && minimum > maximum)) {
    setPriceError('Укажите цену от 0. Верхняя граница должна быть не ниже нижней.');
    (Number.isNaN(minimum) ? minPrice : maxPrice).focus();
    return;
  }
  const wasOpen = filterToggle.getAttribute('aria-expanded') === 'true';
  closeFilters();
  if (wasOpen && filterToggle.offsetWidth) filterToggle.focus();
  changeState({ minPrice: minimum, maxPrice: maximum, genreId: genre.value, inStock: inStock.checked });
});

byId('reset-filters').addEventListener('click', () => changeState(emptyFilters));
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  changeState({ q: search.value.trim() });
});
sort.addEventListener('change', () => changeState({ sort: sort.value }));
byId('newest').addEventListener('click', () => changeState({ sort: state.sort === 'newest' ? 'relevance' : 'newest' }));
byId('retry').addEventListener('click', () => {
  if (genre.disabled) loadGenres();
  loadBooks();
});
byId('previous-page').addEventListener('click', () => changeState({}, state.page - 1));
byId('next-page').addEventListener('click', () => changeState({}, state.page + 1));

async function loadGenres() {
  try {
    const { items } = await getGenres();
    genre.replaceChildren(new Option('Все жанры', ''), ...items.map(({ id, name }) => new Option(name, id)));
    genre.value = state.genreId;
    genre.disabled = false;
  } catch {
    genre.disabled = true;
    genre.options[0].textContent = 'Жанры недоступны';
  }
}

loadGenres();
loadBooks();

window.addEventListener('bookbox:catalog-refresh', loadBooks);
