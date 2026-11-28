// Regras puras (sem banco) da importação automática: normalizar a linha recebida e comparar com o que já existe.
import { classifyFuel } from "@/lib/import";
import { normalizePlaca } from "@/lib/placa";

/** Linha enviada pelo script do PC (já lida do relatório do Ticket Log ou do Sankhya). */
export interface LinhaRecebida {
  codigo: string; // "T<transação>" | "S<ID_ABASTECIMENTO>"
  data: string; // "AAAA-MM-DD" ou "AAAA-MM-DDTHH:mm"
  placa: string;
  motorista?: string | null;
  produto?: string | null; // texto do combustível/produto no relatório
  servico?: string | null; // Ticket Log: "Abastecimento" | "Oleo" | ...
  origem?: string | null; // Sankhya: "INTERNO" | "EXTERNO"
  litros?: number | null;
  valorLitro?: number | null;
  valorTotal?: number | null;
  posto?: string | null;
  km?: number | null;
}

export interface Abastecimento {
  placaTexto: string;
  data: Date | null;
  km: number | null;
  litros: number | null;
  valorLitro: number | null;
  valorTotal: number | null;
  posto: string | null;
  combustivel: string;
  origem: string;
  motorista: string | null;
}

export const CAMPOS_COMPARADOS = [
  "placaTexto", "data", "km", "litros", "valorLitro", "valorTotal", "posto", "combustivel", "origem", "motorista",
] as const;
type Campo = (typeof CAMPOS_COMPARADOS)[number];

const texto = (v?: string | null) => (v ?? "").trim() || null;
const numero = (v?: number | null) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function normalizarLinha(l: LinhaRecebida): Abastecimento {
  const dia = /^\d{4}-\d{2}-\d{2}/.exec(l.data ?? "")?.[0];
  // O serviço manda: no Ticket Log a troca de óleo vem com o produto "DIESEL S-10" e o serviço "Oleo".
  const naoEhAbastecimento = !!l.servico && !/abastec/i.test(l.servico);
  return {
    placaTexto: normalizePlaca(l.placa ?? ""),
    data: dia ? new Date(`${dia}T12:00:00Z`) : null, // mesmo padrão do Portal: só o dia, ao meio-dia UTC
    km: numero(l.km),
    litros: numero(l.litros),
    valorLitro: numero(l.valorLitro),
    valorTotal: numero(l.valorTotal),
    posto: texto(l.posto),
    combustivel: naoEhAbastecimento ? "LUBRIFICANTE" : classifyFuel(l.produto ?? ""),
    origem: /intern/i.test(l.origem ?? "") ? "INTERNO" : "EXTERNO",
    motorista: texto(l.motorista),
  };
}

/** Valor como texto, para comparar e para guardar no rastro. */
export function formatarCampo(campo: Campo, v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") return String(Math.round(v * 1000) / 1000);
  return campo === "placaTexto" || campo === "combustivel" || campo === "origem"
    ? String(v).trim()
    : String(v).trim().replace(/\s+/g, " ").toUpperCase();
}

function igual(campo: Campo, a: unknown, b: unknown): boolean {
  const x = formatarCampo(campo, a), y = formatarCampo(campo, b);
  if (x === y) return true;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 0.01;
  return false;
}

export interface Diferenca { campo: Campo; valorBase: string; valorArquivo: string }

/** Campos em que o arquivo novo difere do que já está no Portal (o Portal nunca é alterado por isso). */
export function diferencas(base: Abastecimento, novo: Abastecimento): Diferenca[] {
  return CAMPOS_COMPARADOS.filter((c) => !igual(c, base[c], novo[c])).map((c) => ({
    campo: c, valorBase: formatarCampo(c, base[c]), valorArquivo: formatarCampo(c, novo[c]),
  }));
}

/**
 * Lançamentos antigos (importados por planilha ou à mão, sem código de origem): acha o que corresponde à linha
 * nova pelo mesmo veículo e dia, com litros ou valor batendo. Devolve o índice do melhor candidato ou -1.
 */
export function acharCorrespondente(novo: Abastecimento, candidatos: Abastecimento[]): number {
  let melhor = -1, melhorPontos = 0;
  candidatos.forEach((c, i) => {
    if (c.placaTexto !== novo.placaTexto || formatarCampo("data", c.data) !== formatarCampo("data", novo.data)) return;
    const litros = igual("litros", c.litros, novo.litros) && novo.litros != null;
    const valor = igual("valorTotal", c.valorTotal, novo.valorTotal) && novo.valorTotal != null;
    if (!litros && !valor) return;
    const pontos = Number(litros) + Number(valor) + Number(igual("km", c.km, novo.km) && novo.km != null);
    if (pontos > melhorPontos) { melhor = i; melhorPontos = pontos; }
  });
  return melhor;
}
