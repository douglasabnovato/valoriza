/*
 * CreateTagService · cadastra tag com nome único (RN03).
 */
import { criarFila } from "../lib/fila";
import { TagsRepositories } from "../repositories/TagsRepositories";
import { AppError } from "../errors/AppError";
import { publicTag } from "../mappers/toPublic";
import { semCerquilha } from "../validation/schemas";

/* Mesma chave para "Inovação" e "INOVAÇÃO": o lower() e o NOCASE do SQLite só tratam letras sem acento.
   Uma tag antiga gravada como "#foco" também conta como "foco". */
export function chaveDaTag(name: string) {
  return semCerquilha(name.trim()).normalize("NFC").toLocaleLowerCase("pt-BR");
}

/* Conferir e gravar, uma tag por vez: dois cadastros iguais ao mesmo tempo não passam juntos. */
const naFila = criarFila();

class CreateTagService {
  execute(name: string) {
    return naFila(() => this.criar(name));
  }

  /* Cria a tag; o índice único do banco segue como segunda barreira. */
  private async criar(name: string) {
    const tagsRepositories = TagsRepositories();

    const chave = chaveDaTag(name);
    const existing = (await tagsRepositories.find()).some((tag) => chaveDaTag(tag.name) === chave);
    if (existing) {
      throw new AppError("Esta tag já existe.", 409);
    }

    const tag = tagsRepositories.create({ name });
    try {
      await tagsRepositories.save(tag);
    } catch (error) {
      if (String((error as Error).message).includes("UNIQUE")) {
        throw new AppError("Esta tag já existe.", 409);
      }
      throw error;
    }
    return publicTag(tag);
  }
}

export { CreateTagService };
/* fim de CreateTagService */
