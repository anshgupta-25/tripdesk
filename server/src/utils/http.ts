/**
 * HTTP error helpers. Every failure ends up in errorHandler, which logs it and
 * returns a clear JSON message: { error: string, details?: unknown }.
 */
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';

/** Throw this anywhere in a route/service to return a specific status + message. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export const apiNotFound: RequestHandler = (req, res) => {
  res.status(404).json({ error: `No API route for ${req.method} ${req.originalUrl}` });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const where = `${req.method} ${req.originalUrl}`;

  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    console.warn(`[400] ${where} validation failed`, details);
    res.status(400).json({ error: 'Some fields are invalid.', details });
    return;
  }
  if (err instanceof HttpError) {
    console.warn(`[${err.status}] ${where} ${err.message}`);
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }
  // Malformed JSON body (thrown by express.json()).
  if (err?.type === 'entity.parse.failed') {
    console.warn(`[400] ${where} malformed JSON body`);
    res.status(400).json({ error: 'Request body is not valid JSON.' });
    return;
  }

  console.error(`[500] ${where}`, err);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
};
