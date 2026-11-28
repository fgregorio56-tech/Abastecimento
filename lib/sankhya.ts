import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";

/**
 * Busca os abastecimentos do painel "Acompanhamento Abastecimentos" do Sankhya
 * (gadget 135) e guarda o XLS do dia no banco.
 *
 * Variáveis de ambiente (cadastradas na Vercel, nunca no código):
 *   SANKHYA_URL      ex.: http://ultragestao2.nuvemdatacom.com.br:10079
 *   SANKHYA_USUARIO  usuário do Sankhya (de preferência um usuário de serviço)
 *   SANKHYA_SENHA    senha desse usuário
 */

const GADGET = { NUGADGET: "135", LEVEL: "021", STATUS: "'I', 'N'" };

// Ordem e tipo das colunas, como vêm no painel.
const CAMPOS: { nome: string; tipo: "I" | "S" | "D" | "F" }[] = [
  { nome: "ID_ABASTECIMENTO", tipo: "I" },
  { nome: "TIPO_INTERNO_OU_EXTERNO", tipo: "S" },
  { nome: "NRO_REQ", tipo: "I" },
  { nome: "EMPRESA", tipo: "S" },
  { nome: "MOTORISTA", tipo: "S" },
  { nome: "VEICULO", tipo: "S" },
  { nome: "INICIO_ABASTECIMENTO", tipo: "D" },
  { nome: "FINAL_ABASTECIMENTO", tipo: "D" },
  { nome: "TEMPO_EXECUCAO_MINUTOS", tipo: "I" },
  { nome: "KM_VEICULO", tipo: "I" },
  { nome: "COD_PARCEIRO_POSTO", tipo: "I" },
  { nome: "PARCEIRO_POSTO", tipo: "S" },
  { nome: "DESCRPROD", tipo: "S" },
  { nome: "QTDLITRO", tipo: "F" },
  { nome: "VLRUNIT", tipo: "F" },
  { nome: "VLRTOTAL", tipo: "F" },
  { nome: "TQ_CHEIO", tipo: "S" },
];

/** Data de hoje em Brasília, "AAAA-MM-DD". */
export function hojeBrasilia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
}

