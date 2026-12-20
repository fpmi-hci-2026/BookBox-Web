import { request } from './api.js';
import { renderAdmin } from './admin.js';
import {
  accountFields, deliveryFields, deliveryOptions, formatDate, formatMoney, giftFee,
  orderNumber, orderStatus, problemFields, problemMessage, validateFields,
} from './shop-model.js';
import './shop.css';

const byId = (id) => document.getElementById(id);
const view = byId('shop');
const catalog = byId('catalog');
const cartLink = byId('cart-link');
const accountLink = byId('account-link');
const sessionKey = 'bookbox-session';
const protectedPages = ['cart', 'checkout', 'orders', 'order', 'account', 'admin'];
let session = readSession();
let cart;
let pendingRoute = 'account';
let sessionMessage = '';
let currentRequest;
let renderedRoute = '';
let submitting = false;
let confirmedOrderId;

function readSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey));
    return saved?.accessToken && saved.expiresAt > Date.now() ? saved : null;
  } catch {
    return null;
  }
}

function updateSession(next) {
  session = next;
  cart = undefined;
  confirmedOrderId = undefined;
  try {
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // The session remains available in memory when storage is disabled.
  }
  updateNavigation();
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value !== false && value != null) node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter((child) => child != null));
  return node;
}

const link = (label, route, type = 'outline') =>
  el('a', { href: `#${route}`, class: `button button-${type}` }, label);
const button = (label, type = 'outline') =>
  el('button', { type: 'button', class: `button button-${type}` }, label);
const block = (...children) => el('div', { class: 'shop-panel' }, ...children);
const paragraph = (label, className) => el('p', { class: className }, label);
const actionRow = (...children) => el('div', { class: 'shop-actions' }, ...children);
const heading = (label) => el('h1', { tabindex: '-1' }, label);

function setPage(title, ...children) {
  document.title = `${title} · BookBox`;
  view.replaceChildren(heading(title), ...children);
}

function navigate(route) {
  if (location.hash.slice(1) === route) render();
  else location.hash = route;
}

function updateNavigation(page = renderedRoute.split('/')[0] || 'catalog') {
  cartLink.textContent = cart?.totalQuantity ? `Корзина (${cart.totalQuantity})` : 'Корзина';
  accountLink.textContent = session ? 'Аккаунт' : 'Войти';
  accountLink.href = session ? '#account' : '#login';
  byId('admin-link').hidden = !session?.account?.roles?.includes('admin');
  for (const anchor of document.querySelectorAll('.site-nav a')) {
    if (anchor.hash.split('/')[0] === `#${page}`) anchor.setAttribute('aria-current', 'page');
    else anchor.removeAttribute('aria-current');
  }
}

function loginFor(route, expired = false) {
  pendingRoute = route;
  sessionMessage = expired ? 'Сеанс завершён. Войдите снова, чтобы продолжить.' : 'Войдите, чтобы продолжить.';
  navigate('login');
}

async function authorized(path, options = {}) {
  const active = session;
  const route = renderedRoute;
  if (!active || active.expiresAt <= Date.now()) {
    if (active) updateSession(null);
    loginFor(route, Boolean(active));
    throw new Error('Войдите, чтобы продолжить.');
  }
  try {
    const result = await request(path, { ...options, token: active.accessToken });
    if (options.signal?.aborted || session !== active) throw new DOMException('Aborted', 'AbortError');
    return result;
  } catch (error) {
    if (error.status === 401 && session === active && !options.signal?.aborted) {
      updateSession(null);
      loginFor(route, true);
    }
    throw error;
  }
}

function cacheCart(value) {
  cart = value;
  updateNavigation();
  return value;
}

function loadCartCount() {
  authorized('/me/cart').then((value) => {
    if (!cart) cacheCart(value);
  }).catch(() => {});
}

function panelError(title, error, route) {
  const retry = button('Повторить запрос', 'primary');
  retry.addEventListener('click', () => navigate(route));
  setPage(title, block(el('p', { role: 'alert' }, problemMessage(error, 'Не удалось загрузить данные.')), actionRow(retry, link('К каталогу', 'catalog'))));
}

