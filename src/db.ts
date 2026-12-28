import { PrismaClient, type Prisma } from "@prisma/client"

export const prisma = new PrismaClient()

export type ForwardCreate = {
  timestamp: Date
  inboundHash: string
  outboundHash: string | null
  amount: Prisma.Decimal | string | number | bigint
}

// check if the tx hash is already present
export async function hasInboundHash(inboundHash: string): Promise<boolean> {
  const row = await prisma.forward.findUnique({
    where: { inboundHash },
    select: { id: true },
  })

  return row !== null
}

export async function insertForward(row: ForwardCreate): Promise<void> {
  await prisma.forward.create({
    data: {
      timestamp: row.timestamp,
      inboundHash: row.inboundHash,
      outboundHash: row.outboundHash,
      amount: row.amount.toString(),
    },
  })
}

// done
export async function insertBacklog(
  rows: Array<{
    timestamp: Date
    inboundHash: string
    amount: string
  }>,
): Promise<number> {
  if (rows.length === 0) return 0

  const result = await prisma.forward.createMany({
    data: rows.map((row) => ({
      timestamp: row.timestamp,
      inboundHash: row.inboundHash,
      outboundHash: null, //set the outbound to be null
      amount: row.amount,
    })),
    skipDuplicates: true, //great
  })
  return result.count
}
