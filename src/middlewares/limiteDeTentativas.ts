/*
 * limiteDeTentativas.ts · limite por janela de tempo, em memória (uma instância; zera quando a API reinicia).
 * Conta o pedido na chegada e devolve a contagem se a resposta não for do tipo contado: assim,
 * pedidos ao mesmo tempo não passam do limite, e quem acerta a senha não gasta tentativa.
 */
import { Request, Response, NextFunction } from "express";

interface IOpcoes {
  max: number;
  janelaMs: number;
  chave: (request: Request) => string;
  conta: (status: number) => boolean;
  agora?: () => number;
}

export function limiteDeTentativas({ max, janelaMs, chave, conta, agora = Date.now }: IOpcoes) {
  const janelas = new Map<string, { total: number; fim: number }>();
  return (request: Request, response: Response, next: NextFunction) => {
    const instante = agora();
    /* Limpa as janelas vencidas, para o mapa não crescer sem fim */
    for (const [k, j] of janelas) if (j.fim <= instante) janelas.delete(k);
    const id = chave(request);
    const janela = janelas.get(id) ?? { total: 0, fim: instante + janelaMs };
    if (janela.total >= max) {
      response.set("Retry-After", String(Math.ceil((janela.fim - instante) / 1000)));
      return response.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos e tente de novo." });
    }
    janela.total += 1;
    janelas.set(id, janela);
    response.on("finish", () => {
      if (!conta(response.statusCode)) janela.total -= 1;
    });
    return next();
  };
}
/* fim de limiteDeTentativas.ts */