function inlineError() {
  return el('p', { class: 'shop-error', role: 'alert', hidden: true });
}

function updateError(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

async function action(scope, run, onError) {
  if (submitting) return;
  submitting = true;
  const controls = [...scope.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)')];
  controls.forEach((control) => { control.disabled = true; });
  try {
    await run();
  } catch (error) {
    if (error.name !== 'AbortError' && scope.isConnected) onError(error);
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    submitting = false;
  }
}

function showBook(book) {
  const message = el('p', { class: 'shop-success', role: 'status' });
  const error = inlineError();
  const add = button('В корзину', 'primary');
  add.disabled = !book.stock;
  const controls = actionRow(add, link('Перейти в корзину', 'cart'), link('К каталогу', 'catalog'));
  const details = block(
    paragraph(book.authors.map(({ name }) => name).join(', '), 'muted'),
    paragraph(formatMoney(book.price), 'shop-total'),
    paragraph(book.stock ? 'В наличии' : 'Нет в наличии'),
    book.description ? paragraph(book.description) : null,
    paragraph([book.publisher.name, book.publicationYear, book.isbn].filter(Boolean).join(' · '), 'muted'),
    controls, message, error,
  );
  add.addEventListener('click', () => {
    if (!session) return loginFor(renderedRoute);
    action(details, async () => {
      updateError(error);
      message.textContent = '';
      const latest = await authorized('/me/cart');
      const quantity = (latest.items.find((item) => item.book.id === book.id)?.quantity || 0) + 1;
      if (quantity > book.stock || quantity > 99) {
        updateError(error, 'Достигнуто доступное количество экземпляров.');
        return;
      }
      cacheCart(await authorized(`/me/cart/items/${book.id}`, { method: 'PUT', body: { quantity } }));
      message.textContent = 'Книга добавлена в корзину.';
    }, (failure) => updateError(error, problemMessage(failure, 'Не удалось добавить книгу. Проверьте корзину и повторите.')));
  });

  const cover = el('div', { class: 'book-cover shop-cover' }, el('span', { class: 'cover-title', 'aria-hidden': 'true' }, book.title));
  if (book.coverUrl) {
    const img = el('img', { src: book.coverUrl, alt: `Обложка книги «${book.title}»` });
    img.addEventListener('error', () => img.remove(), { once: true });
    cover.append(img);
  }
  setPage(book.title, el('div', { class: 'book-detail' }, cover, details));
}

function renderCart(value, failure = '') {
  if (!value.items.length) {
    setPage('Корзина', block(paragraph('Корзина пуста.'), actionRow(link('Продолжить покупки', 'catalog', 'primary'))));
    return;
  }
  const error = inlineError();
  updateError(error, failure);
  const items = el('ul', { class: 'shop-list' });
  const panel = block(items, paragraph(`Итого: ${formatMoney(value.subtotal)}`, 'shop-total'), error,
    actionRow(link('Оформить заказ', 'checkout', 'primary'), link('Продолжить покупки', 'catalog')));

  for (const { book, quantity, lineTotal } of value.items) {
    const minus = button('−');
    const plus = button('+');
    const remove = button('Удалить');
    minus.setAttribute('aria-label', `Уменьшить количество «${book.title}»`);
    plus.setAttribute('aria-label', `Увеличить количество «${book.title}»`);
    remove.setAttribute('aria-label', `Удалить «${book.title}»`);
    minus.disabled = book.archived || quantity <= 1;
    plus.disabled = quantity >= Math.min(book.stock, 99);
    for (const [control, next] of [[minus, quantity - 1], [plus, quantity + 1], [remove, null]]) {
      control.addEventListener('click', () => action(panel, async () => {
        updateError(error);
        const path = `/me/cart/items/${book.id}`;
        if (next === null) await authorized(path, { method: 'DELETE' });
        const updated = cacheCart(next === null ? await authorized('/me/cart') :
          await authorized(path, { method: 'PUT', body: { quantity: next } }));
        if (panel.isConnected) {
          renderCart(updated);
          view.querySelector(`[data-book-id="${book.id}"] button:not(:disabled)`)?.focus();
        }
      }, (exception) => updateError(error, problemMessage(exception, 'Не удалось изменить корзину. Обновите её и повторите.'))));
    }
    const title = book.archived ? el('span', {}, book.title) : el('a', { href: `#book/${book.id}` }, book.title);
    items.append(el('li', { class: 'shop-row', 'data-book-id': book.id },
      el('div', {}, el('h2', {}, title), paragraph(formatMoney(lineTotal)),
        book.archived ? paragraph('Книга снята с продажи. Удалите её из корзины перед оформлением.', 'shop-error') : null),
      actionRow(minus, el('output', { 'aria-label': `Количество «${book.title}»` }, String(quantity)), plus, remove)));
  }
  setPage('Корзина', panel);
}

function formFields(definitions, mode) {
  return definitions.map(({ name, label, max, optional }) => {
    const id = `shop-${name}`;
    const type = name === 'password' ? 'password' : name === 'email' ? 'email' : 'text';
    const autocomplete = { email: 'email', password: mode === 'register' ? 'new-password' : 'current-password',
      displayName: 'name', recipientName: 'shipping name', city: 'shipping address-level2',
      street: 'shipping address-line1', house: 'off', apartment: 'off' };
    const field = el('input', { id, name, type, maxlength: max, required: !optional, autocomplete: autocomplete[name] });
    field.setAttribute('aria-describedby', `${id}-error`);
    const error = el('span', { class: 'shop-error', id: `${id}-error`, hidden: true });
    const row = el('div', { class: 'shop-field' }, el('label', { for: id }, label, optional ? ' (необязательно)' : ''), field, error);
    return { name, field, error, row };
  });
}

function setFieldErrors(fields, errors) {
  let first;
  for (const { name, field, error } of fields) {
    updateError(error, errors[name]);
    field.setAttribute('aria-invalid', String(Boolean(errors[name])));
    if (!first && errors[name]) first = field;
  }
  first?.focus();
  return Boolean(first);
}

function bindForm(form, fields, definitions, minPassword, error, submit, fallback) {
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    updateError(error);
    const values = Object.fromEntries(fields.map(({ name, field }) => [name, name === 'password' ? field.value : field.value.trim()]));
    if (setFieldErrors(fields, validateFields(definitions, values, minPassword))) return;
    action(form, () => submit(values), (failure) => {
      // Controls are enabled in the finally block before focus is restored.
      queueMicrotask(() => setFieldErrors(fields, problemFields(failure)));
      updateError(error, problemMessage(failure, fallback));
    });
  });
}

