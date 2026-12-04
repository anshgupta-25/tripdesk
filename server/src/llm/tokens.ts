/**
 * Token helpers. Providers report real usage; when they do not (or before a call),
 * we estimate ~4 characters per token, a standard rule of thumb for English text.
 */
import type { LLMMessage } from './types';

export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export const estimateMessagesTokens = (messages: LLMMessage[]) =>
  messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0); // +4 per message for role/format overhead

/**
 * Token-aware chunking: splits on word boundaries into ~chunkTokens pieces that overlap
 * by ~overlapTokens, so a sentence cut at a boundary still appears whole in one chunk.
 */
export function chunkByTokens(text: string, chunkTokens = 800, overlapTokens = 100): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let start = 0;
  while (start < words.length) {
    let tokens = 0;
    let end = start;
    while (end < words.length && tokens < chunkTokens) {
      tokens += estimateTokens(words[end] + ' ');
      end++;
    }
    chunks.push(words.slice(start, end).join(' '));
    if (end >= words.length) break;
    // Step back so the next chunk re-reads the last ~overlapTokens.
    let back = 0;
    let overlapStart = end;
    while (overlapStart > start + 1 && back < overlapTokens) {
      overlapStart--;
      back += estimateTokens(words[overlapStart] + ' ');
    }
    start = overlapStart;
  }
  return chunks;
}
