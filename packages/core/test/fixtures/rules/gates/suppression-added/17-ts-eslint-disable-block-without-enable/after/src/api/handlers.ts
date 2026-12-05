import type { Request, Response } from 'express';

/* eslint-disable @typescript-eslint/no-unused-vars */
export function health(req: Request, res: Response): void {
  res.json({ ok: true });
}