function showAuth(register) {
  const mode = register ? 'register' : 'login';
  const title = register ? 'Регистрация' : 'Вход';
  const definitions = register ? accountFields : accountFields.slice(1);
  const fields = formFields(definitions, mode);
  const error = inlineError();
  const submit = el('button', { type: 'submit', class: 'button button-primary' }, register ? 'Создать аккаунт' : 'Войти');
  const message = sessionMessage;
  sessionMessage = '';
  const form = el('form', { class: 'shop-panel shop-form', novalidate: true },
    message ? paragraph(message, 'muted') : null, ...fields.map(({ row }) => row), error,
    actionRow(submit, link(register ? 'Уже есть аккаунт' : 'Создать аккаунт', register ? 'login' : 'register')));
  setPage(title, form);
  bindForm(form, fields, definitions, register ? 8 : 1, error, async (values) => {
    const { accessToken, account, expiresIn } = await request(`/auth/${mode}`, { method: 'POST', body: values });
    if (!form.isConnected) return;
    updateSession({ accessToken, account, expiresAt: Date.now() + expiresIn * 1000 });
    const destination = pendingRoute;
    pendingRoute = 'account';
    navigate(destination);
    loadCartCount();
  }, register ? 'Не удалось зарегистрироваться. Повторите попытку.' : 'Не удалось войти. Проверьте почту и пароль.');
}