function paraBR(dia: string) {
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

function xmlEscape(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function xmlDecode(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");
}

function config() {
  const url = process.env.SANKHYA_URL?.replace(/\/+$/, "");
  const usuario = process.env.SANKHYA_USUARIO;
  const senha = process.env.SANKHYA_SENHA;
  if (!url || !usuario || !senha) {
    throw new Error("Faltam as variáveis SANKHYA_URL, SANKHYA_USUARIO e SANKHYA_SENHA na Vercel.");
  }
  return { url, usuario, senha };
}

/** Lê a mensagem de erro do Sankhya (vem em base64 quando status="0"). */
function erroSankhya(xml: string): string | null {
  const status = xml.match(/<serviceResponse[^>]*\sstatus="(\d)"/)?.[1];
  if (status === "1") return null;
  const msg = xml.match(/<statusMessage>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/statusMessage>/)?.[1]?.trim();
  if (!msg) return `Sankhya respondeu com status ${status ?? "desconhecido"}.`;
  try {
    return Buffer.from(msg, "base64").toString("utf8") || msg;
  } catch {
    return msg;
  }
}

async function chamar(url: string, servico: string, corpo: string, sessao?: string) {
  const qs = new URLSearchParams({ serviceName: servico });
  if (sessao) qs.set("mgeSession", sessao);
  const res = await fetch(`${url}/mge/service.sbr?${qs}`, {
    method: "POST",
    headers: {
      "Content-Type": "text/xml;charset=UTF-8",
      ...(sessao ? { Cookie: `JSESSIONID=${sessao}` } : {}),
    },
    body: `<serviceRequest serviceName="${servico}"><requestBody>${corpo}</requestBody></serviceRequest>`,
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`Sankhya ${servico}: HTTP ${res.status}.`);
  const erro = erroSankhya(texto);
  if (erro) throw new Error(`Sankhya ${servico}: ${erro}`);
  return texto;
}

export type LinhaSankhya = Record<string, string | number | Date | null>;

/** Faz login, lê o painel no período e sai. */
export async function buscarAbastecimentosSankhya(diaIni: string, diaFim: string): Promise<LinhaSankhya[]> {
  const { url, usuario, senha } = config();

  const login = await chamar(
    url,
    "MobileLoginSP.login",
    `<NOMUSU>${xmlEscape(usuario)}</NOMUSU><INTERNO>${xmlEscape(senha)}</INTERNO><KEEPCONNECTED>N</KEEPCONNECTED>`,
  );
  const sessao = login.match(/<jsessionid>\s*([^<\s]+)\s*<\/jsessionid>/i)?.[1];
  if (!sessao) throw new Error("Login no Sankhya não devolveu a sessão.");

  try {
    const corpo =
      `<parameters NUGADGET="${GADGET.NUGADGET}" LEVEL-ID="${GADGET.LEVEL}" LEVEL-PATH="${GADGET.LEVEL}" ` +
      `REPLACE-TAG="true" DATE-UTC="true" APPMODE="false" EVOCARD="false"><prompt-parameters>` +
      `<parameter id="PERIODO.INI">${paraBR(diaIni)}</parameter>` +
      `<parameter id="PERIODO.FIN">${paraBR(diaFim)}</parameter>` +
      `<parameter id="IDABT"/><parameter id="CODEMP"/><parameter id="VEICULO"/>` +
      `<parameter id="MOTORISTA"/><parameter id="POSTO"/>` +
      `<parameter id="STATUS">${xmlEscape(GADGET.STATUS)}</parameter>` +
      `</prompt-parameters><onclick-parameters/></parameters><clientEventList/>`;
    const xml = await chamar(url, "DynaGadgetBuilderSP.resolveGadgetLevel", corpo, sessao);
    return lerLinhas(xml);
  } finally {
    await chamar(url, "MobileLoginSP.logout", "", sessao).catch(() => undefined);
  }
}

export function lerLinhas(xml: string): LinhaSankhya[] {
  const linhas: LinhaSankhya[] = [];
  for (const [, conteudo] of xml.matchAll(/<row>([\s\S]*?)<\/row>/g)) {
    const linha: LinhaSankhya = {};
    for (const campo of CAMPOS) {
      const m = conteudo.match(new RegExp(`<${campo.nome}(?:\\s*/>|>([\\s\\S]*?)</${campo.nome}>)`));
      const bruto = m?.[1] !== undefined ? xmlDecode(m[1]).trim() : "";
      linha[campo.nome] = converter(bruto, campo.tipo);
    }
    linhas.push(linha);
  }
  return linhas;
}

function converter(v: string, tipo: "I" | "S" | "D" | "F"): string | number | Date | null {
  if (v === "") return null;
  if (tipo === "I" || tipo === "F") {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : v;
  }
  if (tipo === "D") {
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?/);
    // Guardado como horário "de parede" para o Excel mostrar igual ao Sankhya.
    if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)));
    return v;
  }
  return v;
}

export function montarXls(linhas: LinhaSankhya[]): Buffer {
  const ws = XLSX.utils.json_to_sheet(linhas, {
    header: CAMPOS.map((c) => c.nome),
    cellDates: true,
    dateNF: "dd/mm/yyyy hh:mm:ss",
  });
  ws["!cols"] = CAMPOS.map((c) => ({ wch: c.tipo === "D" ? 19 : c.tipo === "S" ? 28 : 12 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Abastecimentos");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Busca o dia no Sankhya e grava/atualiza o arquivo do dia. */
export async function exportarDiaSankhya(dia = hojeBrasilia()) {
  try {
    const linhas = await buscarAbastecimentosSankhya(dia, dia);
    const arquivo = montarXls(linhas);
    await prisma.sankhyaExport.upsert({
      where: { dia },
      create: { dia, arquivo, linhas: linhas.length, execucoes: 1 },
      update: { arquivo, linhas: linhas.length, execucoes: { increment: 1 }, ultimoErro: null },
    });
    return { ok: true as const, dia, linhas: linhas.length };
  } catch (e) {
    const causa = e instanceof Error && e.cause ? ` (${(e.cause as { code?: string; message?: string }).code ?? ""} ${(e.cause as { message?: string }).message ?? ""})` : "";
    const erro = (e instanceof Error ? e.message : String(e)) + causa;
    // Registra a falha sem apagar o último arquivo bom do dia.
    await prisma.sankhyaExport
      .upsert({
        where: { dia },
        create: { dia, arquivo: montarXls([]), linhas: 0, ultimoErro: erro },
        update: { ultimoErro: erro },
      })
      .catch(() => undefined);
    return { ok: false as const, dia, erro };
  }
}
