const vnd = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
});

/** 120000 -> 120.000 ₫ */
export const money = (amount: number): string => vnd.format(amount);
