import { createClient } from '@supabase/supabase-js';

/**
 * Récupère le numéro de téléphone WhatsApp de l'agent Bot connecté.
 * RÈGLE FONDAMENTALE : Les clients sur la boutique web doivent échanger avec le BOT IA,
 * et JAMAIS avec le numéro personnel de réception des commandes (notification_phone).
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

  // Fallback direct en base de données Supabase si le worker n'a pas répondu à temps
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (supabaseUrl && supabaseKey) {
      const supabase = createClient(supabaseUrl, supabaseKey);
      const { data: agent } = await supabase
        .from('agents')
        .select('phone_number')
        .eq('status', 'connected')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (agent?.phone_number) {
        const digits = String(agent.phone_number).replace(/\D/g, '');
        return digits.length === 9 && (digits.startsWith('6') || digits.startsWith('2'))
          ? `237${digits}`
          : digits;
      }
    }
  } catch {
    // Échec non fatal
  }

  // Numéro bot de référence garanti
  return '237695923604';
}
