import { logger } from '@/lib/logger'

export function auditLog(action: string, data: Record<string, unknown>): void {
  logger.info(action, { audit: true, ...data })
}
