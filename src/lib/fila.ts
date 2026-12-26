/*
 * fila.ts · executa tarefas uma de cada vez neste processo (o app roda numa instância só).
 */
export function criarFila() {
  let ultima: Promise<unknown> = Promise.resolve();
  return function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
    const vez = ultima.then(tarefa, tarefa);
    ultima = vez.catch(() => undefined);
    return vez;
  };
}
/* fim de fila.ts */
