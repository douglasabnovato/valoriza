/*
 * schemas.ts · validação de entrada com zod (RN01 a RN04); falha rápido com 400.
 */
import { z, ZodSchema } from "zod";
import { AppError } from "../errors/AppError";

/* Todo campo tem mensagem também para o tipo errado ou a falta dele: sem ela, o zod responde em inglês (#41). */
const CORPO_INVALIDO = "O corpo da requisição deve ser um objeto JSON.";

/* O Express só lê o corpo com o cabeçalho certo; sem ele, ou sem corpo, a culpa não é de um campo (#51). */
const CORPO_NAO_LIDO = "Envie os dados em JSON, com o cabeçalho Content-Type: application/json.";

/* Caracteres de controle passam no zod, mas o CHECK do banco os conta como texto vazio e daria 500 (fora \n e \t) */
const semControle = (texto: string) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(texto);
const TEXTO_COM_CONTROLE = "O texto tem caracteres que não são aceitos.";

/* Espaço de largura zero e semelhantes não são controle nem saem no trim: um texto só com eles aparece em branco.
   Basta um caractere visível, porque alguns emojis usam os invisíveis para juntar as partes */
const temVisivel = (texto: string) => /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/u.test(texto);

/* A API já devolve a tag com "#" na frente: o que vier digitado sai antes de gravar ("C#" continua inteiro) */
export const semCerquilha = (nome: string) => nome.replace(/^[#\s]+/, "");

export const createUserSchema = z.object({
  name: z.string("Informe o nome.").trim().min(1, "Informe o nome.").max(120, "Nome com no máximo 120 caracteres.").refine(semControle, TEXTO_COM_CONTROLE).refine(temVisivel, "Informe o nome."),
  email: z.string("Informe um e-mail válido.").trim().toLowerCase().email("Informe um e-mail válido.").max(254, "E-mail com no máximo 254 caracteres."),
  password: z.string("Informe a senha.").min(8, "A senha precisa de pelo menos 8 caracteres.").max(72, "A senha pode ter no máximo 72 caracteres.")
    /* O bcrypt só usa os primeiros 72 bytes, e cada letra com acento ocupa 2 */
    .refine((senha) => Buffer.byteLength(senha) <= 72, "A senha é longa demais: cada letra com acento conta como 2, até 72."),
}, { error: CORPO_INVALIDO });

export const loginSchema = z.object({
  email: z.string("Informe um e-mail válido.").trim().toLowerCase().email("Informe um e-mail válido."),
  password: z.string("Informe a senha.").min(1, "Informe a senha."),
}, { error: CORPO_INVALIDO });

export const createTagSchema = z.object({
  name: z.string("Informe o nome da tag.").trim().overwrite(semCerquilha).min(1, "Informe o nome da tag.").max(50, "Tag com no máximo 50 caracteres.").refine(semControle, TEXTO_COM_CONTROLE).refine(temVisivel, "Informe o nome da tag."),
}, { error: CORPO_INVALIDO });

export const createComplimentSchema = z.object({
  tag_id: z.string("Informe o tag_id.").uuid("tag_id inválido."),
  user_receiver: z.string("Informe o user_receiver.").uuid("user_receiver inválido."),
  message: z.string("Escreva a mensagem do elogio.").trim().min(1, "Escreva a mensagem do elogio.").max(500, "Mensagem com no máximo 500 caracteres.").refine(semControle, TEXTO_COM_CONTROLE).refine(temVisivel, "Escreva a mensagem do elogio."),
}, { error: CORPO_INVALIDO });

/* Paginação das listagens (RN05): page a partir de 1; limit de 1 a 100, padrão 20. */
export const paginationSchema = z.object({
  page: z.coerce.number({ error: "page deve ser um número." }).int("page deve ser um número inteiro.").min(1, "page deve ser 1 ou maior.").default(1),
  limit: z.coerce.number({ error: "limit deve ser um número." }).int("limit deve ser um número inteiro.").min(1, "limit deve ficar entre 1 e 100.").max(100, "limit deve ficar entre 1 e 100.").default(20),
});

/* Valida o corpo e devolve os dados tipados, ou lança AppError 400 com a primeira mensagem. */
export function parse<T>(schema: ZodSchema<T>, body: unknown): T {
  if (body === undefined) throw new AppError(CORPO_NAO_LIDO, 400);
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AppError(result.error.issues[0]?.message ?? "Dados inválidos.", 400);
  }
  return result.data;
}
/* fim de schemas.ts */
