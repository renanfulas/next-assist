import { EventEmitter } from "node:events";

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

export function notificarConversa(conversaId: string): void {
  emitter.emit(conversaId);
}
export function ouvirConversa(conversaId: string, listener: () => void): () => void {
  emitter.on(conversaId, listener);
  return () => emitter.off(conversaId, listener);
}
