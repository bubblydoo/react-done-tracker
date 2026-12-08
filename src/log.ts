import { getDebugLevel } from "./debug";

export const LOG_PREFIX = "[Done Tracker]";

export const debug = (...args: unknown[]) => {
  if (getDebugLevel()) console.debug(LOG_PREFIX, ...args);
};

export const log = (...args: unknown[]) => {
  if (getDebugLevel()) console.log(LOG_PREFIX, ...args);
};

export const warn = (...args: unknown[]) => {
  if (getDebugLevel()) console.warn(LOG_PREFIX, ...args);
};

export const alwaysWarn = (...args: unknown[]) => {
  console.warn(LOG_PREFIX, ...args);
};
