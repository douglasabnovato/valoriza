/*
 * ciclo.test.ts · tag com acento, usuário que não existe mais, remetente no elogio, limite de tentativas,
 * ordem alfabética, caracteres de controle, admin do ambiente, migration das restrições e admin:promote.
 */
process.env.JWT_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.BCRYPT_COST = "4";

import "reflect-metadata";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import Database from "better-sqlite3";
import { DataSource, QueryRunner } from "typeorm";
import { createDatabaseConnection } from "../src/database";
import { createApp } from "../src/app";
import { seedAdmin } from "../src/database/seedAdmin";
import { HardenSchema1727420000000 } from "../src/database/migrations/1727420000000-HardenSchema";

let connection: DataSource;
const app = createApp();
const SENHA = "senha-forte";

/* Cadastra e autentica, devolvendo id e cabeçalho de autorização */
async function entrar(name: string, email: string) {
  const criado = await request(app).post("/users").send({ name, email, password: SENHA });
  assert.equal(criado.status, 201, JSON.stringify(criado.body));
  const login = await request(app).post("/login").send({ email, password: SENHA });
  return { id: criado.body.id as string, auth: { Authorization: `Bearer ${login.body.token}` } };
}

before(async () => {
  connection = await createDatabaseConnection(":memory:");
});

after(async () => {
  await connection.destroy();
});

test("tag com acento não se repete em maiúsculas, nem com dois pedidos ao mesmo tempo", async () => {
  const admin = await entrar("Ana", "ana@ciclo.test");
  await connection.query("UPDATE users SET admin = 1 WHERE id = ?", [admin.id]);
  const criar = (name: string) => request(app).post("/tags").set(admin.auth).send({ name });
  assert.equal((await criar("Inovação")).status, 201);
  assert.equal((await criar("INOVAÇÃO")).status, 409);
  const juntas = await Promise.all([criar("Ética"), criar("ÉTICA")]);
  assert.deepEqual(juntas.map((r) => r.status).sort(), [201, 409]);
  const lista = await request(app).get("/tags").set(admin.auth);
  assert.deepEqual(lista.body.map((t: { name: string }) => t.name.toLocaleLowerCase("pt-BR")), ["ética", "inovação"]);
});

test("o 201 do elogio traz o nome de quem enviou", async () => {
  const rui = await entrar("Rui", "rui@ciclo.test");
  const eva = await entrar("érica", "erica@ciclo.test");
  const [tag] = (await request(app).get("/tags").set(rui.auth)).body;
  const r = await request(app).post("/compliments").set(rui.auth).send({ tag_id: tag.id, user_receiver: eva.id, message: "Obrigado." });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(r.body.sender, { id: rui.id, name: "Rui" });
  assert.deepEqual(r.body.receiver, { id: eva.id, name: "érica" });
  const nomes = (await request(app).get("/users").set(rui.auth)).body.map((u: { name: string }) => u.name);
  assert.deepEqual(nomes, ["Ana", "érica", "Rui"]);
});

/* Os campos e os tipos, sem os valores */
function campos(valor: unknown): unknown {
  if (valor === null || typeof valor !== "object") return typeof valor;
  return Object.fromEntries(Object.entries(valor).map(([nome, v]) => [nome, campos(v)]));
}

test("o exemplo de elogio do README tem os campos da resposta de verdade", async () => {
  const exemplo = /Resposta `201`:\s+```json\s([\s\S]*?)```/.exec(fs.readFileSync(path.join(__dirname, "../README.md"), "utf8"));
  assert.ok(exemplo, "exemplo não encontrado no README");
  const ana = await entrar("Ana Exemplo", "ana.exemplo@ciclo.test");
  const rui = await entrar("Rui Exemplo", "rui.exemplo@ciclo.test");
  const [tag] = (await request(app).get("/tags").set(ana.auth)).body;
  const r = await request(app).post("/compliments").set(ana.auth).send({ tag_id: tag.id, user_receiver: rui.id, message: "Obrigada." });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.deepEqual(campos(JSON.parse(exemplo[1])), campos(r.body));
});

