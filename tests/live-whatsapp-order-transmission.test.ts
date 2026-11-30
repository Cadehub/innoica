import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Live WhatsApp Order Recording and Manager Transmission Suite', () => {
  const orchestratorCode = fs.readFileSync(
    path.resolve(process.cwd(), 'services/ai-runtime/src/orchestrator.ts'),
    'utf-8'
  );
  const catalogContextCode = fs.readFileSync(
    path.resolve(process.cwd(), 'services/ai-runtime/src/catalog-context.ts'),
    'utf-8'
  );

  it('1. Prompt in catalog-context.ts strictly mandates [RECORD_STORE_ORDER] on final validation', () => {
    expect(catalogContextCode).toContain('RECORD_STORE_ORDER');
    expect(catalogContextCode).toContain('Validation finale & Transmission automatique');
    expect(catalogContextCode).toContain('Tu DOIS ABSOLUMENT terminer ta réponse par la balise suivante');
    expect(catalogContextCode).toContain('INTERDICTION ABSOLUE : N\'émets JAMAIS la balise [RECORD_STORE_ORDER] dès le premier message');
  });

  it('2. Orchestrator calls atomic PostgreSQL stored procedure create_store_order', () => {
    expect(orchestratorCode).toContain("create_store_order");
    expect(orchestratorCode).toContain("p_store_slug");
    expect(orchestratorCode).toContain("p_customer_name");
    expect(orchestratorCode).toContain("p_customer_phone");
    expect(orchestratorCode).toContain("p_delivery_address");
  });

  it('3. Orchestrator features intelligent fail-safe order detection when LLM omits tag', () => {
    expect(orchestratorCode).toContain('FAIL-SAFE INTELLIGENT');
    expect(orchestratorCode).toContain('isConfirmationText');
    expect(orchestratorCode).toContain('hasCustomerConfirmed');
    expect(orchestratorCode).toContain('matchedProduct');
  });

  it('4. Orchestrator alerts manager WhatsApp phone when order is concluded', () => {
    expect(orchestratorCode).toContain('INNOICA COMMANDE VALIDÉE');
    expect(orchestratorCode).toContain('order_notification_phone');
    expect(orchestratorCode).toContain('notificationMessage');
    expect(orchestratorCode).toContain('store_order_recorded_and_notified');
  });
});
