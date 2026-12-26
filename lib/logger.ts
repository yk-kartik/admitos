type LogContext = Record<string, unknown>;

function safeError(error: unknown) {
  if (error instanceof Error) return { name: error.name, message: error.message.slice(0, 500) };
  return { message: typeof error === "string" ? error.slice(0, 500) : "unknown error" };
}

function write(level: "debug" | "info" | "warn" | "error", event: string, context: LogContext = {}) {
  const line = JSON.stringify({ timestamp: new Date().toISOString(), level, service: "admitos", event, ...context });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (level === "debug") console.debug(line);
  else console.info(line);
}

export const logger = {
  debug: (event: string, context?: LogContext) => write("debug", event, context),
  info: (event: string, context?: LogContext) => write("info", event, context),
  warn: (event: string, context?: LogContext) => write("warn", event, context),
  error: (event: string, error?: unknown, context: LogContext = {}) =>
    write("error", event, { ...context, ...(error === undefined ? {} : { error: safeError(error) }) }),
};
