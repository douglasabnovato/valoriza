/*
 * api.test.ts · testes de integração da API (node:test + supertest) com SQLite em memória.
 * Cobrem os critérios de aceite: admin não se autoconcede, sem vazamento de senha, e-mail único e JWT.
 */
process.env.JWT_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";
process.env.BCRYPT_COST = "4";
/* Os testes rodam no fuso de Brasília em qualquer máquina, também no CI (UTC): assim, um created_at
   gravado como texto no fuso local (o erro da 1ª versão do #14) aparece aqui (#36, R19) */
process.env.TZ = "America/Sao_Paulo";

import "reflect-metadata";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { sign } from "jsonwebtoken";
import { DataSource } from "typeorm";
import { createDatabaseConnection } from "../src/database";
import { createApp } from "../src/app";
import { seedAdmin } from "../src/database/seedAdmin";
import { resumirPorTag } from "../src/services/SummaryUserComplimentsService";
import { CreateComplimentService, janelaDoDia } from "../src/services/CreateComplimentService";

let connection: DataSource;
const app = createApp();

/* Cadastra e autentica um usuário, devolvendo token e id. */
async function signUp(name: string, email: string, extra: object = {}) {
  const created = await request(app).post("/users").send({ name, email, password: "senha-forte", ...extra });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const login = await request(app).post("/login").send({ email, password: "senha-forte" });
  assert.equal(login.status, 200);
  return { id: created.body.id as string, token: login.body.token as string };
}

/* Leva todos os elogios já gravados para 1 dia antes: o próximo elogio igual cai em outro dia (#14) */
async function envelhecerElogios() {
  await connection.query(`UPDATE compliments SET created_at = datetime(created_at, '-1 day')`);
}

before(async () => {
  connection = await createDatabaseConnection(":memory:");
});

after(async () => {
  await connection.destroy();
});

test("cadastro ignora admin:true e não devolve a senha", async () => {
  const response = await request(app).post("/users").send({ name: "Eva", email: "EVA@Empresa.com", password: "senha-forte", admin: true });
  assert.equal(response.status, 201);
  assert.equal(response.body.admin, false);
  assert.equal(response.body.email, "eva@empresa.com");
  assert.equal(response.body.password, undefined);
});

test("e-mail duplicado (sem diferenciar maiúsculas) responde 409", async () => {
  await request(app).post("/users").send({ name: "Bia", email: "bia@empresa.com", password: "senha-forte" });
  const response = await request(app).post("/users").send({ name: "Bia 2", email: "BIA@empresa.com", password: "senha-forte" });
  assert.equal(response.status, 409);
  assert.match(response.body.error, /Já existe/);
});

test("validação de entrada responde 400 com mensagem clara", async () => {
  const response = await request(app).post("/users").send({ name: "", email: "x", password: "1" });
  assert.equal(response.status, 400);
  assert.equal(typeof response.body.error, "string");
  const badJson = await request(app).post("/users").set("Content-Type", "application/json").send("{oops");
  assert.equal(badJson.status, 400);
});

test("login errado responde 401 com mensagem única", async () => {
  const unknown = await request(app).post("/login").send({ email: "ninguem@empresa.com", password: "qualquer" });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error, "E-mail ou senha incorretos.");
});

test("token forjado com o segredo antigo do repositório é recusado", async () => {
  const forged = sign({}, "4f93ac9d10cb751b8c9c646bc9dbccb9", { subject: "qualquer" });
  const response = await request(app).get("/tags").set("Authorization", `Bearer ${forged}`);
  assert.equal(response.status, 401);
});

test("só admin cria tag; nome duplicado responde 409", async () => {
  const user = await signUp("Caio", "caio@empresa.com");
  const denied = await request(app).post("/tags").set("Authorization", `Bearer ${user.token}`).send({ name: "Coragem" });
  assert.equal(denied.status, 403);

  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [user.id]);
  const created = await request(app).post("/tags").set("Authorization", `Bearer ${user.token}`).send({ name: "Coragem" });
  assert.equal(created.status, 201);
  assert.equal(created.body.name_custom, "#Coragem");
  const duplicated = await request(app).post("/tags").set("Authorization", `Bearer ${user.token}`).send({ name: "coragem" });
  assert.equal(duplicated.status, 409);
  const comCerquilha = await request(app).post("/tags").set("Authorization", `Bearer ${user.token}`).send({ name: "#Coragem" });
  assert.equal(comCerquilha.status, 409, "#Coragem é a mesma tag que Coragem");
});

