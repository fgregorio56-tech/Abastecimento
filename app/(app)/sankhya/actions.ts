"use server";

import { revalidatePath } from "next/cache";
import { requireModule } from "@/lib/session";
import { exportarDiaSankhya } from "@/lib/sankhya";
import { logActivity } from "@/lib/activityLog";

export interface BuscaState {
  ok?: boolean;
  mensagem?: string;
}

export async function buscarAgora(_prev: BuscaState, _formData: FormData): Promise<BuscaState> {
  const user = await requireModule("ABASTECIMENTO", "EDITOR");
  const r = await exportarDiaSankhya();
  revalidatePath("/sankhya");
  if (!r.ok) return { ok: false, mensagem: r.erro };
  await logActivity("IMPORTACAO", `Busca manual no Sankhya (${r.dia}): ${r.linhas} abastecimento(s).`, user.id);
  return { ok: true, mensagem: `${r.linhas} abastecimento(s) de hoje no arquivo.` };
}
