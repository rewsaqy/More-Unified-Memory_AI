import type { Response } from 'express';
import { z } from 'zod';

/**
 * Phase 7: strict input validation for every REST route. Malformed input is
 * rejected with `400 { error, code: 'VALIDATION_ERROR', details[] }` — never a
 * stack trace or raw internal error.
 */

export const idSchema = z.string().min(1).max(200);
export const topicKeySchema = z
  .string()
  .min(1)
  .max(200)
  .refine((v) => !/[\u0000-\u001f\u007f]/.test(v), 'must not contain control characters');
export const actorSchema = z.string().min(1).max(200);
export const textSchema = z.string().max(4000);
export const memoryContentSchema = z.union([z.string(), z.record(z.string(), z.unknown())]);
export const syncModeSchema = z.enum(['Follow Main', 'Pinned Snapshot', 'Manual Sync']);
export const resolutionSchema = z.enum([
  'Keep Main',
  'Accept Branch',
  'Combine / Edit Manual',
  'Keep Isolated',
]);
export const ttlSecondsSchema = z.number().int().min(1).max(86_400);
export const booleanQuerySchema = z.enum(['true', 'false']).optional();

export interface ValidationErrorBody {
  error: string;
  code: 'VALIDATION_ERROR';
  details: Array<{ path: string; message: string }>;
}

/** Parses `data`; on failure sends a structured 400 and returns `undefined`. */
export function validate<T extends z.ZodTypeAny>(
  schema: T,
  data: unknown,
  res: Response,
  where: 'body' | 'query' | 'params' = 'body'
): z.infer<T> | undefined {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const body: ValidationErrorBody = {
    error: `Invalid request ${where}`,
    code: 'VALIDATION_ERROR',
    details: result.error.issues.map((issue) => ({
      path: [where, ...issue.path.map(String)].join('.'),
      message: issue.message,
    })),
  };
  res.status(400).json(body);
  return undefined;
}

/** Message of an engine error, safe to return (engine errors never carry secrets). */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unexpected error';
}
