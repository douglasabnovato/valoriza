/*
 * CreateComplimentService · registra elogio (RN04): não para si, destinatário e tag existentes,
 * e no máximo 1 por dia do mesmo remetente, para o mesmo destinatário e a mesma tag (#14).
 */
import { ComplimentsRepositories } from "../repositories/ComplimentsRepositories";
import { UsersRepositories } from "../repositories/UsersRepositories";
import { TagsRepositories } from "../repositories/TagsRepositories";
import { AppError } from "../errors/AppError";
import { publicCompliment } from "../mappers/toPublic";

/* O "dia" é o de Brasília (UTC−3, sem horário de verão desde 2019), o da equipe que usa o app */
const FUSO_BRASILIA_MS = -3 * 60 * 60 * 1000;
const DIA_MS = 24 * 60 * 60 * 1000;

/* Data e hora no formato do SQLite (datetime('now'), em UTC): "AAAA-MM-DD HH:MM:SS" */
function formatoSqlite(data: Date) {
  return data.toISOString().slice(0, 19).replace("T", " ");
}

/* Início (inclusivo) e fim (exclusivo) do dia de Brasília que contém o instante, em UTC no formato do banco */
function janelaDoDia(agora: Date) {
  const local = new Date(agora.getTime() + FUSO_BRASILIA_MS);
  const meiaNoiteLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const inicio = new Date(meiaNoiteLocal - FUSO_BRASILIA_MS);
  return { inicio: formatoSqlite(inicio), fim: formatoSqlite(new Date(inicio.getTime() + DIA_MS)) };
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

    const complimentsRepositories = ComplimentsRepositories();
    const instante = this.agora();
    const { inicio, fim } = janelaDoDia(instante);
    const repetidos = await complimentsRepositories
      .createQueryBuilder("c")
      .where("c.user_sender = :user_sender AND c.user_receiver = :user_receiver AND c.tag_id = :tag_id", { user_sender, user_receiver, tag_id })
      .andWhere("c.created_at >= :inicio AND c.created_at < :fim", { inicio, fim })
      .getCount();
    if (repetidos > 0) {
      throw new AppError(`Você já elogiou ${receiver.name} com a tag ${tag.name} hoje. Escolha outra tag ou tente amanhã.`, 429);
    }

    /* O created_at vem do mesmo relógio da conferência. Vai como Date: o TypeORM grava em UTC.
       Um texto seria lido no fuso da máquina e gravado 3 h adiante em Brasília */
    const compliment = complimentsRepositories.create({ tag_id, user_receiver, user_sender, message, created_at: instante });
    await complimentsRepositories.save(compliment);

    compliment.tag = tag;
    compliment.userReceiver = receiver;
    return publicCompliment(compliment);
  }
}

export { CreateComplimentService, janelaDoDia };
/* fim de CreateComplimentService */
