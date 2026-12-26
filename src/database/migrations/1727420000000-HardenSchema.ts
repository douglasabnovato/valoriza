/*
 * HardenSchema · reconstrói as tabelas no SQLite com as restrições que faltavam:
 * e-mail e tag únicos (sem diferenciar maiúsculas), senha obrigatória, datas válidas,
 * CHECK de tamanho, FKs coerentes (CASCADE/RESTRICT) e índices nas FKs de compliments.
 * O SQLite não altera restrições com ALTER TABLE, então segue o roteiro "criar, copiar, trocar".
 * Antes de criar qualquer tabela, confere os dados antigos e para se algum fosse sumir ou mudar.
 * De propósito, só apara as pontas dos textos, põe o e-mail em minúsculas e troca admin vazio por 0 (docs/DEPLOY.md).
 */
import { MigrationInterface, QueryRunner } from "typeorm";

type Linha = { id: string; valor: string | null };

/* As mesmas chaves do app (validation/schemas.ts e chaveDaTag), copiadas: a migration não pode mudar junto com ele. */
const chaveDoEmail = (email: string) => email.trim().toLowerCase();
const chaveDaTag = (name: string) => name.trim().normalize("NFC").toLocaleLowerCase("pt-BR");
const pareceEmail = (email: string) => /^[^@\s]+@[^@\s]+$/.test(email.trim());

/* Tira das pontas o mesmo que o trim() do JavaScript: sozinho, o trim do SQLite só tira espaço, e um nome só de tab passaria. */
const aparar = (coluna: string) =>
  `trim(coalesce(${coluna}, ''), char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279))`;

/* Data vazia ou que não é data. O formato também conta: o datetime() do SQLite aceita 'now' e números. */
const dataRuim = (coluna: string) => `(datetime(${coluna}) IS NULL OR ${coluna} NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*')`;

/* Os elogios que a migration copia. A conferência e a cópia usam este mesmo trecho: o que ficar de fora para tudo. */
const elogiosValidos = (tabela: string) => `
      FROM "${tabela}" c
      JOIN "users" s ON s."id" = c."user_sender"
      JOIN "users" r ON r."id" = c."user_receiver"
      JOIN "tags" t ON t."id" = c."tag_id"
      WHERE length(${aparar('c."message"')}) > 0 AND c."user_sender" <> c."user_receiver"`;

/* Ids das linhas que caem na mesma chave, um grupo por item */
function repetidos(linhas: Linha[], chave: (valor: string) => string) {
  const grupos = new Map<string, string[]>();
  for (const { id, valor } of linhas) {
    const k = chave(valor ?? "");
    grupos.set(k, [...(grupos.get(k) ?? []), id]);
  }
  return [...grupos.values()].filter((ids) => ids.length > 1);
}

/* No máximo 20 ids por tipo, para a mensagem caber no log. O total e o "e mais" contam ids. */
const MAXIMO_DE_IDS = 20;
function listar(nome: string, grupos: string[][]) {
  const total = grupos.flat().length;
  const partes: string[] = [];
  let cabem = MAXIMO_DE_IDS;
  for (const ids of grupos) {
    if (cabem <= 0) break;
    partes.push(ids.slice(0, cabem).join(" = "));
    cabem -= ids.length;
  }
  return `${nome}: ${total} (ids: ${partes.join("; ")}${total > MAXIMO_DE_IDS ? `; e mais ${total - MAXIMO_DE_IDS}` : ""})`;
}

/* Só lê. O erro vai para o log: leva contagens e ids, nunca e-mail, nome nem mensagem. */
async function conferirDadosAntigos(queryRunner: QueryRunner) {
  const ler = (tabela: string, condicao = "1", valor = "NULL"): Promise<Linha[]> =>
    queryRunner.query(`SELECT "id", ${valor} AS "valor" FROM "${tabela}" WHERE ${condicao} ORDER BY "id"`);
  const achar = async (tabela: string, condicao: string) => (await ler(tabela, condicao)).map(({ id }) => [id]);

  const emails = await ler("users", "1", '"email"');
  const comEmail = emails.filter(({ valor }) => pareceEmail(valor ?? ""));
  const semEmail = emails.filter(({ valor }) => !pareceEmail(valor ?? ""));
  const tags = await ler("tags", `length(${aparar('"name"')}) > 0`, '"name"');

  const achados: [string, string[][]][] = [
    ["e-mails repetidos", repetidos(comEmail, chaveDoEmail)],
    ["e-mails inválidos", semEmail.map(({ id }) => [id])],
    ["tags repetidas", repetidos(tags, chaveDaTag)],
    ["contas sem nome", await achar("users", `length(${aparar('"name"')}) = 0`)],
    ["contas com nome acima de 120 letras", await achar("users", `length(${aparar('"name"')}) > 120`)],
    ["contas sem senha", await achar("users", `coalesce("password", '') = ''`)],
    ["contas com data vazia ou inválida", await achar("users", `${dataRuim('"created_at"')} OR ${dataRuim('"updated_at"')}`)],
    ["tags sem nome", await achar("tags", `length(${aparar('"name"')}) = 0`)],
    ["tags com nome acima de 50 letras", await achar("tags", `length(${aparar('"name"')}) > 50`)],
    ["tags com data vazia ou inválida", await achar("tags", `${dataRuim('"created_at"')} OR ${dataRuim('"updated_at"')}`)],
    ["elogios inválidos", await achar("compliments", `rowid NOT IN (SELECT c.rowid${elogiosValidos("compliments")})`)],
    ["elogios com mais de 500 letras", await achar("compliments", `length(${aparar('"message"')}) > 500`)],
    ["elogios com data vazia ou inválida", await achar("compliments", dataRuim('"created_at"'))],
  ];
  const resumo = achados.filter(([, grupos]) => grupos.length > 0).map(([nome, grupos]) => listar(nome, grupos));
  if (resumo.length > 0) {
    throw new Error(`HardenSchema parou antes de começar, e nada mudou no banco. ${resumo.join(". ")}. Corrija essas linhas e suba de novo: docs/DEPLOY.md, "Banco antigo com dados a corrigir".`);
  }
}

