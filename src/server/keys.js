// Every Forge storage key is built here. No key carries an account id, name or email address.
export const tzKey = (projectKey) => `tz:${projectKey}`;
export const indexKey = (projectKey) => `index:${projectKey}`;
export const docsKey = (issueKey) => `docs:${issueKey}`;
export const RULES_KEY = 'ecfr-v4';
// Versions up to 2.2.0 kept the time zone against the account. Only ever deleted, never written.
export const oldTzKey = (accountId) => `tz:${accountId}`;
