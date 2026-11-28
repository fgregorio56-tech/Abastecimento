// Autoteste das regras da importação automática (sem banco). Rodar: npx tsx scripts/teste-importacao-automatica.ts
import assert from "node:assert/strict";
import { normalizarLinha, diferencas, acharCorrespondente } from "@/lib/importAutomaticoRegras";

const tl = normalizarLinha({ codigo: "T1", data: "2026-11-27T14:22", placa: "tci-0e37", produto: "DIESEL S-10 COMUM", servico: "Abastecimento", litros: 33.56, valorLitro: 4.469, valorTotal: 150, posto: "POSTO  SALVADOR", km: 63743, motorista: "Fulano" });
assert.equal(tl.placaTexto, "TCI0E37");
assert.equal(tl.data!.toISOString(), "2026-11-27T12:00:00.000Z"); // só o dia, como o Portal
assert.equal(tl.combustivel, "DIESEL_S10");
assert.equal(tl.origem, "EXTERNO");

// troca de óleo no Ticket Log vem com produto diesel: o serviço manda
assert.equal(normalizarLinha({ codigo: "T2", data: "2026-11-01", placa: "ABC1234", produto: "DIESEL S-10 COMUM", servico: "Oleo" }).combustivel, "LUBRIFICANTE");
assert.equal(normalizarLinha({ codigo: "T3", data: "2026-11-01", placa: "ABC1234", produto: "Arla 32", servico: "Abastecimento" }).combustivel, "ARLA");
// Sankhya: "OLEO DIESEL" é combustível; interno/externo vem do relatório
const sk = normalizarLinha({ codigo: "S1", data: "2026-11-02T07:40", placa: "MERCEDES[PJN3C25]", produto: "OLEO DIESEL S-10", origem: "INTERNO" });
assert.equal(sk.combustivel, "DIESEL_S10");
assert.equal(sk.origem, "INTERNO");
assert.equal(sk.placaTexto, "PJN3C25");

// igual (espaços/maiúsculas e diferença de centavo abaixo de 0,01 não contam)
assert.deepEqual(diferencas(tl, { ...tl, posto: "posto salvador", valorTotal: 150.004 }), []);
// diferente: registra campo, valor mantido e valor do arquivo
assert.deepEqual(diferencas(tl, { ...tl, litros: 30 }), [{ campo: "litros", valorBase: "33.56", valorArquivo: "30" }]);
assert.deepEqual(diferencas({ ...tl, km: 99999 }, tl).map((d) => d.campo), ["km"]);

// lançamento antigo (planilha/manual, sem código): mesmo veículo e dia + litros ou valor
const antigos = [
  { ...tl, litros: 10, valorTotal: 50 }, // mesmo dia, outro abastecimento
  { ...tl, km: 1 }, // litros e valor batem (km corrigido à mão): é este
];
assert.equal(acharCorrespondente(tl, antigos), 1);
assert.equal(acharCorrespondente({ ...tl, data: new Date("2026-11-28T12:00:00Z") }, antigos), -1); // outro dia
assert.equal(acharCorrespondente({ ...tl, placaTexto: "XYZ9K88" }, antigos), -1); // outro veículo
console.log("ok: regras da importação automática");