test("elogio completo: regras de negócio e listagens sem dados sensíveis", async () => {
  const admin = await signUp("Dani", "dani@empresa.com");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const tag = await request(app).post("/tags").set("Authorization", `Bearer ${admin.token}`).send({ name: "Parceria" });
  const receiver = await signUp("Rui", "rui@empresa.com");
  const auth = { Authorization: `Bearer ${admin.token}` };

  const self = await request(app).post("/compliments").set(auth).send({ tag_id: tag.body.id, user_receiver: admin.id, message: "Eu mesmo" });
  assert.equal(self.status, 422);

  const noTag = await request(app).post("/compliments").set(auth).send({ tag_id: "7c9e6679-7425-40de-944b-e07fc1f90ae7", user_receiver: receiver.id, message: "Oi" });
  assert.equal(noTag.status, 404);

  const empty = await request(app).post("/compliments").set(auth).send({ tag_id: tag.body.id, user_receiver: receiver.id, message: "   " });
  assert.equal(empty.status, 400);

  const ok = await request(app).post("/compliments").set(auth).send({ tag_id: tag.body.id, user_receiver: receiver.id, message: "Obrigado pela ajuda!" });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.tag.name_custom, "#Parceria");

  const received = await request(app).get("/users/compliments/receive").set("Authorization", `Bearer ${receiver.token}`);
  assert.equal(received.status, 200);
  assert.equal(received.body.total, 1);
  assert.equal(received.body.items.length, 1);
  assert.equal(received.body.items[0].sender.name, "Dani");
  assert.ok(!JSON.stringify(received.body).includes("password"));
  assert.ok(!JSON.stringify(received.body).includes("$2"));

  const sent = await request(app).get("/users/compliments/send").set(auth);
  assert.equal(sent.body.items[0].receiver.name, "Rui");

  const users = await request(app).get("/users").set(auth);
  assert.ok(users.body.every((user: object) => Object.keys(user).sort().join() === "id,name"));
});

test("resumo dos elogios recebidos por valor, do maior para o menor", async () => {
  const admin = await signUp("Lia", "lia@empresa.com");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const auth = { Authorization: `Bearer ${admin.token}` };
  const foco = await request(app).post("/tags").set(auth).send({ name: "Foco" });
  const cuidado = await request(app).post("/tags").set(auth).send({ name: "Cuidado" });
  const receiver = await signUp("Téo", "teo@empresa.com");
  const vazio = await request(app).get("/users/compliments/summary").set("Authorization", `Bearer ${receiver.token}`);
  assert.deepEqual(vazio.body, { total: 0, tags: [] });
  for (const tag of [cuidado, foco, foco]) {
    const r = await request(app).post("/compliments").set(auth).send({ tag_id: tag.body.id, user_receiver: receiver.id, message: "Valeu!" });
    assert.equal(r.status, 201);
    await envelhecerElogios();
  }
  const resumo = await request(app).get("/users/compliments/summary").set("Authorization", `Bearer ${receiver.token}`);
  assert.equal(resumo.status, 200);
  assert.equal(resumo.body.total, 3);
  assert.deepEqual(resumo.body.tags.map((t: { tag: string; total: number }) => [t.tag, t.total]), [["Foco", 2], ["Cuidado", 1]]);
  assert.equal((await request(app).get("/users/compliments/summary")).status, 401);
});

test("resumirPorTag desempata pelo nome, em qualquer ordem de entrada", () => {
  const lista = [
    { tag_id: "b", tag: { name: "Bravura" } },
    { tag_id: "a", tag: { name: "Agilidade" } },
  ];
  const esperado = [["Agilidade", 1], ["Bravura", 1]];
  assert.deepEqual(resumirPorTag(lista).map((t) => [t.tag, t.total]), esperado);
  assert.deepEqual(resumirPorTag([...lista].reverse()).map((t) => [t.tag, t.total]), esperado);
  assert.deepEqual(resumirPorTag([]), []);
});

