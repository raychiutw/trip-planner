const SAVE_LIMIT_MS = 1200;

/** 1.2 秒只停止等待；逾時、離線與失敗都留在原處，由使用者重試或明確捨棄。 */
export function cappedSave(task: Promise<boolean>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    task.catch(() => false),
    new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), SAVE_LIMIT_MS); }),
  ]).finally(() => clearTimeout(timer));
}
