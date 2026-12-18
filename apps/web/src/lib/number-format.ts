/** The one number format of the web: Spanish ("es"), which does not group 4-digit numbers (1429, 10.000). */
export const NUMBER_LOCALE = "es";

export const numberFormat = (decimals = 0) =>
  new Intl.NumberFormat(NUMBER_LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