test("rotas protegidas sem token respondem 401 e rota inexistente 404", async () => {
  assert.equal((await request(app).get("/users")).status, 401);
  assert.equal((await request(app).get("/nada")).status, 404);
  assert.equal((await request(app).get("/health")).body.status, "ok");
});
test("seedAdmin cria o admin do ambiente, promove se já existir e ignora sem variáveis", async () => {
  assert.equal(await seedAdmin("", ""), "ignorado");
  assert.equal(await seedAdmin("Ops@Empresa.com", "senha-forte"), "criado");
  const login = await request(app).post("/login").send({ email: "ops@empresa.com", password: "senha-forte" });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.admin, true);
  assert.equal(await seedAdmin("ops@empresa.com", "senha-forte"), "promovido");
});
test("listagens paginam com page e limit e recusam valores fora da faixa", async () => {
  const admin = await signUp("Lia", "lia@empresa.test");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const auth = { Authorization: `Bearer ${admin.token}` };
  const tag = await request(app).post("/tags").set(auth).send({ name: "Pagina" });
  assert.equal(tag.status, 201, JSON.stringify(tag.body));
  const receiver = await signUp("Teo", "teo@empresa.test");
  for (const n of [1, 2, 3]) {
    const r = await request(app).post("/compliments").set(auth).send({ tag_id: tag.body.id, user_receiver: receiver.id, message: `Elogio ${n}` });
    assert.equal(r.status, 201);
    await envelhecerElogios();
  }
  const p2 = await request(app).get("/users/compliments/send?page=2&limit=2").set(auth);
  assert.equal(p2.status, 200);
  assert.deepEqual({ page: p2.body.page, limit: p2.body.limit, total: p2.body.total, n: p2.body.items.length }, { page: 2, limit: 2, total: 3, n: 1 });
  const p1 = await request(app).get("/users/compliments/receive?limit=2").set("Authorization", `Bearer ${receiver.token}`);
  assert.deepEqual({ page: p1.body.page, total: p1.body.total, n: p1.body.items.length }, { page: 1, total: 3, n: 2 });
  const ids = new Set([...p1.body.items, ...p2.body.items].map((c: { id: string }) => c.id));
  assert.equal(ids.size, 3, "as páginas 1 e 2 não se repetem e cobrem os 3 elogios");
  const alem = await request(app).get("/users/compliments/send?page=9&limit=2").set(auth);
  assert.deepEqual({ status: alem.status, n: alem.body.items.length, total: alem.body.total }, { status: 200, n: 0, total: 3 });
  /* Express 5: a query é "simple" (sem objetos aninhados). "page[a]=1" vira um parâmetro desconhecido,
     ignorado, e a listagem usa a página 1. Com o Express 4 ("extended"), virava page = { a: "1" } e dava 400 (#33, R19) */
  const aninhado = await request(app).get("/users/compliments/send?page[a]=1&limit=2").set(auth);
  assert.deepEqual({ status: aninhado.status, page: aninhado.body.page, n: aninhado.body.items.length }, { status: 200, page: 1, n: 2 });
  for (const q of ["limit=0", "limit=101", "page=-1", "page=abc"]) {
    const bad = await request(app).get(`/users/compliments/send?${q}`).set(auth);
    assert.equal(bad.status, 400, q);
    assert.match(bad.body.error, /page|limit/);
  }
});
test("o mesmo elogio (remetente, destinatário e tag) só 1 vez por dia: 429; outra tag e o dia seguinte passam (#14)", async () => {
  const admin = await signUp("Ana", "ana@limite.test");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const auth = { Authorization: `Bearer ${admin.token}` };
  const garra = await request(app).post("/tags").set(auth).send({ name: "Garra" });
  const calma = await request(app).post("/tags").set(auth).send({ name: "Calma" });
  const receiver = await signUp("Bento", "bento@limite.test");
  const elogiar = (tag_id: string) => request(app).post("/compliments").set(auth).send({ tag_id, user_receiver: receiver.id, message: "Mandou bem!" });

  assert.equal((await elogiar(garra.body.id)).status, 201);
  const repetido = await elogiar(garra.body.id);
  assert.equal(repetido.status, 429);
  assert.equal(repetido.body.error, "Você já elogiou Bento com a tag Garra hoje. Escolha outra tag ou tente amanhã.");
  assert.equal((await elogiar(calma.body.id)).status, 201, "outra tag no mesmo dia passa");

  /* O 1º elogio vai para o último segundo de ontem (Brasília): o mesmo elogio de hoje passa */
  const { inicio } = janelaDoDia(new Date());
  await connection.query(`UPDATE compliments SET created_at = datetime(?, '-1 second') WHERE tag_id = ?`, [inicio, garra.body.id]);
  assert.equal((await elogiar(garra.body.id)).status, 201, "o dia seguinte passa");
  const resumo = await request(app).get("/users/compliments/summary").set("Authorization", `Bearer ${receiver.token}`);
  assert.equal(resumo.body.total, 3, "o 429 não gravou nada");
});

