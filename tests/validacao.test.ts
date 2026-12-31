/*
 * validacao.test.ts · regras de texto dos schemas, sem abrir o banco: "#" no começo da tag e texto só com invisíveis.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createComplimentSchema, createTagSchema, createUserSchema, parse } from "../src/validation/schemas";

const ID = "8b1d4c37-2a9f-4e60-b3d8-5c7e9f0a1b24";
const tag = (name: string) => parse(createTagSchema, { name }).name;
const nome = (name: string) => parse(createUserSchema, { name, email: "ana@empresa.test", password: "senha-forte" }).name;
const mensagem = (message: string) => parse(createComplimentSchema, { tag_id: ID, user_receiver: ID, message }).message;

test("a tag perde o # do começo, e nome só com # é recusado", () => {
  for (const digitado of ["foco", "#foco", "##foco", " # foco "]) assert.equal(tag(digitado), "foco", digitado);
  assert.equal(tag("C#"), "C#");
  assert.equal(tag("#" + "a".repeat(50)), "a".repeat(50), "o limite de 50 conta o nome gravado");
  for (const vazio of ["#", "# #", "###"]) assert.throws(() => tag(vazio), { message: "Informe o nome da tag.", status: 400 }, vazio);
});

test("nome, tag e mensagem só com caracteres invisíveis têm a mensagem do campo vazio", () => {
  for (const invisivel of ["\u200b", "\u2060\u200d", "\u00ad", "\u3164", "\u2800", "\ufe0f", " \u200b \u200b "]) {
    const caso = JSON.stringify(invisivel);
    assert.throws(() => nome(invisivel), { message: "Informe o nome.", status: 400 }, caso);
    assert.throws(() => tag(invisivel), { message: "Informe o nome da tag.", status: 400 }, caso);
    assert.throws(() => mensagem(invisivel), { message: "Escreva a mensagem do elogio.", status: 400 }, caso);
  }
});

test("emoji, acento e outros alfabetos continuam inteiros", () => {
  for (const texto of ["👩‍💻", "Valeu, Ana! ❤️ 🇧🇷", "Érica", "李小龙", "مریم"]) {
    assert.equal(mensagem(texto), texto);
    assert.equal(nome(texto), texto);
    assert.equal(tag(texto), texto);
  }
});

test("caractere de controle continua com a mensagem própria", () => {
  assert.throws(() => mensagem("a\u0001"), { message: "O texto tem caracteres que não são aceitos." });
  assert.throws(() => mensagem("\u0001"), { message: "O texto tem caracteres que não são aceitos." });
});
/* fim de validacao.test.ts */
