/*
 * openapi.test.ts · compara, por método e caminho, as rotas de src/routes.ts e src/app.ts com as de docs/openapi.yaml, nos dois sentidos.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = join(__dirname, "..");
/* Normaliza CRLF: num clone Windows com core.autocrlf, os arquivos vêm com \r\n */
const ler = (...partes: string[]) => readFileSync(join(raiz, ...partes), "utf8").replace(/\r\n/g, "\n");
const codigo = ler("src", "routes.ts") + ler("src", "app.ts");
const doc = ler("docs", "openapi.yaml");

/* "GET /tags" de cada rota declarada no router ou direto no app (o /health) */
const noCodigo = [...codigo.matchAll(/\b(?:router|app)\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/g)].map(
  ([, metodo, caminho]) => `${metodo.toUpperCase()} ${caminho}`
);

/* "GET /tags" de cada método descrito em paths: caminho com 2 espaços de recuo, método com 4 */
const noContrato: string[] = [];
let caminhoAtual = "";
for (const linha of doc.split("\n")) {
  const caminho = linha.match(/^  (\/[^\s:]*):\s*$/);
  const metodo = linha.match(/^    (get|post|put|patch|delete):\s*$/);
  if (caminho) caminhoAtual = caminho[1];
  else if (/^ {0,2}\S/.test(linha)) caminhoAtual = "";
  else if (metodo && caminhoAtual) noContrato.push(`${metodo[1].toUpperCase()} ${caminhoAtual}`);
}

const faltam = (de: string[], em: string[]) => de.filter((rota) => !em.includes(rota));

test("toda rota do código está no openapi.yaml, com o mesmo método", () => {
  assert.ok(noCodigo.length >= 10, `só ${noCodigo.length} rotas lidas do código`);
  assert.deepEqual(faltam(noCodigo, noContrato), [], "rotas do código que faltam em docs/openapi.yaml");
});

test("toda rota do openapi.yaml está no código, com o mesmo método", () => {
  assert.ok(noContrato.length >= 10, `só ${noContrato.length} rotas lidas do openapi.yaml`);
  assert.deepEqual(faltam(noContrato, noCodigo), [], "rotas de docs/openapi.yaml que faltam no código");
});
/* fim de openapi.test.ts */
