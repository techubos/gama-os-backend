import { Request } from 'express';

export interface JWTPayload {
    sub: string;        // userId
    storeId: string;    // IMUTÁVEL — nunca muda no token
    role: string;
    permissions: string[];
    iat: number;
    exp: number;
    jti: string;        // JWT ID para revogação
}

export interface AuthenticatedRequest extends Request {
    user: JWTPayload;
    storeId: string;
    requestId: string;
    log: {
        info: (message: string, meta?: any) => void;
        warn: (message: string, meta?: any) => void;
        error: (message: string, meta?: any) => void;
    };
}

export interface ApiResponse<T = unknown> {
    success: boolean;
    data?: T;
    error?: {
        code: string;
        message: string;
        details?: unknown;
        correlationId?: string;
    };
    meta?: {
        page?: number;
        limit?: number;
        total?: number;
        cursor?: string;
    };
}

export { TrialStatus } from './trial.js';
export type { TrialLead, CreateTrialInput } from './trial.js';
