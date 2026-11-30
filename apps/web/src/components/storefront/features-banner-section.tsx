import React from 'react';
import { Truck, ShieldCheck, Banknote, MessageCircle, HelpCircle } from 'lucide-react';
import { sanitizeText } from '@/lib/sanitize-builder';

export interface FeatureItem {
  icon?: string;
  title?: string;
  description?: string;
}

export interface FeaturesBannerSettings {
  items?: FeatureItem[];
}

interface FeaturesBannerSectionProps {
  settings?: FeaturesBannerSettings;
  themeColor?: string;
}

const DEFAULT_ITEMS: FeatureItem[] = [
  {
    icon: 'truck',
    title: 'Livraison Rapide',
    description: 'Expédition soignée dans tout le Cameroun',
  },
  {
    icon: 'shield',
    title: 'Garantie Authentique',
    description: 'Articles vérifiés et conformes aux normes',
  },
  {
    icon: 'payment',
    title: 'Paiement Flexible',
    description: 'À la livraison ou par Mobile Money',
  },
  {
    icon: 'whatsapp',
    title: 'Support WhatsApp',
    description: 'Conseils et assistance directe 7j/7',
  },
];

function renderIcon(iconName?: string, themeColor: string = '#25D366') {
  const iconProps = { className: 'h-4 w-4 sm:h-5 sm:w-5 shrink-0', style: { color: themeColor } };
  switch (iconName?.toLowerCase()) {
    case 'truck':
      return <Truck {...iconProps} />;
    case 'shield':
    case 'shield-check':
      return <ShieldCheck {...iconProps} />;
    case 'payment':
    case 'banknote':
    case 'credit-card':
      return <Banknote {...iconProps} />;
    case 'whatsapp':
    case 'headphones':
    case 'message-circle':
      return <MessageCircle {...iconProps} />;
    default:
      return <HelpCircle {...iconProps} />;
  }
}

export function FeaturesBannerSection({
  settings = {},
  themeColor = '#25D366',
}: FeaturesBannerSectionProps) {
  const items = settings.items && settings.items.length > 0 ? settings.items : DEFAULT_ITEMS;

  return (
    <section className="px-3 sm:px-4 md:px-6 my-4 sm:my-6 max-w-7xl mx-auto">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 p-3 sm:p-5 rounded-2xl bg-white border border-zinc-200/80 shadow-xs">
        {items.slice(0, 4).map((item, index) => {
          const title = sanitizeText(item.title || '');
          const description = sanitizeText(item.description || '');

          return (
            <div
              key={index}
              className="flex items-start gap-2 sm:gap-3 p-1.5 sm:p-2.5 rounded-xl hover:bg-zinc-50 transition-colors"
            >
              <div
                className="h-8 w-8 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center shrink-0 border border-zinc-200/60"
                style={{ backgroundColor: `${themeColor}15` }}
              >
                {renderIcon(item.icon, themeColor)}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-xs sm:text-sm font-bold text-zinc-900 leading-tight break-words">
                  {title}
                </h3>
                <p className="text-[11px] text-zinc-500 leading-snug mt-1 break-words line-clamp-3 sm:line-clamp-2">
                  {description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
