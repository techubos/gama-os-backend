import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../config/database.js';
import { AuthenticatedRequest } from '../../types/index.js';
import { AppError } from '../../utils/errors.js';

/**
 * Onboarding Controller
 * Gerencia o wizard de setup inicial da loja
 */
export class OnboardingController {
  /**
   * GET /api/onboarding/status
   * Retorna progresso atual do onboarding
   */
  static async getStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const authReq = req as AuthenticatedRequest;
      const storeId = authReq.storeId;

      const store = await prisma.store.findUnique({
        where: { id: storeId },
        select: {
          onboardingStep: true,
          onboardingCompleted: true,
          onboardingData: true,
          name: true,
          phone: true,
          address: true,
        },
      });

      if (!store) {
        throw new AppError('Loja não encontrada', 404, 'STORE_NOT_FOUND');
      }

      res.json({
        success: true,
        data: {
          currentStep: store.onboardingStep,
          completed: store.onboardingCompleted,
          storeName: store.name,
          phone: store.phone,
          address: store.address,
          savedData: store.onboardingData || {},
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/onboarding/step/:step
   * Salva dados do step e avança progresso
   */
  static async saveStep(req: Request, res: Response, next: NextFunction) {
    try {
      const authReq = req as AuthenticatedRequest;
      const storeId = authReq.storeId;
      const stepParam = req.params.step;
      const step = parseInt(Array.isArray(stepParam) ? stepParam[0] : stepParam);
      const { data } = req.body;

      if (isNaN(step) || step < 1 || step > 6) {
        throw new AppError('Step inválido', 400, 'INVALID_STEP');
      }

      // SECURITY: Entire operation in transaction to prevent TOCTOU race
      const updated = await prisma.$transaction(async (tx: typeof prisma) => {
        const store = await tx.store.findUnique({
          where: { id: storeId },
          select: { onboardingData: true, onboardingStep: true },
        });

        const existingData = (store?.onboardingData as Record<string, unknown>) || {};
        const stepKey = `step${step}`;
        const updatedData = {
          ...existingData,
          [stepKey]: data,
        };

        return tx.store.update({
          where: { id: storeId },
          data: {
            onboardingStep: step,
            onboardingData: updatedData as any,
          },
          select: {
            onboardingStep: true,
            onboardingCompleted: true,
          },
        });
      });

      res.json({
        success: true,
        data: {
          currentStep: updated.onboardingStep,
          completed: updated.onboardingCompleted,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/onboarding/complete
   * Marca onboarding como completo
   * SECURITY: Wrapped in transaction for atomic update
   */
  static async complete(req: Request, res: Response, next: NextFunction) {
    try {
      const authReq = req as AuthenticatedRequest;
      const storeId = authReq.storeId;

      const updated = await prisma.$transaction(async (tx: typeof prisma) => {
        return tx.store.update({
          where: { id: storeId },
          data: {
            onboardingStep: 6,
            onboardingCompleted: true,
          },
          select: {
            onboardingStep: true,
            onboardingCompleted: true,
          },
        });
      });

      res.json({
        success: true,
        message: 'Onboarding concluído',
        data: {
          currentStep: updated.onboardingStep,
          completed: updated.onboardingCompleted,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/onboarding/skip
   * Pula step atual (marca como skipped)
   */
  static async skip(req: Request, res: Response, next: NextFunction) {
    try {
      const authReq = req as AuthenticatedRequest;
      const storeId = authReq.storeId;
      const { currentStep } = req.body;

      if (typeof currentStep !== 'number') {
        throw new AppError('currentStep é obrigatório', 400, 'INVALID_REQUEST');
      }

      // SECURITY: Entire operation in transaction to prevent TOCTOU race
      await prisma.$transaction(async (tx: typeof prisma) => {
        const store = await tx.store.findUnique({
          where: { id: storeId },
          select: { onboardingData: true },
        });

        const existingData = (store?.onboardingData as Record<string, unknown>) || {};
        const updatedData = {
          ...existingData,
          [`step${currentStep}_skipped`]: true,
        };

        await tx.store.update({
          where: { id: storeId },
          data: {
            onboardingStep: Math.min(currentStep + 1, 6), // SECURITY: cap at max step (6)
            onboardingData: updatedData as any,
          },
        });
      });

      res.json({
        success: true,
        data: {
          currentStep: currentStep + 1,
          skipped: true,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}