test("com o relógio controlado: a virada é a meia-noite de Brasília (#14)", async () => {
  const admin = await signUp("Caio", "caio@relogio.test");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const tag = await request(app).post("/tags").set({ Authorization: `Bearer ${admin.token}` }).send({ name: "Relógio" });
  const receiver = await signUp("Duda", "duda@relogio.test");
  const elogio = { tag_id: tag.body.id, user_sender: admin.id, user_receiver: receiver.id, message: "Valeu!" };
  const em = (iso: string) => new CreateComplimentService(() => new Date(iso)).execute(elogio);

  await em("2026-12-06T02:59:59Z"); /* 05/12, 23h59min59s em Brasília */
  await em("2026-12-06T03:00:00Z"); /* 06/12, 0h em Brasília: outro dia, passa */
  await assert.rejects(em("2026-12-07T02:59:59Z"), { status: 429 }); /* 06/12, 23h59min59s: o mesmo dia */
  await em("2026-12-07T03:00:00Z"); /* 07/12, 0h: passa */
  await assert.rejects(em("2026-12-07T14:00:00Z"), { status: 429 });
});

test("janelaDoDia: do 0h ao 0h de Brasília, em UTC no formato do SQLite (#14)", () => {
  assert.deepEqual(janelaDoDia(new Date("2026-12-06T02:59:59Z")), { inicio: "2026-12-05 03:00:00", fim: "2026-12-06 03:00:00" });
  assert.deepEqual(janelaDoDia(new Date("2026-12-06T03:00:00Z")), { inicio: "2026-12-06 03:00:00", fim: "2026-12-07 03:00:00" });
  assert.deepEqual(janelaDoDia(new Date("2026-12-31T23:30:00Z")), { inicio: "2026-12-31 03:00:00", fim: "2027-01-01 03:00:00" });
  /* Com horário de verão (janeiro de 2019, -2 h), o dia vai das 02:00 às 02:00 em UTC */
  assert.deepEqual(janelaDoDia(new Date("2019-01-15T12:00:00Z")), { inicio: "2019-01-15 02:00:00", fim: "2019-01-16 02:00:00" });
});

test("3 elogios iguais ao mesmo tempo gravam 1; os outros 2 respondem 429 (#14, R19)", async () => {
  const admin = await signUp("Eli", "eli@corrida.test");
  await connection.query(`UPDATE users SET admin = 1 WHERE id = ?`, [admin.id]);
  const tag = await request(app).post("/tags").set({ Authorization: `Bearer ${admin.token}` }).send({ name: "Corrida" });
  const receiver = await signUp("Fábio", "fabio@corrida.test");
  const elogio = { tag_id: tag.body.id, user_sender: admin.id, user_receiver: receiver.id, message: "Valeu!" };
  const resultados = await Promise.allSettled([1, 2, 3].map(() => new CreateComplimentService().execute(elogio)));
  assert.deepEqual(resultados.map((r) => r.status).sort(), ["fulfilled", "rejected", "rejected"]);
  for (const r of resultados) if (r.status === "rejected") assert.equal((r.reason as { status: number }).status, 429);
  const [{ total }] = await connection.query(`SELECT count(*) AS total FROM compliments WHERE tag_id = ?`, [tag.body.id]);
  assert.equal(total, 1);
});
/* fim de api.test.ts */
