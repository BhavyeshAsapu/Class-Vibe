import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { sendError } from '../utils/response';

/**
 * Middleware factory that validates request body, query, or params against a Zod schema
 */
export function validate(
  schema: ZodSchema,
  source: 'body' | 'query' | 'params' = 'body'
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const errors = (result.error as ZodError).flatten();
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'Invalid request data',
        errors.fieldErrors
      );
      return;
    }

    // Replace with validated/transformed data
    req[source] = result.data;
    next();
  };
}
