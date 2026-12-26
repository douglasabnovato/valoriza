/*
 * HardenSchema · reconstrói as tabelas no SQLite com as restrições que faltavam:
 * e-mail e tag únicos (sem diferenciar maiúsculas), senha obrigatória, datas válidas,
 * CHECK de tamanho, FKs coerentes (CASCADE/RESTRICT) e índices nas FKs de compliments.
 * O SQLite não altera restrições com ALTER TABLE, então segue o roteiro "criar, copiar, trocar".
 * Antes de criar qualquer tabela, confere os dados antigos e para se alguma linha fosse sumir ou ser cortada: repetidos, sem nome e elogios inválidos.
 */
import { MigrationInterface, QueryRunner } from "typeorm";

type Linha = { id: string; valor: string | null };

/* As mesmas chaves do app (validation/schemas.ts e chaveDaTag), copiadas: a migration não pode mudar junto com ele. */
const chaveDoEmail = (email: string) => email.trim().toLowerCase();
/* A tag é cortada como no INSERT abaixo: 50 caracteres, sem os espaços das pontas. */
const chaveDaTagCortada = (name: string) =>
  [...name.replace(/^ +| +$/g, "")].slice(0, 50).join("").trim().normalize("NFC").toLocaleLowerCase("pt-BR");

/* "Sem nome" pela régua do app: o trim do SQLite só tira espaço, e um nome só de tab passaria. */
const vazio = (valor: string | null) => (valor ?? "").trim() === "";

/* Os elogios que a migration copia. A conferência e a cópia usam este mesmo trecho: o que ficar de fora para tudo. */
const elogiosValidos = (tabela: string) => `
      FROM "${tabela}" c
      JOIN "users" s ON s."id" = c."user_sender"
      JOIN "users" r ON r."id" = c."user_receiver"
      JOIN "tags" t ON t."id" = c."tag_id"
      WHERE length(trim(coalesce(c."message", ''))) > 0 AND c."user_sender" <> c."user_receiver"`;

/* Ids das linhas que caem na mesma chave, um grupo por item */
function repetidos(linhas: Linha[], chave: (valor: string) => string) {
  const grupos = new Map<string, string[]>();
  for (const { id, valor } of linhas) {
    const k = chave(valor ?? "");
    grupos.set(k, [...(grupos.get(k) ?? []), id]);
  }
  return [...grupos.values()].filter((ids) => ids.length > 1);
}

const sozinhos = (linhas: Linha[]) => linhas.map(({ id }) => [id]);

/* No máximo 20 ids por tipo, para a mensagem caber no log; o total vem antes. */
const MAXIMO_DE_IDS = 20;
function listar(grupos: string[][]) {
  const total = grupos.flat().length;
  const partes: string[] = [];
  let cabem = MAXIMO_DE_IDS;
  for (const ids of grupos) {
    if (cabem <= 0) break;
    partes.push(ids.slice(0, cabem).join(" = "));
    cabem -= ids.length;
  }
  return partes.join("; ") + (total > MAXIMO_DE_IDS ? `; e mais ${total - MAXIMO_DE_IDS}` : "");
}

/* Só lê. O erro vai para o log: leva contagens e ids, nunca e-mail, nome nem mensagem. */
async function conferirDadosAntigos(queryRunner: QueryRunner) {
  const ler = (sql: string): Promise<Linha[]> => queryRunner.query(sql);
  const contas = await ler(`SELECT "id", "name" AS "valor" FROM "users" ORDER BY "id"`);
  const tags = await ler(`SELECT "id", "name" AS "valor" FROM "tags" ORDER BY "id"`);
  const achados: [string, string[][]][] = [
    ["e-mails repetidos", repetidos(await ler(`SELECT "id", "email" AS "valor" FROM "users" ORDER BY "id"`), chaveDoEmail)],
    ["tags repetidas", repetidos(tags.filter(({ valor }) => !vazio(valor)), chaveDaTagCortada)],
    ["contas sem nome", sozinhos(contas.filter(({ valor }) => vazio(valor)))],
    ["tags sem nome", sozinhos(tags.filter(({ valor }) => vazio(valor)))],
    ["elogios inválidos", sozinhos(await ler(`SELECT "id" FROM "compliments" WHERE rowid NOT IN (SELECT c.rowid${elogiosValidos("compliments")}) ORDER BY "id"`))],
    ["elogios com mais de 500 letras", sozinhos(await ler(`SELECT "id" FROM "compliments" WHERE length(trim("message")) > 500 ORDER BY "id"`))],
  ];
  const resumo = achados.filter(([, grupos]) => grupos.length > 0).map(([nome, grupos]) => `${nome}: ${grupos.length} (ids: ${listar(grupos)})`);
  if (resumo.length > 0) {
    throw new Error(`HardenSchema parou antes de começar, e nada mudou no banco. ${resumo.join(". ")}. Corrija essas linhas e suba de novo: docs/DEPLOY.md, "Banco antigo com dados a corrigir".`);
  }
}

export class HardenSchema1727420000000 implements MigrationInterface {
  /* Aplica o schema endurecido preservando os dados válidos. */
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
      SELECT "id", substr(trim("name"), 1, 120), lower(trim("email")), coalesce("admin", 0),
             coalesce("password", '!'), coalesce("created_at", datetime('now')), coalesce("updated_at", datetime('now'))
      FROM "users"
      WHERE length(trim(coalesce("name", ''))) > 0`);

    await queryRunner.query(`
      CREATE TABLE "tags_new" (
        "id" varchar PRIMARY KEY NOT NULL,
        "name" varchar NOT NULL COLLATE NOCASE UNIQUE CHECK (length("name") BETWEEN 1 AND 50),
        "created_at" datetime NOT NULL DEFAULT (datetime('now')),
        "updated_at" datetime NOT NULL DEFAULT (datetime('now'))
      )`);
    await queryRunner.query(`
      INSERT INTO "tags_new" ("id", "name", "created_at", "updated_at")
      SELECT "id", substr(trim("name"), 1, 50), coalesce("created_at", datetime('now')), coalesce("updated_at", datetime('now'))
      FROM "tags"
      WHERE length(trim(coalesce("name", ''))) > 0`);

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
      SELECT c."id", c."user_sender", c."user_receiver", c."tag_id", substr(trim(c."message"), 1, 500), coalesce(c."created_at", datetime('now'))${elogiosValidos("compliments_tmp")}`);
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
