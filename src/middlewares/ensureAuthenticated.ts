/*
 * ensureAuthenticated · exige "Authorization: Bearer <jwt>" válido e assinado com o segredo do ambiente.
 */
import { Request, Response, NextFunction } from "express";
import { verify } from "jsonwebtoken";
import { config } from "../config";
import { UsersRepositories } from "../repositories/UsersRepositories";

interface IPayload {
  sub: string;
}

/*
 * Coloca o id do usuário em request.user_id ou responde 401. O usuário precisa existir: no plano gratuito
 * o banco volta vazio a cada reinício, e um token antigo ainda teria a assinatura válida.
 */
export async function ensureAuthenticated(request: Request, response: Response, next: NextFunction) {
  const [scheme, token] = (request.headers.authorization ?? "").split(" ");
  if (scheme.toLowerCase() !== "bearer" || !token) {
    return response.status(401).json({ error: "Faça login para continuar." });
  }
  let sub: string;
  try {
    ({ sub } = verify(token, config.jwtSecret, { algorithms: ["HS256"] }) as IPayload);
  } catch {
    return response.status(401).json({ error: "Sessão inválida ou expirada. Faça login de novo." });
  }
  /* Fora do try: falha do banco é 500, não sessão inválida */
  if (!sub || !(await UsersRepositories().existsBy({ id: sub }))) {
    return response.status(401).json({ error: "Usuário não encontrado. Faça login de novo." });
  }
  request.user_id = sub;
  return next();
}
/* fim de ensureAuthenticated */
