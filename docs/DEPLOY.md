# Deploy · Valoriza API

Plano de ação para publicar a API em hospedagem gratuita.

> **Situação em 18/11/2026: publicação parada.** A API está fora do ar desde a conferência de 31/10/2026. `curl -sI https://valoriza-api.onrender.com/health`, 18/11/2026 20h11: HTTP 404 com `x-render-routing: no-server` (não há serviço no Render). Publicar de novo ou não é decisão do responsável ([#16](https://github.com/douglasabnovato/valoriza/issues/16)). Para usar a API, rode localmente (README, seção "Como executar"). O plano abaixo fica como registro de como publicar.

## 1. Desafio

Colocar no ar, sem custo, uma API Express + TypeORM + SQLite com login JWT e papel de admin, **sem publicar os dados reais** que estão no histórico do Git.

## 2. Conteúdo

### Decisão de hospedagem

| Opção | Resultado |
|---|---|
| **Render, web service free (escolhida)** | Mesmo padrão dos outros projetos Node do portfólio; Blueprint versionado; disco temporário é aceitável para demonstração |
| alwaysdata (free, 100 MB, disco persistente) | Mantém os dados, mas o deploy é manual (SSH/Git) e foge do padrão do portfólio |
| Render + banco gerenciado | Exigiria trocar SQLite por Postgres (mudança estrutural, fora do escopo do deploy) |

### O que foi ajustado no código para produção

| Mudança | Arquivo | Por quê |
|---|---|---|
| Admin garantido na subida por `ADMIN_EMAIL` e `ADMIN_PASSWORD` | `src/database/seedAdmin.ts`, `src/server.ts`, `src/config.ts` | O plano free não tem Shell para `npm run admin:promote` e o banco volta vazio a cada reinício |
| Teste do seed (cria, promove, ignora sem variáveis) | `tests/api.test.ts` | Eram 9 testes na época; hoje `npm test` roda 17 (18/11/2026) |
| Variáveis novas documentadas | `.env.example` | Contrato do ambiente |
| Blueprint do Render | `render.yaml` | Infraestrutura como código |
| Seção de hospedagem e link para este plano | `README.md` | Porta de entrada do projeto |

Verificação feita antes da entrega: `npm ci` limpo, 9 testes passando, `typecheck` e `build` ok, e subida em modo produção (`/health`, login do admin e criação de tag).

### Pontos de atenção (LGPD e segurança)

- **O `src/database/database.sqlite` saiu do Git em 02/11/2026 (PR #9), mas segue no histórico** em 5 versões; a maior tem 9 usuários. Não dá para afirmar se os registros são reais ou de teste (conferência de 10/11/2026 no `docs/MVP.md`, critério 9). Limpar o histórico ou aceitar o risco é decisão do responsável ([#11](https://github.com/douglasabnovato/valoriza/issues/11)). Tirar do índice não apaga do histórico: quem clonar o repositório público ainda acessa os commits antigos.
- As 11 vulnerabilidades do `npm audit` da época foram resolvidas com o `typeorm` 1 e o `jsonwebtoken` 9 (PR #9 e #10). `npm audit --omit=dev`, 18/11/2026: 0 vulnerabilidades.

### Limitações conhecidas do plano gratuito

- O serviço dorme após 15 min sem acesso e leva cerca de 1 min para acordar.
- O SQLite fica em `/tmp`: usuários, tags e elogios somem a cada deploy ou reinício; só o admin volta sozinho.
- As 750 horas gratuitas por mês são da conta inteira do Render, somando todos os serviços.

## 3. Solução (passo a passo)

### Etapa 0 · Proteger os dados reais (antes de qualquer push)

Escolha **uma** das opções:

1. **Mais simples:** deixar o repositório **privado** no GitHub (Settings → General → Danger Zone → Change visibility). O Render funciona com repositório privado.
2. **Para manter público:** limpar o histórico com `git filter-repo`:
   1. `pip install git-filter-repo`
   2. Fazer um clone novo só para a limpeza: `git clone --mirror https://github.com/douglasabnovato/valoriza.git valoriza-limpeza && cd valoriza-limpeza`
   3. `git filter-repo --invert-paths --path src/database/database.sqlite`
   4. `git push --force --mirror`
   5. Voltar para a pasta de trabalho e sincronizar: `git fetch origin && git reset --hard origin/<sua-branch>` (faça isso só depois de commitar e empurrar as mudanças da Etapa 2, ou rode a limpeza depois da Etapa 2).

### Etapa 1 · Validar localmente (Git Bash)

1. Entrar na pasta do clone (`cd valoriza`)
2. `npm ci`
3. `npm run typecheck && npm test && npm run build` (esperado: todos passando)

### Etapa 2 · Subir para o GitHub

> Já feita: o banco e os rascunhos saíram do Git em 02/11/2026 (PR #9) e 06/11/2026 (PR #17). Os passos ficam como registro.

1. `git rm --cached src/database/database.sqlite` (o arquivo continua na sua máquina, só sai do Git)
2. `git rm testtypescript.ts testtypescript.js` (arquivos de rascunho)
3. `git status` (não podem aparecer `.env`, `dist/` nem `*.sqlite`)
4. `git add -A`
5. `git commit -m "feat(deploy): seed de admin por ambiente, blueprint do Render e plano de deploy"`
6. `git push`

### Etapa 3 · Criar o serviço no Render

1. Entrar em **render.com** com a conta do GitHub e autorizar o repositório `valoriza`.
2. **New → Blueprint** e escolher `douglasabnovato/valoriza`.
3. O Render pede os valores marcados como `sync: false`:
   - `ADMIN_EMAIL`: e-mail do admin da demonstração (ex.: `admin@valoriza.dev`).
   - `ADMIN_PASSWORD`: senha com no mínimo 8 caracteres (não reutilize senha pessoal).
4. Conferir o serviço `valoriza-api`, plano **Free**, e clicar em **Apply**.
5. Acompanhar **Logs** até aparecer `Admin do ambiente criado.` e `Valoriza API em http://localhost:10000`.

### Etapa 4 · Conferir no ar (Git Bash)

1. `URL=https://valoriza-api.onrender.com`
2. `curl $URL/health` → `{"status":"ok"}`
3. Login do admin:
   `curl -s -X POST $URL/login -H "Content-Type: application/json" -d '{"email":"admin@valoriza.dev","password":"<sua senha>"}'` → copiar o `token`
4. Criar uma tag:
   `curl -s -X POST $URL/tags -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d '{"name":"Inovação"}'` → `201`
5. Cadastro público com `"admin": true` deve voltar `admin: false`.
6. `curl $URL/users` sem token → `401`.

### Etapa 4b · Conferir o endereço de quem acessa (duas redes)

O limite de senhas erradas conta por endereço de rede. A API lê esse endereço com `trust proxy = 1` (`src/app.ts`), que só está certo se houver um intermediário entre a pessoa e a API. Só dá para conferir no ar. Faça os três passos em menos de 15 minutos, com um e-mail inventado.

1. **No Wi-Fi**, erre a senha 11 vezes:
   `for i in $(seq 11); do curl -s -o /dev/null -w "%{http_code} " -X POST $URL/login -H "Content-Type: application/json" -d '{"email":"rede@exemplo.test","password":"senha-errada-1"}'; done; echo`
   Esperado: dez `401` e um `429`.
2. **Ainda no Wi-Fi**, tente inventar outro endereço:
   `curl -s -o /dev/null -w "%{http_code}\n" -X POST $URL/login -H "X-Forwarded-For: 203.0.113.9" -H "Content-Type: application/json" -d '{"email":"rede@exemplo.test","password":"senha-errada-1"}'`
   Esperado: `429`. Se vier `401`, qualquer pessoa escolhe o próprio endereço e fura o limite.
3. **Na internet do celular** (Wi-Fi do computador ligado ao roteador do celular), abra um Git Bash, defina `URL` de novo e repita o comando do passo 2 sem o `X-Forwarded-For`.
   Esperado: `401`. Se vier `429`, a API vê as duas redes como uma só, e uma pessoa pode bloquear o login de todas.

Se o passo 2 ou o 3 der errado, não divulgue o endereço. O número em `trust proxy` precisa ser igual ao de intermediários; mude, publique e repita os três passos.

### Banco antigo com dados a corrigir

Só acontece ao subir a API com um banco criado antes da migration `HardenSchema`. Um banco novo não passa por isto.

A migration confere os dados antes de mudar qualquer tabela. Se achar um caso destes, ela para, e o banco fica como estava:

| A mensagem diz | O que é | O que fazer |
|---|---|---|
| e-mails repetidos | o mesmo e-mail, sem contar maiúsculas e espaços nas pontas | Ver qual conta a pessoa usa. Corrigir o e-mail da outra ou apagá-la. Os elogios da conta apagada continuam lá: passe-os para a conta que fica ou apague-os também. |
| e-mails inválidos | vazio, sem `@` ou sem nada antes ou depois dele | Corrigir o e-mail: com ele assim, a pessoa não entra. |
| contas sem nome | vazio, ou só com espaços e tabs | Preencher o nome. |
| contas com nome acima de 120 letras | o limite do app | Encurtar o nome. |
| contas sem senha | sem senha gravada, a pessoa não entra | Gravar o resumo bcrypt de uma senha provisória e avisar a pessoa, ou apagar a conta. |
| tags repetidas | a mesma tag, sem contar maiúsculas e espaços nas pontas | Passar os elogios para uma delas e apagar a outra. |
| tags sem nome | vazio, ou só com espaços e tabs | Preencher o nome, ou apagar se nenhum elogio usa. |
| tags com nome acima de 50 letras | o limite do app | Encurtar o nome. |
| elogios inválidos | sem mensagem, para si mesmo, ou com pessoa ou tag que não existe | Corrigir, ou apagar o elogio. |
| elogios com mais de 500 letras | o limite do app | Encurtar com quem escreveu, ou apagar. |
| data vazia ou inválida, em contas, tags ou elogios | sem data, sem começar com `AAAA-MM-DD`, ou com mês, dia ou hora fora da faixa, como mês 13, dia 32 ou hora 25 | Gravar a data certa. Se ninguém souber, escolher uma data antiga, para o elogio não aparecer como novo. |

Um dia que falta só naquele mês, como 31/02, passa e fica como está. O app grava a data sozinho, então isso só viria de uma edição à mão, e nada se perde.

A mensagem no log mostra quantos ids achou e até 20 deles por tipo, sem e-mail, nome nem texto de elogio. Ela não junta contas sozinha, porque isso poderia dar a uma pessoa o acesso de outra.

1. Guarde uma cópia do arquivo do banco.
2. Abra a cópia só para leitura e veja as linhas dos ids citados.
3. Decida caso a caso pela tabela acima e corrija no banco. Ao apagar uma conta ou uma tag, apague também os elogios ligados a ela: no banco antigo eles ficam, e a migration para neles.
4. Suba a API de novo. Se ainda houver algum caso, ela para e mostra os que faltam.

**O que a migration muda de propósito**, sem perder dado:

- tira espaços, tabs e quebras de linha das pontas do nome, da tag, do e-mail e da mensagem;
- põe o e-mail em minúsculas;
- troca `admin` vazio por 0. Vazio já não dava acesso de admin.

### Etapa 5 · Fechar

1. Se a URL real for diferente de `https://valoriza-api.onrender.com`, corrigir no `README.md`, commit e push (o Render publica sozinho).
2. No GitHub, **About → Website**: colar a URL do `/health`.
