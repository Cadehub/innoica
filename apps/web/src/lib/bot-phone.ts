/**
 * Récupère le numéro de téléphone WhatsApp de l'agent Bot connecté.
 * RÈGLE FONDAMENTALE : Les clients sur la boutique web doivent échanger avec le BOT IA,
 * et JAMAIS avec le numéro personnel de réception des commandes (order_notification_phone).
 */
export async function getActiveBotPhoneNumber(): Promise<string | null> {
  const workerUrl = process.env.WHATSAPP_WORKER_URL || 'http://127.0.0.1:4001';

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2000);

    const res = await fetch(`${workerUrl}/api/active-bot-phone`, {
      method: 'GET',
      headers: {
        'x-worker-secret': process.env.WORKER_INTERNAL_SECRET || '',
      },
      signal: controller.signal,
      next: { revalidate: 30 },
    });

    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data?.phoneNumber) {
        const digits = String(data.phoneNumber).replace(/\D/g, '');
        return digits.length === 9 && (digits.startsWith('6') || digits.startsWith('2'))
          ? `237${digits}`
          : digits;
      }
    }
  } catch {
    // Échec non fatal
  }

  return null;
}
