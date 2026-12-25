import { Response } from 'express';
import { ApiResponse } from '../types/index';

export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode: number = 200,
  meta?: ApiResponse['meta']
): Response {
  const response: ApiResponse<T> = {
    success: true,
    data,
    ...(meta && { meta }),
  };
  return res.status(statusCode).json(response);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
): Response {
  const errorBody: NonNullable<ApiResponse['error']> = { code, message };
  if (details && process.env.NODE_ENV !== 'production') {
    errorBody.details = details;
  }
  const response: ApiResponse = {
    success: false,
    error: errorBody,
  };
  return res.status(statusCode).json(response);
}

export function sendPaginated<T>(
  res: Response,
  data: T[],
  total: number,
  page: number,
  limit: number,
  cursor?: string
): Response {
  return sendSuccess(res, data, 200, {
    total,
    page,
    limit,
    cursor,
  });
}
