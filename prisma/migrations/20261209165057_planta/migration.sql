-- CreateEnum
CREATE TYPE "PrintJobStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'ERROR');

-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED', 'NOT_APPLICABLE');

-- AlterTable
ALTER TABLE "Printer" ADD COLUMN     "fleetId" TEXT;

-- CreateTable
CREATE TABLE "PrintJob" (
    "id" SERIAL NOT NULL,
    "printerId" INTEGER NOT NULL,
    "moonrakerJobId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "status" "PrintJobStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "filename" TEXT,
    "printDurationSec" INTEGER,
    "filamentUsedMm" DOUBLE PRECISION,
    "filamentGrams" DOUBLE PRECISION,
    "material" TEXT,
    "meta" JSONB,
    "toyId" INTEGER,
    "units" INTEGER,
    "stockStatus" "StockStatus",
    "stockAddedQty" INTEGER,
    "confirmedById" INTEGER,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PrintJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrinterLiveState" (
    "fleetId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrinterLiveState_pkey" PRIMARY KEY ("fleetId")
);

-- CreateTable
CREATE TABLE "GcodeMapping" (
    "id" SERIAL NOT NULL,
    "filename" TEXT NOT NULL,
    "toyId" INTEGER NOT NULL,
    "unitsPerPlate" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GcodeMapping_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PrintJob_stockStatus_endedAt_idx" ON "PrintJob"("stockStatus", "endedAt");

-- CreateIndex
CREATE INDEX "PrintJob_printerId_startedAt_idx" ON "PrintJob"("printerId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PrintJob_printerId_moonrakerJobId_startedAt_key" ON "PrintJob"("printerId", "moonrakerJobId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "GcodeMapping_filename_key" ON "GcodeMapping"("filename");

-- CreateIndex
CREATE UNIQUE INDEX "Printer_fleetId_key" ON "Printer"("fleetId");

-- AddForeignKey
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_printerId_fkey" FOREIGN KEY ("printerId") REFERENCES "Printer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_toyId_fkey" FOREIGN KEY ("toyId") REFERENCES "Toy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrintJob" ADD CONSTRAINT "PrintJob_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GcodeMapping" ADD CONSTRAINT "GcodeMapping_toyId_fkey" FOREIGN KEY ("toyId") REFERENCES "Toy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