function showCheckout(value) {
  if (!value.items.length) {
    setPage('Оформление заказа', block(paragraph('Корзина пуста.'), actionRow(link('К каталогу', 'catalog', 'primary'))));
    return;
  }

  const method = el('select', { id: 'delivery-method' }, ...deliveryOptions.map(({ value, label }) => el('option', { value }, label)));
  const gift = el('input', { type: 'checkbox' });
  const summary = el('dl', { class: 'shop-summary' });
  const fields = formFields(deliveryFields, 'checkout');
  fields[0].field.value = session.account.displayName;
  const error = inlineError();
  const submit = el('button', { type: 'submit', class: 'button button-primary' }, 'Оформить заказ');
  const form = el('form', { class: 'shop-panel shop-form', novalidate: true },
    el('div', { class: 'shop-field' }, el('label', { for: method.id }, 'Способ доставки'), method),
    ...fields.map(({ row }) => row), el('label', { class: 'checkbox-label' }, gift, 'Подарочная упаковка'),
    summary, error, actionRow(submit, link('К корзине', 'cart')));
  setPage('Оформление заказа', form);

  function updateSummary() {
    const delivery = deliveryOptions.find(({ value }) => value === method.value).fee;
    const packaging = gift.checked ? giftFee : 0;
    summary.replaceChildren(...[
      ['Книги', value.subtotal], ['Доставка', delivery], ['Упаковка', packaging],
      ['Итого', value.subtotal + delivery + packaging],
    ].flatMap(([label, amount]) => [el('dt', {}, label), el('dd', {}, formatMoney(amount))]));
  }
  method.addEventListener('change', updateSummary);
  gift.addEventListener('change', updateSummary);
  updateSummary();
  bindForm(form, fields, deliveryFields, 1, error, async (values) => {
    const order = await authorized('/me/orders', {
      method: 'POST', body: { delivery: { ...values, apartment: values.apartment || null, method: method.value }, giftWrap: gift.checked },
    });
    cacheCart({ items: [], subtotal: 0, totalQuantity: 0 });
    window.dispatchEvent(new Event('bookbox:catalog-refresh'));
    if (form.isConnected) {
      confirmedOrderId = order.id;
      navigate(`order/${order.id}`);
    }
  }, 'Не удалось подтвердить заказ. Проверьте историю перед повторной отправкой.');
}

function showOrders({ items, page, pageSize, total }) {
  if (!total) {
    setPage('Мои заказы', block(paragraph('У вас пока нет заказов.'), actionRow(link('К каталогу', 'catalog', 'primary'))));
    return;
  }
  const pages = Math.ceil(total / pageSize);
  if (page > pages) return navigate(`orders/${pages}`);
  const list = el('ul', { class: 'shop-list' }, ...items.map((order) => el('li', { class: 'shop-row' },
    el('div', {}, el('h2', {}, el('a', { href: `#order/${order.id}` }, `Заказ № ${orderNumber(order)}`)),
      paragraph(`${formatDate(order.createdAt)} · ${orderStatus(order.status)}`, 'muted')),
    paragraph(formatMoney(order.total)))));
  const pager = pages > 1 ? actionRow(page > 1 ? link('Назад', `orders/${page - 1}`) : null,
    paragraph(`${page} из ${pages}`), page < pages ? link('Дальше', `orders/${page + 1}`) : null) : null;
  setPage('Мои заказы', block(list, pager));
}

function showOrder(order) {
  const confirmed = confirmedOrderId === order.id;
  const { delivery } = order;
  setPage(confirmed ? 'Заказ оформлен' : `Заказ № ${orderNumber(order)}`, block(
    confirmed ? el('h2', {}, `Заказ № ${orderNumber(order)}`) : null,
    paragraph(orderStatus(order.status), 'shop-success'),
    paragraph(`${formatDate(order.createdAt)} · ${deliveryOptions.find(({ value }) => value === delivery.method)?.label || delivery.method}`),
    paragraph([delivery.recipientName, delivery.city, delivery.street, delivery.house, delivery.apartment].filter(Boolean).join(', '), 'muted'),
    el('ul', { class: 'shop-list' }, ...order.items.map((item) => el('li', { class: 'shop-row' }, paragraph(`${item.title} × ${item.quantity}`), paragraph(formatMoney(item.lineTotal))))),
    paragraph(`Итого: ${formatMoney(order.total)}`, 'shop-total'),
    actionRow(link('К моим заказам', 'orders', 'primary'), link('К каталогу', 'catalog'))));
}

