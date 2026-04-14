import { Request, Response } from 'express';
import { SuggestionService } from './suggestion.service.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { z } from 'zod';
import { SuggestionStatus } from '@prisma/client';

export class SuggestionController {
  static async list(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const schema = z.object({
      page: z.string().transform(Number).optional(),
      limit: z.string().transform(Number).optional(),
      status: z.nativeEnum(SuggestionStatus).optional(),
      category: z.string().optional(),
      sortBy: z.enum(['recentes', 'mais_votadas'] as const).optional(),
      search: z.string().optional(),
    });

    const filters = schema.parse(req.query);
    const result = await SuggestionService.list(storeId, filters as any);
    res.json(result);
  }

  static async getMetrics(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const metrics = await SuggestionService.getMetrics(storeId);
    res.json(metrics);
  }

  static async create(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const userId = (req as AuthenticatedRequest).user.sub;
    
    const schema = z.object({
      title: z.string().min(5).max(100),
      description: z.string().min(10),
      category: z.string(),
      impact: z.string().optional(),
      timeSaved: z.string().optional()
    });

    const data = schema.parse(req.body);
    const suggestion = await SuggestionService.create(storeId, userId, data);
    res.status(201).json(suggestion);
  }

  static async vote(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const userId = (req as AuthenticatedRequest).user.sub;
    const id = req.params.id as string;

    const result = await SuggestionService.vote(storeId, userId, id);
    res.json(result);
  }

  static async addComment(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const userId = (req as AuthenticatedRequest).user.sub;
    const id = req.params.id as string;
    
    const schema = z.object({
      content: z.string().min(2)
    });

    const { content } = schema.parse(req.body);
    const comment = await SuggestionService.addComment(storeId, userId, id, content);
    res.status(201).json(comment);
  }

  static async updateStatus(req: Request, res: Response) {
    const storeId = (req as AuthenticatedRequest).storeId!;
    const userId = (req as AuthenticatedRequest).user.sub;
    const id = req.params.id as string;
    
    const schema = z.object({
      status: z.nativeEnum(SuggestionStatus)
    });

    const { status } = schema.parse(req.body);
    const updated = await SuggestionService.updateStatus(storeId, userId, id, status);
    res.json(updated);
  }
}