export class HardenSchema1727420000000 implements MigrationInterface {
  /* Aplica o schema endurecido. Aqui nada é cortado nem trocado: o que não couber já parou na conferência. */
  public async up(queryRunner: QueryRunner): Promise<void> {
    await conferirDadosAntigos(queryRunner);

    await queryRunner.query(`
      CREATE TABLE "users_new" (
        "id" varchar PRIMARY KEY NOT NULL,
        "name" varchar NOT NULL CHECK (length("name") BETWEEN 1 AND 120),
        "email" varchar NOT NULL COLLATE NOCASE UNIQUE,
        "admin" boolean NOT NULL DEFAULT (0),
        "password" varchar NOT NULL,
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`);
    await queryRunner.query(`
      INSERT INTO "users_new" ("id", "name", "email", "admin", "password", "created_at", "updated_at")
      SELECT "id", ${aparar('"name"')}, lower(${aparar('"email"')}), coalesce("admin", 0), "password", "created_at", "updated_at"
      FROM "users"`);

    await queryRunner.query(`
      CREATE TABLE "tags_new" (
        "id" varchar PRIMARY KEY NOT NULL,
        "name" varchar NOT NULL COLLATE NOCASE UNIQUE CHECK (length("name") BETWEEN 1 AND 50),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`);
    await queryRunner.query(`
      INSERT INTO "tags_new" ("id", "name", "created_at", "updated_at")
      SELECT "id", ${aparar('"name"')}, "created_at", "updated_at"
      FROM "tags"`);

    await queryRunner.query(`CREATE TEMP TABLE "compliments_tmp" AS SELECT * FROM "compliments"`);
    await queryRunner.query(`DROP TABLE "compliments"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TABLE "tags"`);
    await queryRunner.query(`ALTER TABLE "users_new" RENAME TO "users"`);
    await queryRunner.query(`ALTER TABLE "tags_new" RENAME TO "tags"`);

    await queryRunner.query(`
      CREATE TABLE "compliments" (
        "id" varchar PRIMARY KEY NOT NULL,
        "user_sender" varchar NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
        "user_receiver" varchar NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
        "tag_id" varchar NOT NULL REFERENCES "tags" ("id") ON DELETE RESTRICT,
        "message" varchar NOT NULL CHECK (length("message") BETWEEN 1 AND 500),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        CHECK ("user_sender" <> "user_receiver")
      )`);
    await queryRunner.query(`
      INSERT INTO "compliments" ("id", "user_sender", "user_receiver", "tag_id", "message", "created_at")
      SELECT c."id", c."user_sender", c."user_receiver", c."tag_id", ${aparar('c."message"')}, c."created_at"${elogiosValidos("compliments_tmp")}`);
    await queryRunner.query(`DROP TABLE "compliments_tmp"`);
    await queryRunner.query(`CREATE INDEX "idx_compliments_receiver" ON "compliments" ("user_receiver", "created_at")`);
    await queryRunner.query(`CREATE INDEX "idx_compliments_sender" ON "compliments" ("user_sender", "created_at")`);
    await queryRunner.query(`CREATE INDEX "idx_compliments_tag" ON "compliments" ("tag_id")`);
  }

  /* A reconstrução não é reversível sem perda de restrições; restaure o backup do arquivo .sqlite se precisar. */
  public async down(): Promise<void> {
    throw new Error("HardenSchema é irreversível: restaure o backup do banco para voltar.");
  }
}
/* fim de HardenSchema */
