"use client";

import { useActionState } from "react";
import { buscarAgora, type BuscaState } from "./actions";

export function BuscarAgora() {
  const [state, action, pending] = useActionState<BuscaState, FormData>(buscarAgora, {});
  return (
    <form action={action} className="flex flex-col items-start gap-2">
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "Buscando no Sankhya..." : "Buscar agora"}
      </button>
      {state.mensagem && (
        <p className={`text-sm ${state.ok ? "text-emerald-700" : "text-red-700"}`}>{state.mensagem}</p>
      )}
    </form>
  );
}
