import { Router, Request, Response, NextFunction } from 'express';
import { validateToken, saveTestResult, finalizeDiagnostic, setPortalVisibility } from './diagnostico.service.js';
import { AppError } from '../../utils/errors.js';
import { TestResult } from './diagnostico.types.js';
import { authenticate } from '../../middleware/auth.js';
import { AuthenticatedRequest } from '../../types/index.js';

const router = Router();

/**
 * POST /api/diagnostico/validar
 * Valida token e retorna dados da OS (público, sem auth).
 */
router.post('/validar', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token } = req.body as { token: string };

    if (!token || typeof token !== 'string') {
      throw new AppError('Token é obrigatório.', 400, 'MISSING_TOKEN');
    }

    // UUID v4 format validation
    const uuidV4Regex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidV4Regex.test(token)) {
      throw new AppError('Token com formato inválido.', 400, 'INVALID_TOKEN_FORMAT');
    }

    const result = await validateToken(token);

    res.json(result);
  } catch (e) {
    next(e);
  }
});

/**
 * POST /api/diagnostico/:serviceOrderId/test/:testId
 * Salva resultado de um teste específico (incremental).
 */
router.post('/:serviceOrderId/test/:testId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serviceOrderId, testId } = req.params;
    const { token, result } = req.body as { token: string; result: TestResult };

    if (!token || typeof token !== 'string') {
      throw new AppError('Token é obrigatório.', 400, 'MISSING_TOKEN');
    }

    if (!result || !result.status) {
      throw new AppError('result é obrigatório com status.', 400, 'INVALID_RESULT');
    }

    // Validar que testId é string simples (sem injeção)
    if (!/^[a-z]+\.[a-zA-Z]+$/.test(testId as string)) {
      throw new AppError('testId inválido.', 400, 'INVALID_TEST_ID');
    }

    await saveTestResult(serviceOrderId as string, testId as string, token, result);

    res.json({ saved: true });
  } catch (e) {
    next(e);
  }
});

/**
 * POST /api/diagnostico/:serviceOrderId/finalizar
 * Finaliza diagnóstico e marca como COMPLETED.
 */
router.post('/:serviceOrderId/finalizar', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serviceOrderId } = req.params;
    const { token } = req.body as { token: string };

    if (!token || typeof token !== 'string') {
      throw new AppError('Token é obrigatório.', 400, 'MISSING_TOKEN');
    }

    const result = await finalizeDiagnostic(serviceOrderId as string, token);

    res.json(result);
  } catch (e) {
    next(e);
  }
});

/**
 * PATCH /api/diagnostico/:serviceOrderId/visibility
 * Altera visibilidade no portal do cliente (requer auth — storeId do JWT).
 */
router.patch('/:serviceOrderId/visibility', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serviceOrderId } = req.params;
    const { visible } = req.body as { visible: boolean };
    const userId = (req as AuthenticatedRequest).user?.sub;
    const userStoreId = (req as AuthenticatedRequest).user?.storeId;

    if (typeof visible !== 'boolean') {
      throw new AppError('visible é obrigatório (boolean).', 400, 'INVALID_VISIBILITY');
    }

    if (!userId || !userStoreId) {
      throw new AppError('Não autenticado.', 401, 'UNAUTHORIZED');
    }

    const result = await setPortalVisibility(serviceOrderId as string, visible, userId, userStoreId);

    res.json({ visible: result });
  } catch (e) {
    next(e);
  }
});

export { router as diagnosticoRoutes };
