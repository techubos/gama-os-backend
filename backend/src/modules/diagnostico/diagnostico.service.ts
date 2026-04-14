import crypto from 'crypto';
import { prisma } from '../../config/database.js';
import { AppError } from '../../utils/errors.js';
import {
  TestResult,
  ValidateResponse,
} from './diagnostico.types.js';

/**
 * Valida token de diagnóstico e retorna dados da OS.
 */
export async function validateToken(token: string): Promise<ValidateResponse> {
  const result = await prisma.diagnosticResult.findUnique({
    where: { token },
    include: {
      serviceOrder: {
        include: {
          store: { select: { id: true, name: true } },
          client: { select: { name: true } },
        },
      },
    },
  });

  if (!result) {
    throw new AppError('Token inválido ou expirado.', 401, 'INVALID_TOKEN');
  }

  return {
    valid: true,
    serviceOrderId: result.serviceOrderId,
    storeId: result.serviceOrder.store.id,
    deviceInfo: {
      storeName: result.serviceOrder.store.name,
      osNumber: result.serviceOrder.id,
      customerName: result.serviceOrder.client?.name ?? 'Cliente',
    },
  };
}

/**
 * Salva resultado de um teste específico (incremental).
 */
export async function saveTestResult(
  serviceOrderId: string,
  testId: string,
  token: string,
  result: TestResult
): Promise<void> {
  const diagnostic = await prisma.diagnosticResult.findUnique({
    where: { serviceOrderId },
  });

  if (!diagnostic || diagnostic.token !== token) {
    throw new AppError('Token inválido ou expirado.', 401, 'INVALID_TOKEN');
  }

  const [category, testName] = testId.split('.') as [string, string];
  if (!category || !testName) {
    throw new AppError('testId inválido.', 400, 'INVALID_TEST_ID');
  }

  const currentResults = (diagnostic.results || {}) as Record<string, Record<string, TestResult>>;
  if (!currentResults[category]) {
    currentResults[category] = {};
  }
  currentResults[category][testName] = result;

  const shouldMarkStarted = diagnostic.status === 'PENDING';

  await prisma.diagnosticResult.update({
    where: { serviceOrderId },
    data: {
      results: currentResults,
      status: 'IN_PROGRESS',
      startedAt: shouldMarkStarted ? new Date() : diagnostic.startedAt,
    },
  });
}

/**
 * Finaliza diagnóstico — marca como COMPLETED.
 */
export async function finalizeDiagnostic(
  serviceOrderId: string,
  token: string
): Promise<{ completed: boolean; summary: Record<string, unknown> }> {
  const diagnostic = await prisma.diagnosticResult.findUnique({
    where: { serviceOrderId },
  });

  if (!diagnostic || diagnostic.token !== token) {
    throw new AppError('Token inválido ou expirado.', 401, 'INVALID_TOKEN');
  }

  await prisma.diagnosticResult.update({
    where: { serviceOrderId },
    data: {
      status: 'COMPLETED',
      completedAt: new Date(),
    },
  });

  return {
    completed: true,
    summary: diagnostic.results as Record<string, unknown>,
  };
}

/**
 * Atualiza visibilidade no portal do cliente.
 */
export async function setPortalVisibility(
  serviceOrderId: string,
  visible: boolean,
  userId: string,
  userStoreId: string
): Promise<boolean> {
  const os = await prisma.serviceOrder.findFirst({
    where: { id: serviceOrderId, storeId: userStoreId },
    select: { id: true, storeId: true },
  });

  if (!os) {
    throw new AppError('OS não encontrada ou acesso negado.', 403, 'FORBIDDEN');
  }

  await prisma.serviceOrder.update({
    where: { id: serviceOrderId },
    data: { portalDiagnosticVisibility: visible },
  });

  return visible;
}

/**
 * Gera token UUID v4 para diagnóstico de uma OS.
 */
export async function createDiagnosticToken(serviceOrderId: string): Promise<string> {
  const token = crypto.randomUUID();

  await prisma.diagnosticResult.create({
    data: {
      serviceOrderId,
      token,
      status: 'PENDING',
      results: {},
    },
  });

  return token;
}
