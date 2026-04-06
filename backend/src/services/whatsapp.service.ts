import { logger } from '../config/logger.js';

interface WhatsAppMessage {
  phone: string;
  message: string;
}

interface EvolutionAPIResponse {
  key?: {
    id: string;
  };
  status?: string;
}

/**
 * Placeholder WhatsApp service for GAMA OS
 * Ready for Evolution API integration when configured
 *
 * Environment variables needed for real integration:
 * - EVOLUTION_API_URL: Base URL of Evolution API instance
 * - EVOLUTION_API_KEY: API key for authentication
 * - EVOLUTION_INSTANCE_NAME: Name of the WhatsApp instance
 */
export class WhatsAppService {
  private provider: 'console' | 'evolution';
  private apiUrl: string;
  private apiKey: string;
  private instanceName: string;

  constructor() {
    this.provider = process.env.EVOLUTION_API_URL ? 'evolution' : 'console';
    this.apiUrl = process.env.EVOLUTION_API_URL || '';
    this.apiKey = process.env.EVOLUTION_API_KEY || '';
    this.instanceName = process.env.EVOLUTION_INSTANCE_NAME || '';
  }

  /**
   * Check if WhatsApp integration is configured
   */
  isConfigured(): boolean {
    return this.provider === 'evolution';
  }

  /**
   * Send WhatsApp message via Evolution API
   * Falls back to console logging if not configured
   */
  async sendMessage(phone: string, message: string): Promise<{ success: boolean; error?: string }> {
    const normalizedPhone = this.normalizePhone(phone);

    if (this.provider === 'console') {
      logger.info('[WhatsApp] Mock message sent', {
        phone: this.maskPhone(normalizedPhone),
        messageLength: message.length,
      });
      return { success: true };
    }

    try {
      const response = await fetch(`${this.apiUrl}/message/sendText/${this.instanceName}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': this.apiKey,
        },
        body: JSON.stringify({
          number: normalizedPhone,
          text: message,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        logger.error('[WhatsApp] Evolution API error', {
          status: response.status,
          error: errorText,
          phone: this.maskPhone(normalizedPhone),
        });
        return { success: false, error: `HTTP ${response.status}: ${errorText}` };
      }

      const data = await response.json() as EvolutionAPIResponse;
      logger.info('[WhatsApp] Message sent via Evolution API', {
        messageId: data.key?.id,
        phone: this.maskPhone(normalizedPhone),
      });

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      logger.error('[WhatsApp] Failed to send message', {
        error: errorMessage,
        phone: this.maskPhone(normalizedPhone),
      });
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Normalize phone number to Brazilian format
   */
  private normalizePhone(phone: string): string {
    // Remove all non-digits
    const digits = phone.replace(/\D/g, '');

    // Add country code if not present
    if (digits.length === 10 || digits.length === 11) {
      return `55${digits}`;
    }

    // Already has country code
    if (digits.length === 12 || digits.length === 13) {
      return digits;
    }

    // Return original if can't normalize
    return phone;
  }

  /**
   * Mask phone number for logging
   */
  private maskPhone(phone: string): string {
    if (phone.length < 6) return '***';
    return `${phone.slice(0, 3)}***${phone.slice(-2)}`;
  }
}

export const whatsappService = new WhatsAppService();
