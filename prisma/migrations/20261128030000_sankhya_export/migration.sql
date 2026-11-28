-- CreateTable
CREATE TABLE "SankhyaExport" (
    "id" TEXT NOT NULL,
    "dia" TEXT NOT NULL,
    "arquivo" BYTEA NOT NULL,
    "linhas" INTEGER NOT NULL DEFAULT 0,
    "execucoes" INTEGER NOT NULL DEFAULT 0,
    "ultimoErro" TEXT,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SankhyaExport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SankhyaExport_dia_key" ON "SankhyaExport"("dia");
