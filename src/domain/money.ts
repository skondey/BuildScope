// Decimal-safe integer minor-unit helpers used for all monetary calculation.
export const MONEY_SCALE = 100;
export const toMinor = (value: number): number => Math.round(value * MONEY_SCALE);
export const fromMinor = (value: number): number => value / MONEY_SCALE;
export const addMoney = (...values: number[]): number => fromMinor(values.reduce((sum, value) => sum + toMinor(value), 0));
export const multiplyMoney = (amount: number, factor: number): number => fromMinor(Math.round(toMinor(amount) * factor));
export const percentOf = (amount: number, percent: number): number => multiplyMoney(amount, percent / 100);
export const roundMoney = (amount: number): number => fromMinor(toMinor(amount));
