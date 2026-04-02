import { Request, Response } from 'express';
import { TeamService } from './team.service.js';

export class TeamController {
    static async create(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const team = await TeamService.create(storeId, req.body);
        return res.status(201).json(team);
    }

    static async list(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const teams = await TeamService.list(storeId);
        return res.json(teams);
    }

    static async getById(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const team = await TeamService.getById(storeId, req.params.id as string);
        
        if (team.storeId !== storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }
        
        return res.json(team);
    }

    static async update(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const team = await TeamService.getById(storeId, req.params.id as string);
        
        if (team.storeId !== storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }

        const updated = await TeamService.update(storeId, req.params.id as string, req.body);
        return res.json(updated);
    }

    static async addMember(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const { userId } = req.body;
        const member = await TeamService.addMember(storeId, req.params.id as string, userId);
        return res.status(201).json(member);
    }

    static async removeMember(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const team = await TeamService.getById(storeId, req.params.id as string);

        if (team.storeId !== storeId) {
            return res.status(403).json({ error: 'Acesso negado' });
        }

        await TeamService.removeMember(storeId, req.params.id as string, req.params.userId as string);
        return res.status(204).send();
    }

    static async getRanking(req: Request, res: Response) {
        const { storeId } = (req as any).user;
        const { month } = req.query;
        
        if (!month) {
            return res.status(400).json({ error: 'Mês é obrigatório (YYYY-MM)' });
        }

        const ranking = await TeamService.getRanking(storeId, month as string);
        return res.json(ranking);
    }
}
