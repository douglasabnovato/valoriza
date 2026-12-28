> **Projeto de estudo (N1), ainda fora do ar.** É uma API, sem tela: rode no computador (seção "Como executar"). A publicação espera decisão ([#16](https://github.com/douglasabnovato/valoriza/issues/16)).

<h4 align="center"> 
	Valoriza 🚀
</h4>

<p align="center">
  <img alt="License" src="https://img.shields.io/static/v1?label=license&message=MIT&color=8257E5&labelColor=000000">

  <img src="https://img.shields.io/static/v1?label=NLW&message=Together&color=8257E5&labelColor=000000" alt="NLW Together" />
</p>

<p align="center">
  <img alt="Preview" src="./.github/preview.png">
</p>

## Estado

Critérios, testes e medições: [docs/MVP.md](docs/MVP.md). O que falta: [issues abertas](https://github.com/douglasabnovato/valoriza/issues). Ciclos anteriores: [docs/HISTORICO.md](docs/HISTORICO.md).

## 🧠 O que aprendi

> Proposta de 01/11/2026, escrita a partir do código e das dependências. Ajuste com a sua experiência.

- Construir uma API em TypeScript com Express e TypeORM.
- Autenticar com JWT e guardar senhas com `bcryptjs`.
- Validar entradas com Zod e centralizar erros com `express-async-errors` (até o Express 4; desde o Express 5, #33, o próprio Express leva o erro async ao tratador).
- Separar o build (`tsc`) da execução em desenvolvimento (`ts-node-dev`).

### 💻 Sobre o desafio ✨

Valoriza é uma plataforma para promover o reconhecimento entre companheiros de equipe.

Esta API permite cadastrar colaboradores, autenticar com JWT, manter um catálogo de valores da empresa (tags, só para admins) e registrar elogios ligados a esses valores, com a consulta dos elogios enviados e recebidos.

### ▶️ Como executar

Pré-requisito: Node.js 22 ou superior.

```bash
npm ci
cp .env.example .env          # preencha JWT_SECRET com 32+ caracteres aleatórios
npm run dev                   # http://localhost:3000 (migrations rodam sozinhas)
npm test                      # API, contrato OpenAPI e erros, com SQLite em memória
npm run build && npm start    # produção
npm run admin:promote -- pessoa@empresa.com   # torna um usuário admin
```

### 💬 Um elogio pela API

O projeto não tem tela. A conversa é por HTTP: a Ana entra, escolhe um valor da empresa e elogia o Rui.

```bash
curl -X POST http://localhost:3000/compliments \
  -H "Authorization: Bearer <token do login>" \
  -H "Content-Type: application/json" \
  -d '{ "tag_id": "8b1d4c37-2a9f-4e60-b3d8-5c7e9f0a1b24", "user_receiver": "e2f49b08-7c5a-4d13-95be-1a6c8d0f3b72", "message": "Obrigada por explicar o deploy com calma." }'
```

Resposta `201`:

```json
{
  "id": "3f0c8a52-6d1e-4b7a-9c55-0d2f7e6b1a90",
  "message": "Obrigada por explicar o deploy com calma.",
  "created_at": "2026-12-26T13:30:00.000Z",
  "tag": { "id": "8b1d4c37-2a9f-4e60-b3d8-5c7e9f0a1b24", "name": "Colaboração", "name_custom": "#Colaboração" },
  "sender": { "id": "c5e7a910-4b3d-4f82-8a16-7d9b0c2e4f63", "name": "Ana Exemplo" },
  "receiver": { "id": "e2f49b08-7c5a-4d13-95be-1a6c8d0f3b72", "name": "Rui Exemplo" }
}
```

Pessoas e ids são inventados. A resposta traz só o id e o nome de cada pessoa, sem e-mail nem senha. Um teste confere que este exemplo tem os mesmos campos da resposta da API.

### 📡 Contrato da API

Erros sempre no formato `{ "error": "mensagem" }`. Rotas com 🔒 exigem `Authorization: Bearer <token>`.

Descrição completa em OpenAPI 3: [docs/openapi.yaml](./docs/openapi.yaml). Abra no [Swagger Editor](https://editor.swagger.io/) (File → Import file) para ver e testar as rotas. Um teste confere que toda rota de `src/routes.ts` está no arquivo.

| Método | Rota | Corpo | Resposta |
|---|---|---|---|
| GET | `/health` | — | `200 {status}` |
| POST | `/users` | `name`, `email`, `password` (8–72) | `201 {id, name, email, admin}` — `409` se o e-mail existir, `429` com muitas contas da mesma rede |
| POST | `/login` | `email`, `password` | `200 {token, user}` — `401` se errar, `429` depois de 10 senhas erradas em 15 min |
| GET 🔒 | `/users` | — | `200 [{id, name}]` |
| POST 🔒 admin | `/tags` | `name` | `201 {id, name, name_custom}` — `403` sem admin, `409` duplicada |
| GET 🔒 | `/tags` | — | `200 [{id, name, name_custom}]` |
| POST 🔒 | `/compliments` | `tag_id`, `user_receiver`, `message` (1–500) | `201` elogio — `422` para si mesmo, `404` destinatário/tag, `429` se já enviou o mesmo hoje |
| GET 🔒 | `/users/compliments/send?page=1&limit=20` | — | `200 {items, page, limit, total}` elogios enviados, mais recentes primeiro (no mesmo segundo, pelo id) — `400` se `page` < 1 ou `limit` fora de 1–100 |
| GET 🔒 | `/users/compliments/receive?page=1&limit=20` | — | `200 {items, page, limit, total}` elogios recebidos, mais recentes primeiro (no mesmo segundo, pelo id) — `400` se `page` < 1 ou `limit` fora de 1–100 |
| GET 🔒 | `/users/compliments/summary` | — | `200 {total, tags: [{tag_id, tag, total}]}` — elogios recebidos por valor, do maior para o menor |

### ☁️ Hospedagem gratuita

- **Publicação:** Fora do ar desde a conferência de 31/10/2026; para ver o projeto, rode localmente (seção "Como executar").
- O serviço dorme após 15 min sem acesso e leva cerca de 1 min para acordar; o SQLite fica em disco temporário e volta vazio a cada reinício.
- O admin é criado na subida pelas variáveis `ADMIN_EMAIL` e `ADMIN_PASSWORD` (o plano free não tem Shell para `admin:promote`).
- Passo a passo completo: [docs/DEPLOY.md](./docs/DEPLOY.md).

### 📊 Estado do MVP & Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ANALISE.md](./docs/ANALISE.md) | Requisitos, diagnóstico (OWASP, LGPD, 3FN), rubrica e BDD |
| [docs/ARQUITETURA.md](./docs/ARQUITETURA.md) | C4, modelo de dados, contrato e ADRs |
| [docs/PLANO-DE-ACAO.md](./docs/PLANO-DE-ACAO.md) | Tarefas priorizadas por MoSCoW |
| [docs/DEPLOY.md](./docs/DEPLOY.md) | Plano de deploy gratuito no Render |

| Momento | Nota MVP | Situação |
|---|---|---|
| Antes (27/09/2026) | 3,52 | Reprovado — qualquer pessoa podia se cadastrar como admin, segredo do JWT no código e hash de senha nas respostas |
| Depois (27/09/2026) | 8,30 | Aprovado |

<p align="center">
  <img alt="Data Model" src="./.github/requisicoes.jpg" width="400px"> 
  <img alt="Data Model" src="./.github/modelo_dados.jpg" width="400px"> 
  <img alt="Data Model" src="./.github/beekeeper_visualizar_bd.jpg" width="400px"> 
</p>

#### 💻 Tecnologias

Esse projeto foi desenvolvido com as seguintes tecnologias:

- VSCode: editor de código
- [Node.js](https://nodejs.org/en/): 
- Npm, Yarn: Gerenciador de pacotes
- Insomnia: testar as requisições
- Beekeeper: Gerenciador de bd
- [Typescript](https://www.typescriptlang.org/)
- [Express](https://expressjs.com/pt-br/)
- [JSONWebToken](https://github.com/auth0/node-jsonwebtoken#readme)
- Extensão: jetbrains mono
- SQLite: banco de dados (via TypeORM)
- Linguagem SQL
- TypeORM

### 🚀 Avançar com Novas Funcionalidades 

- [ ] notificação via email com serviço de recebimento
- [ ] colocar em produção em hospedagem gratuita (Render): publicação parada desde 31/10/2026, decisão em [#16](https://github.com/douglasabnovato/valoriza/issues/16); plano em docs/DEPLOY.md
- [ ] criar um frontend

#### 🔖 Detalhes no Notion

Podemos ver mais detalhes do projeto através [desse link](https://www.notion.so/Mission-Node-js-a25b063cc195465180563951d03e2459) no Notion.  

#### 🚀 Como executar

Veja a seção [Como executar](#️-como-executar) no início deste README. As migrations rodam automaticamente ao subir a API.
 
#### 🚀 Outras produções

- [valoriza i](https://github.com/AlvesWesley/nlw-valoriza)
- [valoriza ii](https://github.com/massenandev/nlw-valoriza)

#### 📄 Licença

Esse projeto está sob a licença MIT. Veja o arquivo [LICENSE](LICENSE.md) para mais detalhes.

---  

Feito com ❤️ por Douglas A B Novato 👋🏽 [Entre em contato!](https://www.linkedin.com/in/douglasabnovato/).<br/>
Fonte do projeto: [Rocketseat - Next Level Week Together - Edição 6 na trilha Mission: Node.js](https://www.rocketseat.com.br/)
