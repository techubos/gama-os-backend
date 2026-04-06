import { Request, Response } from 'express';
import { TeamService } from './team.service.js';
import { AuthenticatedRequest } from '../../types/index.js';

export class TeamController {
    static async create(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const team = await TeamService.create(authReq.storeId, req.body);
        return res.status(201).json(team);
    }

    static async list(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const teams = await TeamService.list(authReq.storeId);
        return res.json(teams);
    }

    static async getById(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const team = await TeamService.getById(authReq.storeId, req.params.id as string);

        if (team.storeId !== authReq.storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }

        return res.json(team);
    }

    static async update(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const team = await TeamService.getById(authReq.storeId, req.params.id as string);

        if (team.storeId !== authReq.storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }

        const updated = await TeamService.update(authReq.storeId, req.params.id as string, req.body);
        return res.json(updated);
    }

    static async addMember(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const { userId } = req.body;
        const member = await TeamService.addMember(authReq.storeId, req.params.id as string, userId);
        return res.status(201).json(member);
    }

    static async removeMember(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const team = await TeamService.getById(authReq.storeId, req.params.id as string);

        if (team.storeId !== authReq.storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }

        await TeamService.removeMember(authReq.storeId, req.params.id as string, req.params.userId as string);
        return res.status(204).send();
    }

    static async getRanking(req: Request, res: Response) {
        const authReq = req as AuthenticatedRequest;
        const { month } = req.query;

        if (!month) {
            return res.status(400).json({ error: 'Mês é obrigatório (YYYY-MM)' });
        }

        const ranking = await TeamService.getRanking(authReq.storeId, month as string);
        return res.json(ranking);
    }
}