test("token de usuário que não existe mais responde 401 em toda rota protegida", async () => {
  const saiu = await entrar("Saiu", "saiu@ciclo.test");
  await connection.query("DELETE FROM users WHERE id = ?", [saiu.id]);
  for (const rota of ["/tags", "/users", "/users/compliments/send"]) {
    assert.equal((await request(app).get(rota).set(saiu.auth)).status, 401, rota);
  }
  assert.equal((await request(app).post("/compliments").set(saiu.auth).send({})).status, 401);
});

test("10 senhas erradas para o mesmo e-mail: a 11ª responde 429; outro e-mail segue entrando", async () => {
  await entrar("Alvo", "alvo@ciclo.test");
  const errar = () => request(app).post("/login").send({ email: "alvo@ciclo.test", password: "errada" });
  const status = (await Promise.all(Array.from({ length: 12 }, errar))).map((r) => r.status).sort();
  assert.deepEqual(status, [...Array(10).fill(401), 429, 429]);
  const bloqueado = await request(app).post("/login").send({ email: "ALVO@ciclo.test", password: SENHA });
  assert.equal(bloqueado.status, 429);
  assert.equal(bloqueado.body.error, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
  assert.ok(Number(bloqueado.headers["retry-after"]) > 0);
  assert.equal((await request(app).post("/login").send({ email: "rui@ciclo.test", password: SENHA })).status, 200);
});

test("caractere de controle e senha acima de 72 bytes respondem 400", async () => {
  const enviar = (extra: object) => request(app).post("/users").send({ name: "Lia", email: "lia@ciclo.test", password: SENHA, ...extra });
  assert.equal((await enviar({ name: "\u0000" })).status, 400);
  assert.equal((await enviar({ password: "ã".repeat(40) })).status, 400);
});

test("conta comum com o e-mail do admin: ao promover, vale a senha do ambiente", async () => {
  await entrar("Antes", "chefe@ciclo.test");
  assert.equal(await seedAdmin("chefe@ciclo.test", "senha-do-ambiente"), "promovido");
  assert.equal((await request(app).post("/login").send({ email: "chefe@ciclo.test", password: SENHA })).status, 401);
  assert.equal((await request(app).post("/login").send({ email: "chefe@ciclo.test", password: "senha-do-ambiente" })).body.user.admin, true);
});

/* Um banco com as tabelas como eram antes, sem restrição nenhuma */
function bancoAntigo(dados: string) {
  const banco = new Database(":memory:");
  banco.exec(`
    CREATE TABLE users (id varchar PRIMARY KEY, name varchar, email varchar, admin boolean DEFAULT 0, created_at datetime, updated_at datetime, password varchar);
    CREATE TABLE tags (id varchar PRIMARY KEY, name varchar, created_at datetime, updated_at datetime);
    CREATE TABLE compliments (id varchar PRIMARY KEY, user_sender varchar, user_receiver varchar, tag_id varchar, message varchar, created_at datetime);
    ${dados}`);
  return banco;
}

/* Roda a migration como o TypeORM: consulta devolve as linhas, o resto só executa */
const endurecer = (banco: Database.Database) =>
  new HardenSchema1727420000000().up({
    query: async (sql: string) => (/^\s*SELECT/i.test(sql) ? banco.prepare(sql).all() : banco.exec(sql)),
  } as unknown as QueryRunner);

test("a migration das restrições mantém os dados antigos e passa a recusar os inválidos", async () => {
  const banco = bancoAntigo(`
    INSERT INTO users VALUES ('u1', '\t Ana ', ' ANA@antigo.test ', 1, '2022-01-01 10:00:00', '2022-01-02 10:00:00', 'resumo'), ('u2', 'Rui', 'rui@antigo.test', NULL, '2022-01-03', '2022-01-03T10:00:00.000Z', 'outro');
    INSERT INTO tags VALUES ('t1', ' Ética\t', '2022-01-01 10:00:00', '2022-01-01 10:00:00');
    INSERT INTO compliments VALUES ('ok', 'u1', 'u2', 't1', '\n Obrigada ', '2022-02-02 10:00:00');`);
  await endurecer(banco);
  banco.pragma("foreign_keys = ON");

  assert.deepEqual(banco.prepare("SELECT * FROM users ORDER BY id").all(), [
    { id: "u1", name: "Ana", email: "ana@antigo.test", admin: 1, password: "resumo", created_at: "2022-01-01 10:00:00", updated_at: "2022-01-02 10:00:00" },
    { id: "u2", name: "Rui", email: "rui@antigo.test", admin: 0, password: "outro", created_at: "2022-01-03", updated_at: "2022-01-03T10:00:00.000Z" },
  ], "só mudam as pontas dos textos, o e-mail em minúsculas e o admin vazio");
  assert.deepEqual(banco.prepare("SELECT id, name FROM tags").all(), [{ id: "t1", name: "Ética" }]);
  assert.deepEqual(banco.prepare("SELECT id, message, created_at FROM compliments").all(), [{ id: "ok", message: "Obrigada", created_at: "2022-02-02 10:00:00" }]);

  const elogio = "INSERT INTO compliments (id, user_sender, user_receiver, tag_id, message) VALUES";
  for (const [regra, sql] of [
    ["e-mail repetido em maiúsculas", "INSERT INTO users (id, name, email, password) VALUES ('x', 'X', 'ANA@ANTIGO.TEST', 'r')"],
    ["elogio para si", `${elogio} ('x', 'u1', 'u1', 't1', 'Oi')`],
    ["mensagem com mais de 500 letras", `${elogio} ('x', 'u1', 'u2', 't1', '${"a".repeat(501)}')`],
    ["pessoa que não existe", `${elogio} ('x', 'u1', 'u9', 't1', 'Oi')`],
    ["tag em uso não sai", "DELETE FROM tags WHERE id = 't1'"],
  ]) assert.throws(() => banco.exec(sql), /constraint/i, regra);
  banco.exec("DELETE FROM users WHERE id = 'u2'");
  assert.deepEqual(banco.prepare("SELECT id FROM compliments").all(), [], "os elogios saem com a pessoa");
  banco.close();
});

const DIA = "'2022-01-01 10:00:00'";
const conta = (id: string, name: string, email: string, senha = "'resumo'", criada = DIA, mudada = DIA) =>
  `INSERT INTO users (id, name, email, password, created_at, updated_at) VALUES ('${id}', '${name}', '${email}', ${senha}, ${criada}, ${mudada});`;
const etiqueta = (id: string, name: string, criada = DIA, mudada = DIA) => `INSERT INTO tags (id, name, created_at, updated_at) VALUES ('${id}', '${name}', ${criada}, ${mudada});`;
const elogio = (id: string, de: string, para: string, tag: string, mensagem: string, criado = DIA) =>
  `INSERT INTO compliments (id, user_sender, user_receiver, tag_id, message, created_at) VALUES ('${id}', '${de}', '${para}', '${tag}', ${mensagem}, ${criado});`;
const base = conta("u1", "Ana", "ana@antigo.test") + conta("u2", "Bia", "bia@antigo.test") + etiqueta("t1", "Foco") + elogio("ok", "u1", "u2", "t1", "'Segredo'");
const varias = (quantas: number) => Array.from({ length: quantas }, (_, i) => etiqueta(`t${10 + i}`, " ")).join("");

for (const [caso, dados, esperado] of [
  ["e-mails iguais fora maiúsculas e espaços", conta("u1", "Ana", "Ana@antigo.test") + conta("u2", "Bia", " ana@antigo.test "), "e-mails repetidos: 2 (ids: u1 = u2)"],
  ["e-mails iguais fora a maiúscula com acento", conta("u1", "José", "JOSÉ@antigo.test") + conta("u2", "Zé", "josé@antigo.test"), "e-mails repetidos: 2 (ids: u1 = u2)"],
  ["tags iguais fora maiúsculas e espaços", etiqueta("t1", "Foco") + etiqueta("t2", " foco "), "tags repetidas: 2 (ids: t1 = t2)"],
  ["tags iguais fora a maiúscula com acento", etiqueta("t1", "Ética") + etiqueta("t2", "ética"), "tags repetidas: 2 (ids: t1 = t2)"],
  ["conta sem nome", conta("u1", "Ana", "ana@antigo.test") + conta("u2", "  ", "vazio@antigo.test"), "contas sem nome: 1 (ids: u2)"],
  ["conta com nome só de tab", conta("u1", "\t", "ana@antigo.test"), "contas sem nome: 1 (ids: u1)"],
  ["tag sem nome", etiqueta("t1", "") + etiqueta("t2", "\t"), "tags sem nome: 2 (ids: t1; t2)"],
  ["nome de conta com 121 letras", conta("u1", "s".repeat(121), "ana@antigo.test"), "contas com nome acima de 120 letras: 1 (ids: u1)"],
  ["tag com 51 letras", etiqueta("t1", "s".repeat(51)), "tags com nome acima de 50 letras: 1 (ids: t1)"],
  ["conta sem senha", conta("u1", "Ana", "ana@antigo.test", "NULL") + conta("u2", "Bia", "bia@antigo.test", "''"), "contas sem senha: 2 (ids: u1; u2)"],
  ["e-mail sem arroba ou vazio", conta("u1", "Ana", "ana") + conta("u2", "Bia", "@antigo.test") + conta("u3", "José", ""), "e-mails inválidos: 3 (ids: u1; u2; u3)"],
  ["conta com data vazia ou inválida", conta("u1", "Ana", "ana@antigo.test", "'r'", "NULL") + conta("u2", "Bia", "bia@antigo.test", "'r'", DIA, "'ontem'") + conta("u3", "José", "jose@antigo.test", "'r'", "'now'"), "contas com data vazia ou inválida: 3 (ids: u1; u2; u3)"],
  ["tag com data vazia ou inválida", etiqueta("t1", "Foco", "NULL") + etiqueta("t2", "Ética", DIA, "'2022-13-01'"), "tags com data vazia ou inválida: 2 (ids: t1; t2)"],
  ["elogio com data vazia ou inválida", base + elogio("e1", "u1", "u2", "t1", "'Segredo'", "NULL") + elogio("e2", "u1", "u2", "t1", "'Segredo'", "'ontem'"), "elogios com data vazia ou inválida: 2 (ids: e1; e2)"],
  ["elogio para si mesmo", base + elogio("e1", "u1", "u1", "t1", "'Segredo'"), "elogios inválidos: 1 (ids: e1)"],
  ["elogio sem mensagem", base + elogio("e1", "u1", "u2", "t1", "' '") + elogio("e2", "u1", "u2", "t1", "NULL") + elogio("e3", "u1", "u2", "t1", "'\t\u00a0'"), "elogios inválidos: 3 (ids: e1; e2; e3)"],
  ["elogio de ou para pessoa que não existe", base + elogio("e1", "u9", "u2", "t1", "'Segredo'") + elogio("e2", "u1", "u9", "t1", "'Segredo'"), "elogios inválidos: 2 (ids: e1; e2)"],
  ["elogio com tag que não existe", base + elogio("e1", "u1", "u2", "t9", "'Segredo'"), "elogios inválidos: 1 (ids: e1)"],
  ["elogio com mais de 500 letras", base + elogio("e1", "u1", "u2", "t1", `'${"s".repeat(501)}'`), "elogios com mais de 500 letras: 1 (ids: e1)"],
  ["mais de 20 ids: mostra 20 e o total", varias(23), `tags sem nome: 23 (ids: ${Array.from({ length: 20 }, (_, i) => `t${10 + i}`).join("; ")}; e mais 3)`],
]) {
  test(`a migration para antes de mudar qualquer tabela: ${caso}`, async () => {
    const banco = bancoAntigo(dados);
    const retrato = () => JSON.stringify([
      banco.prepare("SELECT name, sql FROM sqlite_master ORDER BY name").all(),
      ...["users", "tags", "compliments"].map((tabela) => banco.prepare(`SELECT * FROM ${tabela} ORDER BY id`).all()),
    ]);
    const antes = retrato();
    await assert.rejects(endurecer(banco), (erro: Error) => {
      assert.ok(erro.message.includes("nada mudou no banco"), erro.message);
      assert.ok(erro.message.includes(esperado), erro.message);
      assert.doesNotMatch(erro.message, /antigo\.test|Ana|Bia|José|foco|ética|segredo|sss/i, "o erro não leva e-mail, nome nem mensagem");
      return true;
    });
    assert.equal(retrato(), antes, "as tabelas e as linhas continuam iguais");
    banco.close();
  });
}

test("a migration segue com e-mails e tags parecidos, mas diferentes, e com textos no limite", async () => {
  const banco = bancoAntigo(elogio("e1", "u1", "u2", "t1", `' ${"s".repeat(500)} '`) + conta("u1", "Ana", "ana@antigo.test") + conta("u2", "n".repeat(120) + "\t", "ana2@antigo.test") + etiqueta("t1", "Ética") + etiqueta("t2", "Etica") + etiqueta("t3", ` ${"é".repeat(50)}\t`));
  await endurecer(banco);
  assert.equal((banco.prepare("SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM tags) + (SELECT count(*) FROM compliments WHERE length(message) = 500) AS linhas").get() as { linhas: number }).linhas, 6);
  banco.close();
});

/* Roda o script do npm run admin:promote num processo à parte, como na operação */
function promover(arquivo: string, ...args: string[]) {
  const script = path.join(__dirname, "..", "src", "scripts", "promoteAdmin.ts");
  return spawnSync(process.execPath, ["-r", "ts-node/register", script, ...args], { cwd: path.join(__dirname, ".."), env: { ...process.env, DATABASE_FILE: arquivo }, encoding: "utf8", timeout: 60_000 });
}

test("admin:promote promove só a pessoa do e-mail; sem e-mail ou com e-mail desconhecido, sai com erro", () => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "valoriza-promote-"));
  const arquivo = path.join(pasta, "banco.sqlite");
  try {
    const semEmail = promover(arquivo);
    assert.equal(semEmail.status, 1);
    assert.match(semEmail.stderr, /Informe o e-mail/);
    assert.equal(fs.existsSync(arquivo), false, "sem e-mail, nem abre o banco");

    /* Esta chamada também cria o banco, com todas as migrations */
    const desconhecido = promover(arquivo, "ninguem@promote.test");
    assert.equal(desconhecido.status, 1);
    assert.match(desconhecido.stderr, /Nenhum usuário com o e-mail ninguem@promote\.test/);

    const banco = new Database(arquivo);
    try {
      banco.exec("INSERT INTO users (id, name, email, password) VALUES ('p1', 'Eva', 'eva@promote.test', 'resumo-1'), ('p2', 'Rui', 'rui@promote.test', 'resumo-2')");
      const certo = promover(arquivo, " EVA@promote.test ");
      assert.equal(certo.status, 0, certo.stderr);
      assert.match(certo.stdout, /Eva agora é admin\./);
      assert.deepEqual(banco.prepare("SELECT id, admin, password FROM users ORDER BY id").all(), [
        { id: "p1", admin: 1, password: "resumo-1" },
        { id: "p2", admin: 0, password: "resumo-2" },
      ], "a senha não muda, nem a outra conta");
      assert.equal(promover(arquivo, "eva@promote.test").status, 0, "repetir não dá erro");
    } finally {
      banco.close();
    }
  } finally {
    fs.rmSync(pasta, { recursive: true, force: true });
  }
});
/* fim de ciclo.test.ts */