function showAccount(account) {
  const logout = button('Выйти');
  logout.addEventListener('click', () => {
    updateSession(null);
    pendingRoute = 'account';
    navigate('catalog');
  });
  setPage('Аккаунт', block(paragraph(account.displayName), paragraph(account.email, 'muted'),
    actionRow(link('Мои заказы', 'orders'), account.roles.includes('admin') ? link('Управление книгами', 'admin/books') : null, logout)));
}

async function render() {
  currentRequest?.abort();
  const controller = new AbortController();
  currentRequest = controller;
  const rawRoute = location.hash.slice(1) || 'catalog';
  const [page, id] = rawRoute.split('/');
  const changed = renderedRoute && rawRoute !== renderedRoute;
  renderedRoute = rawRoute;
  const home = page === 'catalog';
  catalog.hidden = !home;
  view.hidden = home;
  byId('search-form').hidden = !home;
  updateNavigation(page);
  if (changed) {
    window.scrollTo(0, 0);
    (home ? catalog : view).focus();
  }
  if (home) {
    document.title = 'Каталог книг · BookBox';
    return;
  }
  if (protectedPages.includes(page) && (!session || session.expiresAt <= Date.now())) {
    const expired = Boolean(session);
    if (session) updateSession(null);
    return loginFor(rawRoute, expired);
  }
  if (page === 'login' || page === 'register') return session ? navigate('account') : showAuth(page === 'register');

  if (page === 'admin') {
    setPage('Управление книгами', block(el('p', { role: 'status' }, 'Загружаем…')));
    try {
      const account = await authorized('/me', { signal: controller.signal });
      session.account = account;
      updateNavigation(page);
      if (!account.roles.includes('admin')) {
        setPage('Доступ запрещён', block(paragraph('Управление книгами доступно только администратору.'), link('К каталогу', 'catalog')));
        return;
      }
      await renderAdmin({ route: rawRoute, signal: controller.signal, authorized, setPage,
        el, paragraph, block, actionRow, link, button, action, inlineError, updateError, navigate });
    } catch (error) {
      if (!controller.signal.aborted && error.name !== 'AbortError' && renderedRoute === rawRoute) panelError('Управление книгами', error, rawRoute);
    }
    return;
  }

  const routes = {
    book: ['Карточка книги', () => request(`/books/${encodeURIComponent(id || '')}`, { signal: controller.signal }), showBook],
    cart: ['Корзина', () => authorized('/me/cart', { signal: controller.signal }).then(cacheCart), renderCart],
    checkout: ['Оформление заказа', () => authorized('/me/cart', { signal: controller.signal }).then(cacheCart), showCheckout],
    orders: ['Мои заказы', () => authorized(`/me/orders?page=${Math.max(1, Number.parseInt(id, 10) || 1)}`, { signal: controller.signal }), showOrders],
    order: ['Заказ', () => authorized(`/me/orders/${encodeURIComponent(id || '')}`, { signal: controller.signal }), showOrder],
    account: ['Аккаунт', () => authorized('/me', { signal: controller.signal }), showAccount],
  };
  if (!Object.hasOwn(routes, page) || (['book', 'order'].includes(page) && !id)) {
    return setPage('Страница не найдена', block(link('К каталогу', 'catalog')));
  }
  const [title, load, show] = routes[page];
  setPage(title, block(el('p', { role: 'status' }, 'Загружаем…')));
  try {
    const data = await load();
    if (!controller.signal.aborted) show(data);
  } catch (error) {
    if (!controller.signal.aborted && error.name !== 'AbortError' && renderedRoute === rawRoute) panelError(title, error, rawRoute);
  }
}

byId('skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  (catalog.hidden ? view : catalog).focus();
});
window.addEventListener('hashchange', render);
render();
if (session && !protectedPages.includes(renderedRoute.split('/')[0])) {
  loadCartCount();
}
