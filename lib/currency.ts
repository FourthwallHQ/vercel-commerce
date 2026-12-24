import { notFound } from 'next/navigation';

// The `currency` values in the Storefront API reference:
// https://docs.fourthwall.com/api-reference/storefront/collections/get-collection-products
const CURRENCY = /^(USD|EUR|CAD|GBP|AUD|NZD|SEK|NOK|DKK|PLN|INR|JPY|MYR|SGD|MXN|BRL|CHF)$/i;

// `/about` and `/wp-login.php` match the `[currency]` route too. Check the address before
// asking the API for anything in that currency, so that they get a 404.
export function currencyOrNotFound(segment: string): string {
  return CURRENCY.test(segment) ? segment.toUpperCase() : notFound();
}
