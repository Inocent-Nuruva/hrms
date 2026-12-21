import queryString from 'query-string';

// Expo Router 56 reads named functions from the older CommonJS interface.
export const parse = queryString.parse;
export const stringify = queryString.stringify;
