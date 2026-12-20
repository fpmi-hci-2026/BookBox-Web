import { request } from './api.js';
import { formatMoney, problemFields } from './shop-model.js';

let notice = '';

// Rendering uses the same elements and action handling as the buyer screens.
export async function renderAdmin(ui) {
  const { route, signal, authorized, setPage, el, paragraph, block, actionRow,
    link, button, action, inlineError, updateError, navigate } = ui;
  const changed = (message) => {
    notice = message;
    window.dispatchEvent(new Event('bookbox:catalog-refresh'));
    navigate('admin/books');
  };

  if (route === 'admin' || route.startsWith('admin/books')) {
    const query = new URLSearchParams(route.split('?')[1]);
    const page = Math.max(1, Number.parseInt(query.get('page'), 10) || 1);
    const q = query.get('q') || '';
    const params = new URLSearchParams({ q, page: String(page), pageSize: '10' });
    const data = await authorized(`/admin/books?${params}`, { signal });
    if (signal.aborted) return;
    const lastPage = Math.max(1, Math.ceil(data.total / data.pageSize));
    const listRoute = (next) => `admin/books?${new URLSearchParams({ q, page: String(next) })}`;
    if (page > lastPage) { navigate(listRoute(lastPage)); return; }
    const search = el('input', { id: 'admin-search', type: 'search', maxlength: 200 });
    search.value = q;
    const searchForm = el('form', { class: 'admin-search' },
      el('div', { class: 'shop-field' }, el('label', { for: 'admin-search' }, 'Название, автор или ISBN'), search),
      el('button', { type: 'submit', class: 'button button-outline' }, 'Найти'));
    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      navigate(`admin/books?${new URLSearchParams({ q: search.value.trim(), page: '1' })}`);
    });
    const list = el('ul', { class: 'shop-list', 'aria-label': 'Управление каталогом' });
    for (const book of data.items) {
      const remove = button('Удалить', 'danger');
      remove.setAttribute('aria-label', `Удалить книгу «${book.title}»`);
      const error = inlineError();
      const confirm = block(paragraph(`Удалить «${book.title}» из каталога? История заказов сохранится.`));
      confirm.classList.add('admin-confirm');
      confirm.hidden = true;
      const yes = button('Подтвердить удаление', 'danger');
      const no = button('Отмена');
      confirm.append(actionRow(yes, no), error);
      remove.addEventListener('click', () => { confirm.hidden = false; yes.focus(); });
      no.addEventListener('click', () => { confirm.hidden = true; remove.focus(); });
      yes.addEventListener('click', () => action(confirm, async () => {
        await authorized(`/admin/books/${book.id}`, { method: 'DELETE' });
        if (confirm.isConnected) changed(`Книга «${book.title}» удалена из каталога.`);
      }, (failure) => updateError(error, failure.status === 403 ? 'Недостаточно прав.' : 'Не удалось удалить книгу. Повторите попытку.')));
      list.append(el('li', { class: 'shop-row' }, el('div', {}, el('h2', {}, el('a', { href: `#book/${book.id}` }, book.title)),
        paragraph(book.authors.map(({ name }) => name).join(', '), 'muted'),
        paragraph(`${formatMoney(book.price)} · В наличии: ${book.stock}`)),
      actionRow(link('Редактировать', `admin/edit/${book.id}`), remove), confirm));
    }
    const message = notice;
    notice = '';
    setPage('Управление книгами', block(message ? el('p', { role: 'status', class: 'shop-success' }, message) : null,
      actionRow(link('Добавить книгу', 'admin/new', 'primary')), searchForm,
      paragraph(`Найдено книг: ${data.total}`, 'muted'), data.items.length ? list : paragraph('Книги не найдены.'),
      actionRow(page > 1 ? link('Назад', listRoute(page - 1)) : null,
        paragraph(`${page} из ${lastPage}`), page < lastPage ? link('Дальше', listRoute(page + 1)) : null)));
    return;
  }

  const edit = /^admin\/edit\/([^/?]+)$/.exec(route);
  if (route !== 'admin/new' && !edit) {
    setPage('Страница не найдена', block(link('К списку книг', 'admin/books')));
    return;
  }
  const [book, publishers, genres] = await Promise.all([
    edit ? authorized(`/admin/books/${encodeURIComponent(edit[1])}`, { signal }) : null,
    request('/publishers', { signal }), request('/genres', { signal }),
  ]);
  if (signal.aborted) return;
  const fields = {};
  const rows = [];
  function field(name, label, { type = 'text', max, value = '', options } = {}) {
    const id = `admin-${name}`;
    const input = el(options ? 'select' : type === 'textarea' ? 'textarea' : 'input',
      { id, name, ...(type !== 'textarea' && !options ? { type } : {}),
        maxlength: max, 'aria-describedby': `${id}-error` });
    if (options) input.append(...options.map(({ value: option, label: text }) => el('option', { value: option }, text)));
    input.value = String(value ?? '');
    const error = el('span', { class: 'shop-error', id: `${id}-error`, hidden: true });
    fields[name] = { input, error };
    rows.push(el('div', { class: 'shop-field' }, el('label', { for: id }, label), input, error));
  }
  field('title', 'Название', { max: 300, value: book?.title });
  field('authors', 'Авторы (по одному на строку)', { type: 'textarea', max: 2010, value: book?.authors.map(({ name }) => name).join('\n') });
  field('publisherId', 'Издательство', { value: book?.publisher.id, options: [
    { value: '', label: 'Выберите издательство' }, ...publishers.items.map(({ id, name }) => ({ value: id, label: name })),
  ] });
  field('price', 'Цена, BYN', { max: 14, value: book?.price ?? '' });
  fields.price.input.setAttribute('inputmode', 'decimal');
  field('stock', 'Количество в наличии', { max: 10, value: book?.stock ?? 0 });
  fields.stock.input.setAttribute('inputmode', 'numeric');
  field('isbn', 'ISBN (необязательно)', { max: 17, value: book?.isbn });
  field('publicationYear', 'Год издания (необязательно)', { max: 4, value: book?.publicationYear });
  fields.publicationYear.input.setAttribute('inputmode', 'numeric');
  field('description', 'Описание (необязательно)', { type: 'textarea', max: 5000, value: book?.description });
  const genreChoices = genres.items.map(({ id, name }) => {
    const input = el('input', { type: 'checkbox', value: id });
    input.checked = book?.genres.some((genre) => genre.id === id) || false;
    return { input, row: el('label', { class: 'checkbox-label' }, input, name) };
  });
  const genreError = el('span', { class: 'shop-error', role: 'alert', hidden: true });
  rows.push(el('fieldset', {}, el('legend', {}, 'Жанры (необязательно)'), ...genreChoices.map(({ row }) => row), genreError));
  const preorder = el('input', { type: 'checkbox', id: 'admin-preorder' });
  preorder.checked = book?.preorderEnabled || false;
  rows.push(el('label', { class: 'checkbox-label' }, preorder, 'Разрешить предзаказ'));
  rows.push(paragraph('Предзаказ обозначает свойство каталога; оформление предзаказа в текущий сценарий не входит.', 'muted'));
  const error = inlineError();
  const form = el('form', { class: 'shop-panel shop-form admin-form', novalidate: true }, ...rows, error,
    actionRow(el('button', { type: 'submit', class: 'button button-primary' }, edit ? 'Сохранить изменения' : 'Создать книгу'),
      link('Отмена', 'admin/books')));
  function errors(messages = {}) {
    let first;
    for (const [name, { input, error: detail }] of Object.entries(fields)) {
      const message = messages[name] || Object.entries(messages).find(([key]) => key.startsWith(`${name}.`))?.[1];
      updateError(detail, message);
      input.setAttribute('aria-invalid', String(Boolean(message)));
      if (message && !first) first = input;
    }
    updateError(genreError, messages.genreIds);
    first?.focus();
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    updateError(error);
    const value = Object.fromEntries(Object.entries(fields).map(([name, { input }]) => [name, input.value.trim()]));
    const authors = value.authors.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
    const messages = {};
    if (!value.title || value.title.length > 300) messages.title = 'Введите название, не более 300 символов.';
    if (!authors.length || authors.length > 10 || authors.some((name) => name.length > 200)
      || new Set(authors.map((name) => name.toLowerCase())).size !== authors.length) messages.authors = 'Укажите от 1 до 10 разных авторов, до 200 символов каждый.';
    if (!value.publisherId) messages.publisherId = 'Выберите издательство.';
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(value.price) || Number(value.price.replace(',', '.')) > 99999999.99) messages.price = 'Введите цену от 0 до 99 999 999,99 BYN, до двух знаков после запятой.';
    if (!/^\d+$/.test(value.stock) || Number(value.stock) > 2147483647) messages.stock = 'Введите целое количество от 0 до 2 147 483 647.';
    if (value.publicationYear && (!/^\d+$/.test(value.publicationYear) || Number(value.publicationYear) < 1 || Number(value.publicationYear) > 2100)) messages.publicationYear = 'Введите год от 1 до 2100.';
    errors(messages);
    if (Object.keys(messages).length) return;
    const body = { title: value.title, authors, publisherId: value.publisherId,
      price: Number(value.price.replace(',', '.')), stock: Number(value.stock), isbn: value.isbn || null,
      publicationYear: value.publicationYear ? Number(value.publicationYear) : null,
      description: value.description || null, preorderEnabled: preorder.checked,
      genreIds: genreChoices.filter(({ input }) => input.checked).map(({ input }) => input.value) };
    action(form, async () => {
      await authorized(edit ? `/admin/books/${encodeURIComponent(edit[1])}` : '/admin/books', { method: edit ? 'PUT' : 'POST', body });
      if (form.isConnected) changed(edit ? 'Изменения книги сохранены.' : 'Книга создана.');
    }, (failure) => {
      queueMicrotask(() => errors(problemFields(failure)));
      updateError(error, failure.errors?.length ? 'Проверьте отмеченные поля.' : 'Не удалось сохранить книгу. Повторите попытку.');
    });
  });
  setPage(edit ? 'Редактирование книги' : 'Новая книга', form);
}
