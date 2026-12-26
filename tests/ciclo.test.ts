/*
 * ciclo.test.ts · tag com acento, usuário que não existe mais, remetente no elogio, limite de tentativas,
 * ordem alfabética, caracteres de controle e admin do ambiente.
 */
process.env.JWT_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.BCRYPT_COST = "4";

import "reflect-metadata";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { DataSource } from "typeorm";
import { createDatabaseConnection } from "../src/database";
import { createApp } from "../src/app";
import { seedAdmin } from "../src/database/seedAdmin";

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
/* fim de ciclo.test.ts */
