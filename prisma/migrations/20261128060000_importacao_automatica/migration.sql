-- AlterTable
ALTER TABLE "FuelRecord" ADD COLUMN "codigoExterno" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FuelRecord_codigoExterno_key" ON "FuelRecord"("codigoExterno");

-- CreateTable
CREATE TABLE "ImportDivergencia" (
    "id" TEXT NOT NULL,
    "fuelRecordId" TEXT NOT NULL,
    "codigoExterno" TEXT NOT NULL,
    "campo" TEXT NOT NULL,
    "valorBase" TEXT NOT NULL DEFAULT '',
    "valorArquivo" TEXT NOT NULL DEFAULT '',
    "arquivo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportDivergencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportDivergencia_codigoExterno_campo_valorArquivo_key" ON "ImportDivergencia"("codigoExterno", "campo", "valorArquivo");

-- CreateIndex
CREATE INDEX "ImportDivergencia_createdAt_idx" ON "ImportDivergencia"("createdAt");

-- AddForeignKey
ALTER TABLE "ImportDivergencia" ADD CONSTRAINT "ImportDivergencia_fuelRecordId_fkey" FOREIGN KEY ("fuelRecordId") REFERENCES "FuelRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
