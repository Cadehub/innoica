'use client';

import { useState, useEffect } from 'react';
import { Link, useRouter } from '@/i18n/routing';
import { AutoGrowTextarea } from '@/components/auto-grow-textarea';
import {
  PlanSlug,
  KnowledgeScope,
  KnowledgePurpose,
  parseKnowledgeMetadata,
} from '@innoica/shared';
import {
  ExternalLink,
  FileText,
  HelpCircle,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  Upload,
  Lock,
  Globe,
  Users,
  UserCheck,
  GraduationCap,
  Search,
  ShieldCheck,
  Sparkles,
  Info,
} from 'lucide-react';

interface KnowledgeClientProps {
  agents: Array<{ id: string; name: string }>;
  initialSources: any[];
  planSlug: PlanSlug;
  allowedTypes: string[];
  maxDocs: number;
}

export function KnowledgeClient({
  agents,
  initialSources,
  planSlug,
  allowedTypes,
  maxDocs,
}: KnowledgeClientProps) {
  const router = useRouter();
  const [sources, setSources] = useState<any[]>(initialSources);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(agents[0]?.id || '');
  const [activeType, setActiveType] = useState<'faq' | 'txt' | 'url' | 'pdf'>('faq');

  // Scope & Purpose state
  const [scope, setScope] = useState<KnowledgeScope>('all');
  const [purpose, setPurpose] = useState<KnowledgePurpose>('general');
  const [usageContext, setUsageContext] = useState<string>('');
  const [targetGroupJids, setTargetGroupJids] = useState<string[]>([]);
  const [groupTargetMode, setGroupTargetMode] = useState<'all' | 'specific'>('all');

  // Groups detection for selected agent
  const [agentGroups, setAgentGroups] = useState<Array<{ group_jid: string; group_name: string; size?: number }>>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);

  // Content form state
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [txtTitle, setTxtTitle] = useState('');
  const [txtContent, setTxtContent] = useState('');
  const [webTitle, setWebTitle] = useState('');
  const [webUrl, setWebUrl] = useState('');
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const selectedAgentName = agents.find((a) => a.id === selectedAgentId)?.name || 'Agent';
  const isStarterFeatureLocked = !allowedTypes.includes(activeType);
  const reachedMaxDocs = sources.length >= maxDocs;

  // Charger les groupes WhatsApp de l'agent actif
  useEffect(() => {
    if (!selectedAgentId) return;
    let cancelled = false;
    setLoadingGroups(true);
    fetch(`/api/whatsapp/groups?agentId=${selectedAgentId}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data?.groups)) {
          setAgentGroups(data.groups);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingGroups(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedAgentId]);

  const handleToggleGroupJid = (jid: string) => {
    setTargetGroupJids((prev) =>
      prev.includes(jid) ? prev.filter((id) => id !== jid) : [...prev, jid]
    );
  };

  const handleAddKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgentId || isStarterFeatureLocked) return;
    setLoading(true);
    setFeedback(null);

    const effectiveTargetJids = scope === 'groups' && groupTargetMode === 'specific' ? targetGroupJids : [];

    try {
      let data: any;

      if (activeType === 'pdf') {
        if (!pdfFile) throw new Error('Veuillez sélectionner un fichier PDF.');
        const fd = new FormData();
        fd.append('agentId', selectedAgentId);
        if (pdfTitle.trim()) fd.append('title', pdfTitle.trim());
        fd.append('file', pdfFile);
        fd.append('scope', scope);
        fd.append('targetGroupJids', JSON.stringify(effectiveTargetJids));
        fd.append('purpose', purpose);
        if (usageContext.trim()) fd.append('usageContext', usageContext.trim());

        const res = await fetch('/api/knowledge/pdf', { method: 'POST', body: fd });
        data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || "Erreur lors de l'import PDF");
      } else {
        const endpoint =
          activeType === 'faq'
            ? '/api/knowledge/faq'
            : activeType === 'txt'
            ? '/api/knowledge/txt'
            : '/api/knowledge/url';

        const basePayload = {
          agentId: selectedAgentId,
          scope,
          targetGroupJids: effectiveTargetJids,
          purpose,
          usageContext: usageContext.trim() || undefined,
        };

        const payload =
          activeType === 'faq'
            ? { ...basePayload, question: faqQuestion, answer: faqAnswer }
            : activeType === 'txt'
            ? { ...basePayload, title: txtTitle, content: txtContent }
            : { ...basePayload, title: webTitle.trim() || undefined, url: webUrl };

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error || 'Erreur ingestion');
      }

      if (data.source) {
        const enriched = {
          ...data.source,
          scope,
          target_group_jids: effectiveTargetJids,
          purpose,
          usage_context: usageContext.trim() || undefined,
          agents: { id: selectedAgentId, name: selectedAgentName },
          agent_knowledge_chunks: [{ count: data.chunkCount || 1 }],
        };
        setSources((prev) => [enriched, ...prev]);
      }

      // Reset standard fields
      setFaqQuestion('');
      setFaqAnswer('');
      setTxtTitle('');
      setTxtContent('');
      setWebTitle('');
      setWebUrl('');
      setPdfTitle('');
      setPdfFile(null);
      setUsageContext('');
      setTargetGroupJids([]);
      setGroupTargetMode('all');

      setFeedback({
        type: 'success',
        text: `Source indexée avec succès et découpée en ${data.chunkCount || 1} fragment(s).`,
      });
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (sourceId: string) => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/knowledge/${sourceId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Suppression impossible');
      setSources((prev) => prev.filter((s) => s.id !== sourceId));
      router.refresh();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Form */}
        <form
          onSubmit={handleAddKnowledge}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5 h-fit"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Ajouter une connaissance</h2>
            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
              {sources.length} / {maxDocs} docs ({planSlug === 'starter' ? 'Starter' : 'Free'})
            </span>
          </div>

          {feedback && (
            <div
              className={`rounded-xl p-3 text-xs flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Sélection Agent */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Agent cible</label>
            <select
              value={selectedAgentId}
              onChange={(e) => setSelectedAgentId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs bg-white text-slate-800"
            >
              {agents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name}
                </option>
              ))}
            </select>
          </div>

          {/* Type de Source */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Type de source</label>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'faq', label: 'FAQ', icon: HelpCircle },
                  { id: 'txt', label: 'TXT', icon: FileText },
                  { id: 'pdf', label: 'PDF', icon: Upload },
                  { id: 'url', label: 'URL', icon: ExternalLink },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const locked = !allowedTypes.includes(item.id);
                const isSelected = activeType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveType(item.id)}
                    className={`flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                    {locked && <Lock className="h-3 w-3 opacity-60" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope Selector (Toutes, Groupes, Privé) */}
          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">Périmètre d'utilisation</label>
              <span className="text-[10px] text-slate-400">Où ce contenu est-il autorisé ?</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'Global (Tous)', icon: Globe, desc: 'Privé & Groupes' },
                  { id: 'groups', label: 'Groupes', icon: Users, desc: 'WhatsApp uniquement' },
                  { id: 'direct', label: 'Privé 1-à-1', icon: UserCheck, desc: 'DMs uniquement' },
                ] as const
              ).map((sc) => {
                const Icon = sc.icon;
                const isSelected = scope === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScope(sc.id)}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl border text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 shadow-2xs font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 mb-0.5 ${isSelected ? 'text-blue-600' : 'text-slate-500'}`} />
                    <span className="text-[11px] leading-tight">{sc.label}</span>
                    <span className="text-[9px] text-slate-400 leading-none mt-0.5">{sc.desc}</span>
                  </button>
                );
              })}
            </div>

            {/* Si Périmètre Groupes : ciblage tous ou groupes spécifiques */}
            {scope === 'groups' && (
              <div className="mt-2.5 rounded-xl border border-blue-100 bg-blue-50/30 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">Ciblage des groupes :</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGroupTargetMode('all')}
                      className={`px-2 py-0.5 text-[10px] rounded-md font-medium transition-colors ${
                        groupTargetMode === 'all'
                          ? 'bg-blue-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Tous les groupes
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupTargetMode('specific')}
                      className={`px-2 py-0.5 text-[10px] rounded-md font-medium transition-colors ${
                        groupTargetMode === 'specific'
                          ? 'bg-blue-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Groupes spécifiques
                    </button>
                  </div>
                </div>

                {groupTargetMode === 'specific' && (
                  <div className="space-y-1.5 pt-1">
                    {loadingGroups ? (
                      <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Chargement des groupes WhatsApp...</span>
                      </div>
                    ) : agentGroups.length === 0 ? (
                      <div className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg border border-amber-200">
                        Aucun groupe connecté détecté. Le document s'appliquera à tous les groupes WhatsApp de l'agent.
                      </div>
                    ) : (
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-1 border border-slate-200 rounded-lg p-1.5 bg-white">
                        {agentGroups.map((grp) => {
                          const isChecked = targetGroupJids.includes(grp.group_jid);
                          return (
                            <label
                              key={grp.group_jid}
                              className="flex items-center justify-between p-1.5 rounded hover:bg-slate-50 text-xs cursor-pointer"
                            >
                              <div className="flex items-center gap-2 truncate">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => handleToggleGroupJid(grp.group_jid)}
                                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                />
                                <span className="font-medium text-slate-800 truncate">
                                  {grp.group_name}
                                </span>
                              </div>
                              {grp.size ? (
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {grp.size} mb.
                                </span>
                              ) : null}
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Vocation & Posture Selector */}
          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">Posture & Vocation du document</label>
              <span className="text-[10px] text-slate-400">Rôle de l'IA</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  {
                    id: 'general',
                    label: 'Information Générale',
                    icon: Info,
                    desc: 'Support, coordonnées, catalogue',
                  },
                  {
                    id: 'training',
                    label: 'Formation & Pédagogie',
                    icon: GraduationCap,
                    desc: 'Posture formateur pas-à-pas',
                  },
                  {
                    id: 'deep_research',
                    label: 'Recherche Approfondie',
                    icon: Search,
                    desc: 'Analyses poussées & expertises',
                  },
                  {
                    id: 'group_management',
                    label: 'Gestion de Groupe',
                    icon: ShieldCheck,
                    desc: 'Règles & modération',
                  },
                ] as const
              ).map((p) => {
                const Icon = p.icon;
                const isSelected = purpose === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPurpose(p.id)}
                    className={`flex items-start gap-2 p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-zinc-900 bg-zinc-900 text-white shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${isSelected ? 'text-white' : 'text-slate-500'}`} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold leading-tight">{p.label}</div>
                      <div className={`text-[9px] leading-tight mt-0.5 ${isSelected ? 'text-zinc-300' : 'text-slate-400'}`}>
                        {p.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Directives de Contexte Spécifiques */}
          <div className="space-y-1.5 pt-1 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">
                Directives de contexte pour l'IA (Optionnel)
              </label>
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <AutoGrowTextarea
              minHeight={58}
              maxHeight={160}
              placeholder="Expliquez à l'IA comment et pourquoi utiliser ce document (Ex : 'À utiliser pour animer les formations du mardi', 'Règles obligatoires pour les groupes VIP : rester bienveillant et synthétique')..."
              value={usageContext}
              onChange={(e) => setUsageContext(e.target.value)}
              className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {isStarterFeatureLocked ? (
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-800 space-y-2">
              <div className="font-semibold flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-zinc-600" />
                <span>Fonctionnalité Starter</span>
              </div>
              <p className="text-zinc-600">
                L'import {activeType.toUpperCase()} est réservé au plan Starter (5 000 FCFA/mois). Le plan Free autorise jusqu'à {maxDocs} sources FAQ/TXT.
              </p>
              <Link
                href="/subscription"
                className="inline-block rounded-md bg-zinc-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-zinc-800"
              >
                Découvrir Starter
              </Link>
            </div>
          ) : (
            <div className="space-y-3 pt-1 border-t border-slate-100">
              {activeType === 'faq' && (
                <>
                  <input
                    type="text"
                    required
                    placeholder="Question fréquente..."
                    value={faqQuestion}
                    onChange={(e) => setFaqQuestion(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <AutoGrowTextarea
                    required
                    minHeight={88}
                    maxHeight={220}
                    placeholder="Réponse détaillée..."
                    value={faqAnswer}
                    onChange={(e) => setFaqAnswer(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </>
              )}

              {activeType === 'txt' && (
                <>
                  <input
                    type="text"
                    required
                    placeholder="Titre du document..."
                    value={txtTitle}
                    onChange={(e) => setTxtTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <AutoGrowTextarea
                    required
                    minHeight={100}
                    maxHeight={240}
                    placeholder="Contenu texte, guide, cours ou notes..."
                    value={txtContent}
                    onChange={(e) => setTxtContent(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </>
              )}

              {activeType === 'url' && (
                <>
                  <input
                    type="text"
                    placeholder="Titre personnalisé (optionnel)"
                    value={webTitle}
                    onChange={(e) => setWebTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="url"
                    required
                    placeholder="https://votre-entreprise.com"
                    value={webUrl}
                    onChange={(e) => setWebUrl(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </>
              )}

              {activeType === 'pdf' && (
                <>
                  <input
                    type="text"
                    placeholder="Titre personnalisé (optionnel)"
                    value={pdfTitle}
                    onChange={(e) => setPdfTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 py-2.5 px-3 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="file"
                    required
                    accept="application/pdf,.pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-blue-700"
                  />
                </>
              )}

              <button
                type="submit"
                disabled={loading || !selectedAgentId || reachedMaxDocs}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shadow-xs transition-colors"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                <span>Indexer la connaissance</span>
              </button>
            </div>
          )}
        </form>

        {/* Sources list */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900">
              Documents indexés ({sources.length})
            </h2>
            <span className="text-[11px] text-slate-500">
              Isolation stricte Groupes & DMs active
            </span>
          </div>

          {sources.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-400">
              Aucune connaissance enregistrée pour vos agents.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {sources.map((src) => {
                const meta = parseKnowledgeMetadata(src.raw_content || '');
                const effectiveScope: KnowledgeScope = src.scope || meta.scope || 'all';
                const effectivePurpose: KnowledgePurpose = src.purpose || meta.purpose || 'general';
                const effectiveUsageContext: string = src.usage_context || meta.usageContext || '';
                const effectiveTargetGroupJids: string[] = src.target_group_jids || meta.targetGroupJids || [];

                return (
                  <div
                    key={src.id}
                    className="py-3.5 flex flex-col gap-2 text-xs"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-slate-900 truncate">{src.title}</div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-blue-50 px-1.5 py-0.5 font-bold text-blue-700 uppercase">
                            {src.source_type}
                          </span>

                          {/* Badge Périmètre */}
                          {effectiveScope === 'groups' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-indigo-50 border border-indigo-200/60 px-1.5 py-0.5 font-medium text-indigo-700">
                              <Users className="h-3 w-3" />
                              <span>
                                Groupes {effectiveTargetGroupJids.length > 0 ? `(${effectiveTargetGroupJids.length} ciblé${effectiveTargetGroupJids.length > 1 ? 's' : ''})` : '(Tous)'}
                              </span>
                            </span>
                          ) : effectiveScope === 'direct' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-50 border border-amber-200/60 px-1.5 py-0.5 font-medium text-amber-700">
                              <UserCheck className="h-3 w-3" />
                              <span>Privé 1-à-1</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-slate-50 border border-slate-200 px-1.5 py-0.5 font-medium text-slate-600">
                              <Globe className="h-3 w-3" />
                              <span>Global (Tous)</span>
                            </span>
                          )}

                          {/* Badge Vocation */}
                          {effectivePurpose === 'training' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-purple-50 border border-purple-200/60 px-1.5 py-0.5 font-medium text-purple-700">
                              <GraduationCap className="h-3 w-3" />
                              <span>Formation</span>
                            </span>
                          ) : effectivePurpose === 'deep_research' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-cyan-50 border border-cyan-200/60 px-1.5 py-0.5 font-medium text-cyan-700">
                              <Search className="h-3 w-3" />
                              <span>Recherche</span>
                            </span>
                          ) : effectivePurpose === 'group_management' ? (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 border border-rose-200/60 px-1.5 py-0.5 font-medium text-rose-700">
                              <ShieldCheck className="h-3 w-3" />
                              <span>Modération</span>
                            </span>
                          ) : null}

                          <span>• Agent : {src.agents?.name || '—'}</span>
                          <span>• {src.agent_knowledge_chunks?.[0]?.count ?? 1} fragment(s)</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDelete(src.id)}
                        className="p-2 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer shrink-0 transition-colors"
                        title="Supprimer cette connaissance"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Directives de Contexte affichées si existantes */}
                    {effectiveUsageContext && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2 text-[11px] text-slate-700 flex items-start gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold text-slate-900">Directives IA : </span>
                          <span>{effectiveUsageContext}</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
