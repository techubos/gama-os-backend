// backend/src/services/email.service.ts
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
}

export class EmailService {
  private provider: 'console' | 'resend';

  constructor() {
    this.provider = process.env.EMAIL_PROVIDER === 'resend' ? 'resend' : 'console';
  }

  async send(options: EmailOptions): Promise<void> {
    if (this.provider === 'resend') {
      await this.sendViaResend(options);
    } else {
      this.sendViaConsole(options);
    }
  }

  private sendViaConsole(options: EmailOptions): void {
    logger.info('[EMAIL] Mock email sent', {
      to: options.to.replace(/(.{2}).*(@.+)/, '$1***$2'), // Mascarar email
      subject: options.subject,
      htmlLength: options.html.length,
    });
  }

  private async sendViaResend(options: EmailOptions): Promise<void> {
    // @ts-ignore - resend is optional, only used when EMAIL_PROVIDER=resend
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Resend } = require('resend');
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: process.env.EMAIL_FROM || 'GAMA OS <noreply@gamaos.com.br>',
      to: options.to,
      subject: options.subject,
      html: options.html,
    });

    if (error) {
      logger.error('[EMAIL] Resend error', { error });
      throw new Error(`Failed to send email: ${error.message}`);
    }

    logger.info('[EMAIL] Sent via Resend', { id: data?.id });
  }

  async sendConfirmationEmail(
    to: string,
    name: string,
    token: string
  ): Promise<void> {
    const confirmUrl = `${env.PUBLIC_WEB_URL}/cadastro/confirmar/${token}`;
    // Sanitizar nome para prevnir XSS em emails HTML
    const safeName = name
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Olá ${safeName}!</h2>
        <p>Você iniciou seu trial de 14 dias no <strong>GAMA OS</strong>.</p>
        <p>Para ativar sua conta, clique no botão abaixo:</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="${confirmUrl}"
             style="background-color: #10B981; color: white; padding: 12px 24px;
                    text-decoration: none; border-radius: 6px; font-weight: bold;">
            Confirmar meu e-mail
          </a>
        </p>
        <p>Ou copie e cole este link no seu navegador:</p>
        <p style="word-break: break-all; color: #666;">${confirmUrl}</p>
        <p style="color: #999; font-size: 12px;">Seu link expira em 24 horas.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #999; font-size: 12px;">
          Equipe GAMA OS<br>
          Sistema de gestão para oficinas e lojas de tecnologia
        </p>
      </div>
    `;

    await this.send({
      to,
      subject: 'Confirme seu cadastro no GAMA OS',
      html,
    });
  }

  async sendResetPasswordEmail(
    to: string,
    name: string,
    token: string,
    resetUrl: string
  ): Promise<void> {
    // Sanitizar nome para prevnir XSS em emails HTML
    const safeName = name
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2>Olá ${safeName}!</h2>
        <p>Recebemos uma solicitação para redefinir a senha da sua conta no <strong>GAMA OS</strong>.</p>
        <p>Para criar uma nova senha, clique no botão abaixo:</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="${resetUrl}"
             style="background-color: #3B82F6; color: white; padding: 12px 24px;
                    text-decoration: none; border-radius: 6px; font-weight: bold;">
            Redefinir minha senha
          </a>
        </p>
        <p>Ou copie e cole este link no seu navegador:</p>
        <p style="word-break: break-all; color: #666;">${resetUrl}</p>
        <p style="color: #999; font-size: 12px;">Este link expira em 1 hora.</p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #DC2626; font-size: 13px;">
          <strong>⚠️ Se você não solicitou esta mudança, ignore este email.</strong><br>
          Sua senha atual permanece a mesma. Alguém pode estar tentando acessar sua conta.
        </p>
        <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
        <p style="color: #999; font-size: 12px;">
          Equipe GAMA OS<br>
          Sistema de gestão para oficinas e lojas de tecnologia
        </p>
      </div>
    `;

    await this.send({
      to,
      subject: 'Redefinição de senha - GAMA OS',
      html,
    });
  }
}

export const emailService = new EmailService();
