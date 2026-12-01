/**
 * Tipo e valor inicial compartilhados pelas Server Actions.
 *
 * Precisa ficar fora de `app/actions.ts`: um arquivo com a diretiva
 * "use server" só pode exportar funções assíncronas, então constantes
 * exportadas de lá quebram em tempo de execução.
 */

export type ActionState = {
  ok: boolean;
  message: string;
  token?: string;
  details?: string[];
};

export const EMPTY_STATE: ActionState = { ok: false, message: "" };
