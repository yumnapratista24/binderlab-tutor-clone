import pino from 'pino'

const base = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  base: undefined,
  timestamp: pino.stdTimeFunctions.isoTime
})

export interface Logger {
  info(message: string, fields?: object): void
  warn(message: string, fields?: object): void
  error(message: string, fields?: object): void
  debug(message: string, fields?: object): void
  with(fields: object): Logger
}

function wrap(target: pino.Logger): Logger {
  return {
    info: (message, fields) => target.info(fields ?? {}, message),
    warn: (message, fields) => target.warn(fields ?? {}, message),
    error: (message, fields) => target.error(fields ?? {}, message),
    debug: (message, fields) => target.debug(fields ?? {}, message),
    with: (fields) => wrap(target.child(fields))
  }
}

export const logger: Logger = wrap(base)

export function createLogger(fields: object): Logger {
  return logger.with(fields)
}

export function errorFields(error: unknown): { error: string; stack?: string } {
  if (error instanceof Error) return { error: error.message, stack: error.stack }
  return { error: String(error) }
}
