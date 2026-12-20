export const deliveryOptions = [
  { value: 'courier', label: 'Курьер', fee: 5 },
  { value: 'post', label: 'Почта', fee: 4 },
  { value: 'pickup', label: 'Самовывоз', fee: 0 },
];

export const giftFee = 3;

const money = new Intl.NumberFormat('ru-BY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('ru-BY', { dateStyle: 'medium' });

export const formatMoney = (value) => `${money.format(value)} BYN`;
export const formatDate = (value) => date.format(new Date(value));

const statuses = {
  pending_payment: 'Ожидает оплаты', paid: 'Оплачен', processing: 'В обработке',
  shipped: 'Отправлен', delivered: 'Доставлен', cancelled: 'Отменён',
};

export const orderStatus = (status) => statuses[status] || status;
export const orderNumber = (order) => order.id.slice(0, 8).toUpperCase();

export const accountFields = [
  { name: 'displayName', label: 'Имя', max: 120 },
  { name: 'email', label: 'Электронная почта', max: 254 },
  { name: 'password', label: 'Пароль', max: 128 },
];

export const deliveryFields = [
  { name: 'recipientName', label: 'Имя получателя', max: 160 },
  { name: 'city', label: 'Город', max: 120 },
  { name: 'street', label: 'Улица', max: 200 },
  { name: 'house', label: 'Дом', max: 40 },
  { name: 'apartment', label: 'Квартира', max: 40, optional: true },
];

export function validateFields(fields, values, minPassword = 1) {
  const errors = {};
  for (const { name, optional, max, label } of fields) {
    const raw = values[name] || '';
    const value = name === 'password' ? raw : raw.trim();
    if (!value && !optional) errors[name] = `Заполните поле «${label}».`;
    else if (value.length > max) errors[name] = `Максимум ${max} символов.`;
    else if (name === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[name] = 'Проверьте адрес электронной почты.';
    else if (name === 'password' && value.length < minPassword) errors[name] = `Минимум ${minPassword} символов.`;
  }
  return errors;
}

export function problemMessage(error, fallback) {
  if (error.code === 'insufficient_stock') {
    const titles = (error.unavailableItems || []).map(({ title, available }) => `${title} (доступно: ${available})`);
    return titles.length ? `Недостаточно книг: ${titles.join(', ')}.` : 'Недостаточно книг в наличии.';
  }
  if (error.code === 'empty_cart') return 'Добавьте книги перед оформлением заказа.';
  if (error.code === 'email_taken') return 'Этот адрес уже зарегистрирован. Войдите в аккаунт.';
  if (error.status === 404) return 'Эта страница недоступна.';
  return error.errors?.length ? 'Проверьте отмеченные поля.' : fallback;
}

export function problemFields(error) {
  if (error.code === 'email_taken') return { email: 'Этот адрес уже зарегистрирован.' };
  return Object.fromEntries((error.errors || []).map(({ field, message }) => [field.replace(/^delivery\./, ''), message]));
}
