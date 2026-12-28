/*
 * app.ts · monta o Express 5: segurança (helmet, CORS), JSON limitado, rotas e tratamento de erros.
 * O Express 5 leva ao tratador de erros a rejeição de um controller async (sem o express-async-errors).
 */
import "reflect-metadata";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import { router } from "./routes";
import { AppError } from "./errors/AppError";
import { config } from "./config";

/* Erros 4xx do body-parser: a mensagem dele vem em inglês, então a resposta usa a daqui, pelo tipo do erro. */
const ERROS_DO_CORPO: Record<string, string> = {
  "entity.parse.failed": "JSON inválido no corpo da requisição.",
  "entity.too.large": "Corpo da requisição grande demais (máximo de 10 kB).",
  "charset.unsupported": "Charset não aceito no corpo da requisição. Use UTF-8.",
  "encoding.unsupported": "Compressão não aceita no corpo da requisição. Use gzip, deflate ou br, ou envie sem compressão.",
};

/* Cria a aplicação (a conexão com o banco é aberta antes, em server.ts ou nos testes). */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  /* No Render há um intermediário na frente: sem isto, todos teriam o mesmo endereço no limite de tentativas */
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "10kb" }));

  app.get("/health", (request, response) => response.json({ status: "ok" }));
  app.use(router);

  app.use((request: Request, response: Response) => {
    response.status(404).json({ error: "Rota não encontrada." });
  });

  app.use((err: Error & { type?: string; status?: number }, request: Request, response: Response, next: NextFunction) => {
    if (err instanceof AppError) {
      return response.status(err.status).json({ error: err.message });
    }
    if (err.status && err.status >= 400 && err.status < 500) {
      const mensagem = ERROS_DO_CORPO[err.type ?? ""] ?? "Requisição inválida. Confira o corpo e os cabeçalhos.";
      return response.status(err.status).json({ error: mensagem });
    }
    console.error(err);
    return response.status(500).json({ error: "Erro interno. Tente novamente em instantes." });
  });

  return app;
}
/* fim de app.ts */
