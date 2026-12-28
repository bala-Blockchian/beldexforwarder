-- CreateTable
CREATE TABLE "forwards" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,
    "inbound_hash" TEXT NOT NULL,
    "outbound_hash" TEXT,
    "amount" DECIMAL(36,0) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forwards_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "forwards_inbound_hash_key" ON "forwards"("inbound_hash");
