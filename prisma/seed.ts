import { prisma } from '../server/lib/prisma'
import { ensureSeeded } from '../server/services/seed'

async function main() {
  const seeded = await ensureSeeded()
  console.log(`seeded bot=${seeded.botId} profile=${seeded.profileId}`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
