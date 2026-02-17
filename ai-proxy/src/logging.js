const LEVELS = Object.freeze({
  error: 0,
  warn: 1,
  info: 2,
  debug: 3
});

function isEnabled(current, requested) {
  const currentLevel = LEVELS[current] ?? LEVELS.info;
  const requestedLevel = LEVELS[requested] ?? LEVELS.info;
  return requestedLevel <= currentLevel;
}

function serialize(level, event, metadata = {}) {
  return JSON.stringify({
    level,
    event,
    timestamp: new Date().toISOString(),
    ...metadata
  });
}

export function createLogger(level = "info") {
  return {
    error(event, metadata) {
      if (isEnabled(level, "error")) {
        console.error(serialize("error", event, metadata));
      }
    },
    warn(event, metadata) {
      if (isEnabled(level, "warn")) {
        console.warn(serialize("warn", event, metadata));
      }
    },
    info(event, metadata) {
      if (isEnabled(level, "info")) {
        console.info(serialize("info", event, metadata));
      }
    },
    debug(event, metadata) {
      if (isEnabled(level, "debug")) {
        console.debug(serialize("debug", event, metadata));
      }
    }
  };
}
