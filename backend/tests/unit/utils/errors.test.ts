import { describe, it, expect } from 'vitest';
import {
  AppError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  TenantViolationError,
  ConflictError,
  ValidationError,
  RateLimitError,
} from '../../../src/utils/errors.js';

describe('Error Classes', () => {
  describe('AppError', () => {
    it('should create error with default values', () => {
      const error = new AppError('Test error');

      expect(error.message).toBe('Test error');
      expect(error.statusCode).toBe(400);
      expect(error.code).toBe('BAD_REQUEST');
      expect(error.isOperational).toBe(true);
      expect(error instanceof Error).toBe(true);
      expect(error instanceof AppError).toBe(true);
    });

    it('should create error with custom values', () => {
      const error = new AppError('Custom error', 500, 'CUSTOM_CODE', false);

      expect(error.message).toBe('Custom error');
      expect(error.statusCode).toBe(500);
      expect(error.code).toBe('CUSTOM_CODE');
      expect(error.isOperational).toBe(false);
    });

    it('should preserve stack trace', () => {
      const error = new AppError('Error with stack');
      expect(error.stack).toBeDefined();
      expect(error.stack).toContain('Error with stack');
    });
  });

  describe('UnauthorizedError', () => {
    it('should create with default message', () => {
      const error = new UnauthorizedError();

      expect(error.message).toBe('Unauthorized');
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe('UNAUTHORIZED');
      expect(error.isOperational).toBe(true);
    });

    it('should accept custom message', () => {
      const error = new UnauthorizedError('Token expired');

      expect(error.message).toBe('Token expired');
      expect(error.statusCode).toBe(401);
      expect(error.code).toBe('UNAUTHORIZED');
    });
  });

  describe('ForbiddenError', () => {
    it('should create with default message', () => {
      const error = new ForbiddenError();

      expect(error.message).toBe('Forbidden');
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe('FORBIDDEN');
    });

    it('should accept custom message', () => {
      const error = new ForbiddenError('Access denied to resource');

      expect(error.message).toBe('Access denied to resource');
      expect(error.statusCode).toBe(403);
    });
  });

  describe('NotFoundError', () => {
    it('should create with default resource name', () => {
      const error = new NotFoundError();

      expect(error.message).toBe('Resource not found');
      expect(error.statusCode).toBe(404);
      expect(error.code).toBe('NOT_FOUND');
    });

    it('should accept custom resource name', () => {
      const error = new NotFoundError('Cliente');

      expect(error.message).toBe('Cliente not found');
      expect(error.statusCode).toBe(404);
    });
  });

  describe('TenantViolationError', () => {
    it('should create with fixed message', () => {
      const error = new TenantViolationError();

      expect(error.message).toBe('Tenant isolation violation');
      expect(error.statusCode).toBe(403);
      expect(error.code).toBe('TENANT_VIOLATION');
    });
  });

  describe('ConflictError', () => {
    it('should create with default message', () => {
      const error = new ConflictError();

      expect(error.message).toBe('Resource already exists');
      expect(error.statusCode).toBe(409);
      expect(error.code).toBe('CONFLICT');
    });

    it('should accept custom message', () => {
      const error = new ConflictError('Email already registered');

      expect(error.message).toBe('Email already registered');
      expect(error.statusCode).toBe(409);
    });
  });

  describe('ValidationError', () => {
    it('should create with default message', () => {
      const error = new ValidationError();

      expect(error.message).toBe('Validation failed');
      expect(error.statusCode).toBe(422);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details).toBeUndefined();
    });

    it('should accept custom message and details', () => {
      const details = { field: 'email', issue: 'invalid format' };
      const error = new ValidationError('Invalid input', details);

      expect(error.message).toBe('Invalid input');
      expect(error.statusCode).toBe(422);
      expect(error.details).toEqual(details);
    });

    it('should store complex details object', () => {
      const details = {
        errors: [
          { field: 'name', message: 'Required' },
          { field: 'email', message: 'Invalid format' },
        ],
      };
      const error = new ValidationError('Validation failed', details);

      expect(error.details).toEqual(details);
    });
  });

  describe('RateLimitError', () => {
    it('should create with default message', () => {
      const error = new RateLimitError();

      expect(error.message).toBe('Too many requests');
      expect(error.statusCode).toBe(429);
      expect(error.code).toBe('RATE_LIMIT_EXCEEDED');
    });

    it('should accept custom message', () => {
      const error = new RateLimitError('Rate limit exceeded. Try again in 60 seconds.');

      expect(error.message).toBe('Rate limit exceeded. Try again in 60 seconds.');
      expect(error.statusCode).toBe(429);
    });
  });

  describe('Error inheritance', () => {
    it('all custom errors should be instances of AppError', () => {
      expect(new UnauthorizedError()).toBeInstanceOf(AppError);
      expect(new ForbiddenError()).toBeInstanceOf(AppError);
      expect(new NotFoundError()).toBeInstanceOf(AppError);
      expect(new TenantViolationError()).toBeInstanceOf(AppError);
      expect(new ConflictError()).toBeInstanceOf(AppError);
      expect(new ValidationError()).toBeInstanceOf(AppError);
      expect(new RateLimitError()).toBeInstanceOf(AppError);
    });

    it('all custom errors should be instances of Error', () => {
      expect(new UnauthorizedError()).toBeInstanceOf(Error);
      expect(new ForbiddenError()).toBeInstanceOf(Error);
      expect(new NotFoundError()).toBeInstanceOf(Error);
      expect(new TenantViolationError()).toBeInstanceOf(Error);
      expect(new ConflictError()).toBeInstanceOf(Error);
      expect(new ValidationError()).toBeInstanceOf(Error);
      expect(new RateLimitError()).toBeInstanceOf(Error);
    });
  });

  describe('Error codes', () => {
    it('should have correct codes for all error types', () => {
      const codes = [
        { error: new AppError('e'), code: 'BAD_REQUEST' },
        { error: new UnauthorizedError(), code: 'UNAUTHORIZED' },
        { error: new ForbiddenError(), code: 'FORBIDDEN' },
        { error: new NotFoundError(), code: 'NOT_FOUND' },
        { error: new TenantViolationError(), code: 'TENANT_VIOLATION' },
        { error: new ConflictError(), code: 'CONFLICT' },
        { error: new ValidationError(), code: 'VALIDATION_ERROR' },
        { error: new RateLimitError(), code: 'RATE_LIMIT_EXCEEDED' },
      ];

      for (const { error, code } of codes) {
        expect(error.code).toBe(code);
      }
    });

    it('should have correct HTTP status codes', () => {
      expect(new AppError('e').statusCode).toBe(400);
      expect(new UnauthorizedError().statusCode).toBe(401);
      expect(new ForbiddenError().statusCode).toBe(403);
      expect(new NotFoundError().statusCode).toBe(404);
      expect(new TenantViolationError().statusCode).toBe(403);
      expect(new ConflictError().statusCode).toBe(409);
      expect(new ValidationError().statusCode).toBe(422);
      expect(new RateLimitError().statusCode).toBe(429);
    });
  });
});
