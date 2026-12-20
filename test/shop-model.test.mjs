import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountFields,
  deliveryFields,
  deliveryOptions,
  formatDate,
  formatMoney,
  giftFee,
  orderNumber,
  orderStatus,
  problemFields,
  problemMessage,
  validateFields,
} from '../src/shop-model.js';

test('справочник доставки и стоимость упаковки заданы константами', () => {
  assert.deepEqual(deliveryOptions, [
    { value: 'courier', label: 'Курьер', fee: 5 },
    { value: 'post', label: 'Почта', fee: 4 },
    { value: 'pickup', label: 'Самовывоз', fee: 0 },
  ]);
  assert.equal(giftFee, 3);
});

test('formatMoney форматирует сумму в BYN с двумя знаками', () => {
  assert.equal(formatMoney(0), '0,00 BYN');
  assert.equal(formatMoney(24.9), '24,90 BYN');
  assert.equal(formatMoney(38), '38,00 BYN');
  assert.match(formatMoney(1234.5), /^1\s234,50 BYN$/);
});

test('formatDate форматирует дату в локали ru-BY', () => {
  const value = formatDate('2026-03-15T10:20:30.000Z');
  assert.match(value, /2026/);
  assert.match(value, /15/);
  assert.ok(!value.includes('Invalid'));
});

test('orderStatus переводит все статусы и возвращает неизвестный как есть', () => {
  assert.equal(orderStatus('pending_payment'), 'Ожидает оплаты');
  assert.equal(orderStatus('paid'), 'Оплачен');
  assert.equal(orderStatus('processing'), 'В обработке');
  assert.equal(orderStatus('shipped'), 'Отправлен');
  assert.equal(orderStatus('delivered'), 'Доставлен');
  assert.equal(orderStatus('cancelled'), 'Отменён');
  assert.equal(orderStatus('custom'), 'custom');
});

test('orderNumber берёт первые 8 символов идентификатора в верхнем регистре', () => {
  assert.equal(orderNumber({ id: 'abcdef12-3456-7890-abcd-ef1234567890' }), 'ABCDEF12');
  assert.equal(orderNumber({ id: '12345678' }), '12345678');
});

test('validateFields требует обязательные поля и сообщает их названия', () => {
  const errors = validateFields(accountFields, { displayName: '', email: '', password: '' }, 8);
  assert.deepEqual(errors, {
    displayName: 'Заполните поле «Имя».',
    email: 'Заполните поле «Электронная почта».',
    password: 'Заполните поле «Пароль».',
  });
});

test('validateFields не требует необязательную квартиру', () => {
  const values = { recipientName: 'Анна', city: 'Минск', street: 'Книжная', house: '12', apartment: '' };
  assert.deepEqual(validateFields(deliveryFields, values), {});
});

test('validateFields обрезает пробелы у текстовых полей, но не у пароля', () => {
  const values = { displayName: '  Анна  ', email: '  USER@Example.Test  ', password: '  password  ' };
  const errors = validateFields(accountFields, values, 8);
  assert.deepEqual(errors, {});
  assert.ok(values.password.length > 8);
});

test('validateFields проверяет формат email', () => {
  for (const email of ['not-an-email', 'user@', 'user@example', 'user @example.test', 'user@example.test ']) {
    const errors = validateFields(accountFields, { displayName: 'Анна', email, password: 'strong-pass' }, 8);
    if (email.trim() === 'user@example.test') assert.deepEqual(errors, {});
    else assert.equal(errors.email, 'Проверьте адрес электронной почты.', email);
  }
  const valid = validateFields(accountFields, { displayName: 'Анна', email: 'user@example.test', password: 'strong-pass' }, 8);
  assert.deepEqual(valid, {});
});

test('validateFields проверяет минимальную длину пароля для входа и регистрации', () => {
  assert.deepEqual(validateFields(accountFields.slice(1), { email: 'a@b.co', password: 'x' }, 1), {});
  const register = validateFields(accountFields, { displayName: 'Анна', email: 'a@b.co', password: '1234567' }, 8);
  assert.equal(register.password, 'Минимум 8 символов.');
  const login = validateFields(accountFields.slice(1), { email: 'a@b.co', password: '1' }, 1);
  assert.deepEqual(login, {});
});

test('validateFields проверяет максимальную длину и граничные значения', () => {
  const exact = validateFields(accountFields, {
    displayName: 'я'.repeat(120),
    email: `${'a'.repeat(249)}@b.co`,
    password: 'p'.repeat(128),
  }, 8);
  assert.deepEqual(exact, {});
  const tooLong = validateFields(accountFields, {
    displayName: 'я'.repeat(121),
    email: `${'a'.repeat(250)}@b.co`,
    password: 'p'.repeat(129),
  }, 8);
  assert.deepEqual(tooLong, {
    displayName: 'Максимум 120 символов.',
    email: 'Максимум 254 символов.',
    password: 'Максимум 128 символов.',
  });
});

test('validateFields проверяет границу ровно 8 символов для пароля', () => {
  assert.deepEqual(validateFields(accountFields, { displayName: 'Анна', email: 'a@b.co', password: '12345678' }, 8), {});
  const tooShort = validateFields(accountFields, { displayName: 'Анна', email: 'a@b.co', password: '1234567' }, 8);
  assert.equal(tooShort.password, 'Минимум 8 символов.');
});

test('problemMessage объясняет нехватку остатка, пустую корзину, занятый email и 404', () => {
  assert.equal(problemMessage({ code: 'insufficient_stock', unavailableItems: [{ title: 'Дюна', available: 0 }] }, 'fallback'),
    'Недостаточно книг: Дюна (доступно: 0).');
  assert.equal(problemMessage({ code: 'insufficient_stock', unavailableItems: [{ title: 'Дюна', available: 0 }, { title: '1984', available: 2 }] }, 'fallback'),
    'Недостаточно книг: Дюна (доступно: 0), 1984 (доступно: 2).');
  assert.equal(problemMessage({ code: 'insufficient_stock' }, 'fallback'), 'Недостаточно книг в наличии.');
  assert.equal(problemMessage({ code: 'empty_cart' }, 'fallback'), 'Добавьте книги перед оформлением заказа.');
  assert.equal(problemMessage({ code: 'email_taken' }, 'fallback'), 'Этот адрес уже зарегистрирован. Войдите в аккаунт.');
  assert.equal(problemMessage({ status: 404 }, 'fallback'), 'Эта страница недоступна.');
});

test('problemMessage использует errors, fallback и игнорирует пустой errors', () => {
  assert.equal(problemMessage({ errors: [{ field: 'city', message: 'x' }] }, 'fallback'), 'Проверьте отмеченные поля.');
  assert.equal(problemMessage({ errors: [] }, 'fallback'), 'fallback');
  assert.equal(problemMessage({ code: 'unknown' }, 'fallback'), 'fallback');
  assert.equal(problemMessage({ code: 'insufficient_stock', unavailableItems: [] }, 'fallback'), 'Недостаточно книг в наличии.');
});

test('problemFields переносит ошибки полей и email_taken в форму', () => {
  assert.deepEqual(problemFields({ code: 'email_taken' }), { email: 'Этот адрес уже зарегистрирован.' });
  assert.deepEqual(problemFields({
    errors: [
      { field: 'delivery.city', message: 'Заполните поле «Город».' },
      { field: 'displayName', message: 'Заполните поле «Имя».' },
    ],
  }), {
    city: 'Заполните поле «Город».',
    displayName: 'Заполните поле «Имя».',
  });
  assert.deepEqual(problemFields({}), {});
});
