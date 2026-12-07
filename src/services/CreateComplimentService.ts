/*
 * CreateComplimentService · registra elogio (RN04): não para si, destinatário e tag existentes,
 * e no máximo 1 por dia do mesmo remetente, para o mesmo destinatário e a mesma tag (#14).
 */
import { getDataSource } from "../database";
import { Compliment } from "../entities/Compliment";
import { UsersRepositories } from "../repositories/UsersRepositories";
import { TagsRepositories } from "../repositories/TagsRepositories";
import { AppError } from "../errors/AppError";
import { publicCompliment } from "../mappers/toPublic";

/* O "dia" é o de Brasília, o da equipe que usa o app. O Intl segue o fuso oficial,
   também se o horário de verão voltar (até 2019 o deslocamento era de -2 h no verão) */
const FUSO = "America/Sao_Paulo";
const relogioDeBrasilia = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/* Ano, mês, dia, hora, minuto e segundo do instante no relógio de Brasília */
function partesEmBrasilia(instante: Date) {
  const p = Object.fromEntries(relogioDeBrasilia.formatToParts(instante).map((x) => [x.type, Number(x.value)]));
  return { ano: p.year, mes: p.month, dia: p.day, hora: p.hour, minuto: p.minute, segundo: p.second };
}

/* Quanto o relógio de Brasília está à frente do UTC no instante, em ms (-3 h hoje) */
function deslocamento(instante: Date) {
  const p = partesEmBrasilia(instante);
  return Date.UTC(p.ano, p.mes - 1, p.dia, p.hora, p.minuto, p.segundo) - Math.floor(instante.getTime() / 1000) * 1000;
}

/* O instante UTC da 0h de Brasília da data (ano, mês, dia), com o deslocamento daquela hora */
function meiaNoiteEmBrasilia(ano: number, mes: number, dia: number) {
  const comoUtc = Date.UTC(ano, mes - 1, dia);
  return new Date(comoUtc - deslocamento(new Date(comoUtc - deslocamento(new Date(comoUtc)))));
}

/* Data e hora no formato do SQLite (datetime('now'), em UTC): "AAAA-MM-DD HH:MM:SS" */
function formatoSqlite(data: Date) {
  return data.toISOString().slice(0, 19).replace("T", " ");
}

/* Início (inclusivo) e fim (exclusivo) do dia de Brasília que contém o instante, em UTC no formato do banco */
function janelaDoDia(agora: Date) {
  const { ano, mes, dia } = partesEmBrasilia(agora);
  return { inicio: formatoSqlite(meiaNoiteEmBrasilia(ano, mes, dia)), fim: formatoSqlite(meiaNoiteEmBrasilia(ano, mes, dia + 1)) };
}

/*
 * Fila das gravações de elogio: uma de cada vez neste processo. O app roda numa instância só,
 * com 1 conexão SQLite compartilhada; nela, um BEGIN IMMEDIATE não separa 2 pedidos, porque os
 * 2 usam a mesma conexão (e o TypeORM recusa a 2ª transação aberta ao mesmo tempo). A fila
 * garante que a conferência e a gravação de um pedido terminem antes das do próximo.
 */
let filaDeGravacao: Promise<unknown> = Promise.resolve();
function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const vez = filaDeGravacao.then(tarefa, tarefa);
  filaDeGravacao = vez.catch(() => undefined);
  return vez;
}

interface IComplimentRequest {
  tag_id: string;
  user_sender: string;
  user_receiver: string;
  message: string;
}

class CreateComplimentService {
  /* O relógio entra pelo construtor para os testes controlarem a data. */
  constructor(private readonly agora: () => Date = () => new Date()) {}

  /* Valida as regras e grava o elogio. */
  async execute({ tag_id, user_sender, user_receiver, message }: IComplimentRequest) {
    if (user_sender === user_receiver) {
      throw new AppError("Não é possível elogiar a si mesmo.", 422);
    }

    const [receiver, tag] = await Promise.all([
      UsersRepositories().findOneBy({ id: user_receiver }),
      TagsRepositories().findOneBy({ id: tag_id }),
    ]);
    if (!receiver) throw new AppError("Destinatário não encontrado.", 404);
    if (!tag) throw new AppError("Tag não encontrada.", 404);

    const instante = this.agora();
    const { inicio, fim } = janelaDoDia(instante);
    /* A conferência e a gravação, na fila e numa transação: 2 pedidos iguais ao mesmo tempo gravam 1 */
    const compliment = await naFila(() => getDataSource().transaction(async (manager) => {
      const repositorio = manager.getRepository(Compliment);
      const repetidos = await repositorio
        .createQueryBuilder("c")
        .where("c.user_sender = :user_sender AND c.user_receiver = :user_receiver AND c.tag_id = :tag_id", { user_sender, user_receiver, tag_id })
        .andWhere("c.created_at >= :inicio AND c.created_at < :fim", { inicio, fim })
        .getCount();
      if (repetidos > 0) {
        throw new AppError(`Você já elogiou ${receiver.name} com a tag ${tag.name} hoje. Escolha outra tag ou tente amanhã.`, 429);
      }
      /* O created_at vem do mesmo relógio da conferência. Vai como Date: o TypeORM grava em UTC.
         Um texto seria lido no fuso da máquina e gravado 3 h adiante em Brasília */
      const novo = repositorio.create({ tag_id, user_receiver, user_sender, message, created_at: formatoSqlite(instante) as unknown as Date });
      return repositorio.save(novo);
    }));

    compliment.tag = tag;
    compliment.userReceiver = receiver;
    return publicCompliment(compliment);
  }
}

export { CreateComplimentService, janelaDoDia };
/* fim de CreateComplimentService */
