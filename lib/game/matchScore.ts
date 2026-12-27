import { z } from "zod";

export const matchScoreSchema = z.number().finite().min(0).max(1_000_000);

export function scoreFromLength(length: number, startingLength: number) {
  return Math.max(0, length - startingLength);
}