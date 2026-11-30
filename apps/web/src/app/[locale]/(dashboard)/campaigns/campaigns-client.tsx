'use client';

// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Broadcast Campaigns Client
// Interface de Diffusion Groupée, Modèles à Variables & Opt-Out
// Conforme UX Unslop, Clean Design, Mobile-first
// ====================================================================

import { useState, useMemo } from 'react';
import {
  Megaphone,
  Plus,
  Play,
  Pause,
  Trash2,
  Send,
  Clock,
  CheckCircle2,
  AlertCircle,
  Users,
  FileText,
  ShieldBan,
  Tag,
  Loader2,
  Calendar,
  Sparkles,
  Info,
  X,
  Smartphone,
  Check,
  RefreshCw,
  Sliders,
  Paperclip,
  Link2,
  Image as ImageIcon,
  CheckSquare,
  Square,
  Search,
  UploadCloud,
} from 'lucide-react';

interface ContactTag {
  id: string;
  name: string;
  color: string;
}

interface MessageTemplate {
  id: string;
  title: string;
  content: string;
  variables: string[];
  created_at: string;
}

interface BroadcastCampaign {
  id: string;
  name: string;
  message_template: string;
  media_url?: string | null;
  media_type?: 'image' | 'document' | null;
  file_name?: string | null;
  associated_link?: string | null;
  target_type: 'all_contacts' | 'tag_filter' | 'custom_selection' | 'groups';
  target_tag_ids: string[];
  target_contact_ids?: string[];
  target_group_jids?: string[];
  delay_seconds: number;
  scheduled_at?: string | null;
  status: 'draft' | 'scheduled' | 'in_progress' | 'paused' | 'completed' | 'cancelled' | 'error';
  total_count: number;
  sent_count: number;
  failed_count: number;
  error_message?: string | null;
  created_at: string;
  agents?: {
    name: string;
    phone_number?: string;
  };
}

interface CampaignsClientProps {
  workspaceId: string;
  agents: Array<{ id: string; name: string; phone_number?: string; status?: string }>;
  initialCampaigns: BroadcastCampaign[];
  initialTemplates: MessageTemplate[];
  contactTags: ContactTag[];
  optOutCount: number;
  contacts?: Array<{ id: string; phone_number: string; display_name?: string; push_name?: string }>;
  groups?: Array<{ group_jid: string; group_name: string; agent_id: string; is_active: boolean }>;
}

export function CampaignsClient({
  workspaceId,
  agents,
  initialCampaigns,
  initialTemplates,
  contactTags,
  optOutCount: initialOptOutCount,
  contacts = [],
  groups = [],
}: CampaignsClientProps) {
  const [activeTab, setActiveTab] = useState<'campaigns' | 'templates' | 'opt_out'>('campaigns');
  const [campaigns, setCampaigns] = useState<BroadcastCampaign[]>(initialCampaigns);
  const [templates, setTemplates] = useState<MessageTemplate[]>(initialTemplates);
  const [optOutCount, setOptOutCount] = useState(initialOptOutCount);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showOptOutModal, setShowOptOutModal] = useState(false);

  // Create Campaign Form State
  const [campaignName, setCampaignName] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState(agents[0]?.id || '');
  const [targetType, setTargetType] = useState<'all_contacts' | 'tag_filter' | 'custom_selection' | 'groups'>('all_contacts');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [selectedGroupJids, setSelectedGroupJids] = useState<string[]>([]);
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [groupSearchQuery, setGroupSearchQuery] = useState('');

  // Media & link state
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'document' | null>(null);
  const [fileName, setFileName] = useState('');
  const [associatedLink, setAssociatedLink] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const filteredModalContacts = useMemo(() => {
    if (!contactSearchQuery.trim()) return contacts;
    const q = contactSearchQuery.toLowerCase();
    return contacts.filter((c) => {
      const name = (c.display_name || c.push_name || '').toLowerCase();
      const phone = (c.phone_number || '').toLowerCase();
      return name.includes(q) || phone.includes(q);
    });
  }, [contacts, contactSearchQuery]);

  const filteredModalGroups = useMemo(() => {
    const agentGroups = groups.filter((g) => !selectedAgentId || g.agent_id === selectedAgentId);
    if (!groupSearchQuery.trim()) return agentGroups;
    const q = groupSearchQuery.toLowerCase();
    return agentGroups.filter((g) => {
      const name = (g.group_name || '').toLowerCase();
      const jid = (g.group_jid || '').toLowerCase();
      return name.includes(q) || jid.includes(q);
    });
  }, [groups, selectedAgentId, groupSearchQuery]);

  const toggleContactSelection = (contactId: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
    );
  };

  const toggleGroupSelection = (groupJid: string) => {
    setSelectedGroupJids((prev) =>
      prev.includes(groupJid) ? prev.filter((jid) => jid !== groupJid) : [...prev, groupJid]
    );
  };

  const toggleTagSelection = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  const [messageTemplate, setMessageTemplate] = useState('');
  const [delaySeconds, setDelaySeconds] = useState(10);
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [submittingCampaign, setSubmittingCampaign] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Test Message State
  const [testPhoneNumber, setTestPhoneNumber] = useState('+237');
  const [sendingTest, setSendingTest] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Template Form State
  const [templateTitle, setTemplateTitle] = useState('');
  const [templateContent, setTemplateContent] = useState('');
  const [savingTemplate, setSavingTemplate] = useState(false);

  // Opt-out State
  const [newOptOutPhone, setNewOptOutPhone] = useState('+237');
  const [optOutReason, setOptOutReason] = useState('Demande directe du client');
  const [savingOptOut, setSavingOptOut] = useState(false);

  // Action states (dispatching)
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);

  // Insert variable into message
  const handleInsertVariable = (variableToken: string) => {
    setMessageTemplate((prev) => `${prev}${variableToken}`);
  };

  const handleInsertTemplateVariable = (variableToken: string) => {
    setTemplateContent((prev) => `${prev}${variableToken}`);
  };

  // Preview renderer helper
  const renderLivePreview = (text: string) => {
    if (!text.trim() && !associatedLink.trim() && !fileName && !mediaUrl) {
      return "L'aperçu du message apparaîtra ici...";
    }
    let rendered = text
      .replace(/\{nom(?:\|([^}]+))?\}/gi, 'Paul Biya')
      .replace(/\{entreprise(?:\|([^}]+))?\}/gi, 'Innovations Cameroun')
      .replace(/\{date(?:\|([^}]+))?\}/gi, new Date().toLocaleDateString('fr-FR'));

    if (associatedLink.trim()) {
      rendered += `\n\nLien : ${associatedLink.trim()}`;
    }
    return rendered;
  };

  // Upload Media / Document / File
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingMedia(true);
    setUploadError(null);

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/campaigns/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors du téléversement du fichier');
      }
      setMediaUrl(data.mediaUrl);
      setMediaType(data.mediaType);
      setFileName(data.fileName);
    } catch (err: any) {
      setUploadError(err.message || 'Erreur téléversement');
    } finally {
      setUploadingMedia(false);
    }
  };

  // Create Campaign
  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignName.trim() || !messageTemplate.trim() || !selectedAgentId) {
      setCreateError('Veuillez renseigner un nom, sélectionner un agent et rédiger un message.');
      return;
    }

    if (targetType === 'custom_selection' && selectedContactIds.length === 0) {
      setCreateError('Veuillez sélectionner au moins un contact destinataire.');
      return;
    }

    if (targetType === 'groups' && selectedGroupJids.length === 0) {
      setCreateError('Veuillez sélectionner au moins un groupe WhatsApp destinataire.');
      return;
    }

    if (targetType === 'tag_filter' && selectedTagIds.length === 0) {
      setCreateError('Veuillez sélectionner au moins un tag de contact.');
      return;
    }

    setSubmittingCampaign(true);
    setCreateError(null);

    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId: selectedAgentId,
          name: campaignName.trim(),
          messageTemplate: messageTemplate.trim(),
          mediaUrl: mediaUrl || null,
          mediaType: mediaType || null,
          fileName: fileName || null,
          associatedLink: associatedLink.trim() || null,
          targetType,
          targetTagIds: targetType === 'tag_filter' ? selectedTagIds : [],
          targetContactIds: targetType === 'custom_selection' ? selectedContactIds : [],
          targetGroupJids: targetType === 'groups' ? selectedGroupJids : [],
          delaySeconds,
          scheduledAt: isScheduled && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erreur lors de la création de la campagne');
      }

      setCampaigns((prev) => [data.campaign, ...prev]);
      setShowCreateModal(false);
      resetCampaignForm();
    } catch (err: any) {
      setCreateError(err.message || 'Erreur inconnue');
    } finally {
      setSubmittingCampaign(false);
    }
  };

  const resetCampaignForm = () => {
    setCampaignName('');
    setMessageTemplate('');
    setSelectedTagIds([]);
    setSelectedContactIds([]);
    setSelectedGroupJids([]);
    setMediaUrl('');
    setMediaType(null);
    setFileName('');
    setAssociatedLink('');
    setTargetType('all_contacts');
    setDelaySeconds(10);
    setIsScheduled(false);
    setScheduledAt('');
    setCreateError(null);
    setUploadError(null);
  };

  // Dispatch Campaign
  const handleDispatchCampaign = async (campaignId: string) => {
    setDispatchingId(campaignId);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/dispatch`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || 'Erreur lors du lancement');
      } else {
        // Refresh campaign state
        setCampaigns((prev) =>
          prev.map((c) =>
            c.id === campaignId
              ? {
                  ...c,
                  status: data.sessionLost ? 'paused' : 'in_progress',
                  sent_count: (c.sent_count || 0) + (data.dispatched || 0),
                  failed_count: (c.failed_count || 0) + (data.failed || 0),
                }
              : c
          )
        );
      }
    } catch (err: any) {
      alert(`Erreur réseau: ${err.message}`);
    } finally {
      setDispatchingId(null);
    }
  };

  // Send Test Message
  const handleSendTestMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhoneNumber.trim() || !messageTemplate.trim()) return;

    setSendingTest(true);
    setTestFeedback(null);

    try {
      const res = await fetch('/api/campaigns/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agent_id: selectedAgentId,
          recipient_phone: testPhoneNumber.trim(),
          template_text: messageTemplate.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setTestFeedback({ ok: false, message: data.error || 'Échec de l’envoi du test' });
      } else {
        setTestFeedback({ ok: true, message: 'Message test envoyé avec succès sur WhatsApp !' });
      }
    } catch (err: any) {
      setTestFeedback({ ok: false, message: `Erreur: ${err.message}` });
    } finally {
      setSendingTest(false);
    }
  };

  // Save Message Template
  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateTitle.trim() || !templateContent.trim()) return;

    setSavingTemplate(true);
    try {
      const detectedVars = Array.from(templateContent.matchAll(/\{([a-zA-Z0-9_|]+)\}/g)).map(
        (m) => m[1]
      );

      const res = await fetch('/api/campaigns/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: templateTitle.trim(),
          content: templateContent.trim(),
          variables: Array.from(new Set(detectedVars)),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setTemplates((prev) => [data.template, ...prev]);
      setShowTemplateModal(false);
      setTemplateTitle('');
      setTemplateContent('');
    } catch (err: any) {
      alert(err.message || 'Erreur enregistrement modèle');
    } finally {
      setSavingTemplate(false);
    }
  };

  // Register Opt-Out
  const handleRegisterOptOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOptOutPhone.trim()) return;

    setSavingOptOut(true);
    try {
      const res = await fetch('/api/campaigns/opt-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone_number: newOptOutPhone.trim(),
          reason: optOutReason.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setOptOutCount((prev) => prev + 1);
      setShowOptOutModal(false);
      setNewOptOutPhone('+237');
    } catch (err: any) {
      alert(err.message || 'Erreur enregistrement désinscription');
    } finally {
      setSavingOptOut(false);
    }
  };


  // Metrics
  const totalCampaigns = campaigns.length;
  const totalSent = campaigns.reduce((acc, c) => acc + (c.sent_count || 0), 0);
  const totalFailed = campaigns.reduce((acc, c) => acc + (c.failed_count || 0), 0);
  const successRate = totalSent + totalFailed > 0 ? Math.round((totalSent / (totalSent + totalFailed)) * 100) : 100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Megaphone className="h-6 w-6 text-blue-600" />
            <span>Campagnes de Diffusion Groupée</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Diffuser des annonces, promotions et relances ciblées sur WhatsApp avec cadence anti-spam et variables personnalisées.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCampaignForm();
            setShowCreateModal(true);
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-xs hover:bg-blue-700 transition-colors cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Nouvelle Campagne</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Total Campagnes</span>
            <Megaphone className="h-4 w-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{totalCampaigns}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Messages Diffusés</span>
            <Send className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">{totalSent}</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Taux de Délivrance</span>
            <CheckCircle2 className="h-4 w-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold text-blue-600">{successRate}%</div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-2">
            <span className="text-xs font-medium">Désinscriptions (Opt-Out)</span>
            <ShieldBan className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-700">{optOutCount}</div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('campaigns')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'campaigns'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Megaphone className="h-4 w-4" />
          <span>Campagnes ({campaigns.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'templates'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>Modèles de Message ({templates.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('opt_out')}
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'opt_out'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <ShieldBan className="h-4 w-4" />
          <span>Liste d'Opt-Out ({optOutCount})</span>
        </button>
      </div>

      {/* TAB 1: CAMPAIGNS LIST */}
      {activeTab === 'campaigns' && (
        <div className="space-y-4">
          {campaigns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
              <Megaphone className="h-10 w-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-sm font-semibold text-slate-800">Aucune campagne de diffusion</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                Créez votre première campagne pour diffuser des promotions, des voeux ou des rappels à vos contacts WhatsApp.
              </p>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Créer une campagne</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-3">
              {campaigns.map((camp) => {
                const total = camp.total_count || 0;
                const sent = camp.sent_count || 0;
                const percent = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;
                const isDispatching = dispatchingId === camp.id;

                return (
                  <div
                    key={camp.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs hover:border-slate-300 transition-all space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{camp.name}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              camp.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : camp.status === 'in_progress'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : camp.status === 'scheduled'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : camp.status === 'paused'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {camp.status === 'in_progress' && <Loader2 className="h-3 w-3 animate-spin" />}
                            <span>
                              {camp.status === 'completed'
                                ? 'Terminée'
                                : camp.status === 'in_progress'
                                ? 'En cours de diffusion'
                                : camp.status === 'scheduled'
                                ? 'Programmée'
                                : camp.status === 'paused'
                                ? 'En pause'
                                : camp.status === 'error'
                                ? 'Erreur'
                                : 'Brouillon'}
                            </span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          {camp.agents && (
                            <span className="flex items-center gap-1">
                              <Smartphone className="h-3.5 w-3.5 text-slate-400" />
                              <span>{camp.agents.name} ({camp.agents.phone_number || 'Numéro lié'})</span>
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            <span>
                              {camp.target_type === 'all_contacts'
                                ? 'Tous les contacts'
                                : camp.target_type === 'groups'
                                ? `Groupes WhatsApp (${camp.target_group_jids?.length || camp.total_count || 0})`
                                : camp.target_type === 'custom_selection'
                                ? `Contacts spécifiques (${camp.target_contact_ids?.length || camp.total_count || 0})`
                                : `Par tags (${camp.target_tag_ids?.length || 0})`}
                            </span>
                          </span>
                          {(camp.file_name || camp.media_url) && (
                            <span className="flex items-center gap-1 text-[11px] text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full font-medium">
                              <Paperclip className="h-3 w-3" />
                              <span>{camp.file_name || (camp.media_type === 'image' ? 'Image' : 'Document')}</span>
                            </span>
                          )}
                          {camp.associated_link && (
                            <span className="flex items-center gap-1 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
                              <Link2 className="h-3 w-3" />
                              <span>Lien CTA</span>
                            </span>
                          )}
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            <span>Cadence : {camp.delay_seconds}s / msg</span>
                          </span>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-2 self-start sm:self-auto pt-2 sm:pt-0">
                        {camp.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleDispatchCampaign(camp.id)}
                            disabled={isDispatching}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shadow-2xs"
                          >
                            {isDispatching ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : camp.status === 'in_progress' ? (
                              <RefreshCw className="h-3.5 w-3.5" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>{camp.status === 'in_progress' ? 'Continuer le lot' : 'Lancer la diffusion'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Progression des envois</span>
                        <span className="font-semibold tabular-nums">
                          {sent} / {total} messages ({percent}%)
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            camp.status === 'completed' ? 'bg-emerald-500' : 'bg-blue-600'
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>

                    {/* Message Preview Snippet */}
                    <div className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700 font-mono leading-relaxed line-clamp-2">
                      {camp.message_template}
                    </div>

                    {camp.error_message && (
                      <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-xs text-red-700">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{camp.error_message}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MESSAGE TEMPLATES */}
      {activeTab === 'templates' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Préparez des modèles de message avec des variables dynamiques pour automatiser vos diffusions régulières.
            </p>
            <button
              type="button"
              onClick={() => setShowTemplateModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer shadow-2xs"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nouveau Modèle</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {templates.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5 flex flex-col justify-between"
              >
                <div>
                  <h4 className="font-bold text-sm text-slate-900">{tpl.title}</h4>
                  <p className="text-xs text-slate-600 mt-1 whitespace-pre-wrap leading-relaxed line-clamp-4">
                    {tpl.content}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <div className="flex flex-wrap gap-1">
                    {tpl.variables?.map((v) => (
                      <span key={v} className="rounded bg-blue-50 text-blue-700 px-1.5 py-0.5 text-[10px] font-mono">
                        {`{${v}}`}
                      </span>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMessageTemplate(tpl.content);
                      setShowCreateModal(true);
                    }}
                    className="text-xs text-blue-600 font-semibold hover:underline cursor-pointer"
                  >
                    Utiliser
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: OPT-OUT COMPLIANCE */}
      {activeTab === 'opt_out' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <ShieldBan className="h-4 w-4 text-amber-600" />
                  <span>Protection Anti-Spam et Conformité Légale</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Les numéros enregistrés dans cette liste ne recevront JAMAIS de message issu de vos campagnes de diffusion, protégeant ainsi votre compte WhatsApp de signalements et de bannissements.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowOptOutModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter un numéro exclu</span>
              </button>
            </div>

            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3 text-xs text-amber-800 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>Désinscription automatique intelligente</span>
              </div>
              <p>
                Lorsqu'un contact répond "STOP", "Désinscription" ou exprime son refus de recevoir des communications, INNOICA l'ajoute automatiquement à cette liste sans intervention manuelle.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE CAMPAIGN */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-blue-600" />
                <h3 className="font-bold text-base text-slate-900">Nouvelle Campagne de Diffusion</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateCampaign} className="space-y-4">
              {/* Campaign Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nom de la campagne *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Vœux 2026 & Offre Spéciale VIP..."
                  value={campaignName}
                  onChange={(e) => setCampaignName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Agent selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Agent WhatsApp expéditeur *
                </label>
                <select
                  value={selectedAgentId}
                  onChange={(e) => setSelectedAgentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  {agents.map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      {ag.name} {ag.phone_number ? `(${ag.phone_number})` : ''} — {ag.status || 'connecté'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Targeting Type */}
              <div className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">
                  Ciblage des destinataires *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetType('all_contacts')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      targetType === 'all_contacts'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-xs flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-blue-600" />
                      <span>Tous contacts</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Tous les numéros
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetType('custom_selection')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      targetType === 'custom_selection'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-xs flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-blue-600" />
                      <span>Contacts choisis</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {selectedContactIds.length > 0
                        ? `${selectedContactIds.length} sélectionné(s)`
                        : 'Choisir des contacts'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetType('groups')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      targetType === 'groups'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-xs flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-blue-600" />
                      <span>Groupes WhatsApp</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {selectedGroupJids.length > 0
                        ? `${selectedGroupJids.length} sélectionné(s)`
                        : 'Choisir des groupes'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTargetType('tag_filter')}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      targetType === 'tag_filter'
                        ? 'border-blue-600 bg-blue-50/50 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <div className="font-semibold text-xs flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5 text-blue-600" />
                      <span>Par tags</span>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      VIP, Prospects, etc.
                    </p>
                  </button>
                </div>

                {/* Sub-view: Specific Contacts Selector */}
                {targetType === 'custom_selection' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={contactSearchQuery}
                          onChange={(e) => setContactSearchQuery(e.target.value)}
                          placeholder="Rechercher contact par nom ou numéro..."
                          className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedContactIds(contacts.map((c) => c.id))}
                          className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          Tout cocher
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedContactIds([])}
                          className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                        >
                          Effacer
                        </button>
                      </div>
                    </div>

                    <div className="max-h-48 overflow-y-auto studio-scroll space-y-1 pr-1 border border-slate-200/60 rounded-lg p-1.5 bg-white">
                      {filteredModalContacts.length === 0 ? (
                        <p className="text-xs text-slate-400 py-4 text-center">
                          Aucun contact trouvé.
                        </p>
                      ) : (
                        filteredModalContacts.map((c) => {
                          const isSelected = selectedContactIds.includes(c.id);
                          return (
                            <label
                              key={c.id}
                              onClick={() => toggleContactSelection(c.id)}
                              className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-xs ${
                                isSelected ? 'bg-blue-50/80 border border-blue-200' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isSelected ? (
                                  <CheckSquare className="h-4 w-4 text-blue-600 shrink-0" />
                                ) : (
                                  <Square className="h-4 w-4 text-slate-300 shrink-0" />
                                )}
                                <div className="truncate">
                                  <span className="font-semibold text-slate-900 mr-2">
                                    {c.display_name || c.push_name || 'Contact'}
                                  </span>
                                  <span className="text-slate-500 font-mono text-[11px]">
                                    {c.phone_number}
                                  </span>
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between">
                      <span>{selectedContactIds.length} contact(s) sélectionné(s) pour cette diffusion</span>
                    </div>
                  </div>
                )}

                {/* Sub-view: Specific Groups Selector */}
                {targetType === 'groups' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="relative flex-1">
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={groupSearchQuery}
                          onChange={(e) => setGroupSearchQuery(e.target.value)}
                          placeholder="Rechercher un groupe WhatsApp..."
                          className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedGroupJids(groups.map((g) => g.group_jid))}
                          className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          Tout cocher
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedGroupJids([])}
                          className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                        >
                          Effacer
                        </button>
                      </div>
                    </div>

                    <div className="max-h-48 overflow-y-auto studio-scroll space-y-1 pr-1 border border-slate-200/60 rounded-lg p-1.5 bg-white">
                      {filteredModalGroups.length === 0 ? (
                        <p className="text-xs text-slate-400 py-4 text-center">
                          Aucun groupe WhatsApp trouvé pour cet agent.
                        </p>
                      ) : (
                        filteredModalGroups.map((g) => {
                          const isSelected = selectedGroupJids.includes(g.group_jid);
                          return (
                            <label
                              key={g.group_jid}
                              onClick={() => toggleGroupSelection(g.group_jid)}
                              className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-xs ${
                                isSelected ? 'bg-blue-50/80 border border-blue-200' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isSelected ? (
                                  <CheckSquare className="h-4 w-4 text-blue-600 shrink-0" />
                                ) : (
                                  <Square className="h-4 w-4 text-slate-300 shrink-0" />
                                )}
                                <div className="truncate">
                                  <span className="font-semibold text-slate-900 mr-2">
                                    {g.group_name}
                                  </span>
                                  <span className="text-slate-400 font-mono text-[10px]">
                                    {g.group_jid}
                                  </span>
                                </div>
                              </div>
                            </label>
                          );
                        })
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-medium flex items-center justify-between">
                      <span>{selectedGroupJids.length} groupe(s) WhatsApp sélectionné(s)</span>
                    </div>
                  </div>
                )}

                {/* Sub-view: Tag filter */}
                {targetType === 'tag_filter' && (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <span className="text-[11px] font-semibold text-slate-600 block">
                      Sélectionnez les tags ciblés :
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {contactTags.map((tag) => {
                        const isSelected = selectedTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => toggleTagSelection(tag.id)}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold cursor-pointer transition-all ${
                              isSelected ? 'text-white shadow-2xs' : 'bg-white text-slate-700 border border-slate-200'
                            }`}
                            style={isSelected ? { backgroundColor: tag.color } : undefined}
                          >
                            {isSelected && <Check className="h-3 w-3" />}
                            <span>{tag.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Message Composer & Variable Chips */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    Message de diffusion *
                  </label>
                  <div className="flex items-center gap-1 text-[11px] text-slate-500">
                    <span>Variables disponibles :</span>
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{nom}')}
                      className="rounded bg-slate-100 hover:bg-blue-50 hover:text-blue-700 px-1.5 py-0.5 font-mono cursor-pointer"
                    >
                      {'{nom}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{entreprise}')}
                      className="rounded bg-slate-100 hover:bg-blue-50 hover:text-blue-700 px-1.5 py-0.5 font-mono cursor-pointer"
                    >
                      {'{entreprise}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertVariable('{date}')}
                      className="rounded bg-slate-100 hover:bg-blue-50 hover:text-blue-700 px-1.5 py-0.5 font-mono cursor-pointer"
                    >
                      {'{date}'}
                    </button>
                  </div>
                </div>

                <textarea
                  rows={4}
                  required
                  placeholder="Bonjour {nom}, toute l'équipe de {entreprise} vous souhaite..."
                  value={messageTemplate}
                  onChange={(e) => setMessageTemplate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {/* Media & Document Attachment Section */}
              <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Paperclip className="h-3.5 w-3.5 text-blue-600" />
                    <span>Pièce jointe (Image, Document ou Fichier) — Optionnel</span>
                  </label>
                  {uploadingMedia && (
                    <span className="flex items-center gap-1 text-[11px] text-blue-600 font-semibold">
                      <Loader2 className="h-3 w-3 animate-spin" /> Téléversement en cours...
                    </span>
                  )}
                </div>

                {uploadError && (
                  <p className="text-red-600 text-[11px] font-medium">{uploadError}</p>
                )}

                {fileName || mediaUrl ? (
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
                    <div className="flex items-center gap-2 truncate">
                      {mediaType === 'image' ? (
                        <ImageIcon className="h-4 w-4 text-blue-600 shrink-0" />
                      ) : (
                        <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                      )}
                      <span className="font-semibold truncate">{fileName || 'Fichier média'}</span>
                      <span className="text-[10px] text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded font-mono">
                        {mediaType?.toUpperCase()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMediaUrl('');
                        setFileName('');
                        setMediaType(null);
                      }}
                      className="text-slate-400 hover:text-red-600 cursor-pointer ml-2"
                      title="Supprimer la pièce jointe"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 bg-white hover:bg-slate-50 cursor-pointer text-slate-600 text-xs transition-colors">
                      <UploadCloud className="h-4 w-4 text-blue-600" />
                      <span>Uploader image / document (PDF, PNG, JPG, Word...)</span>
                      <input
                        type="file"
                        accept="image/*,.pdf,.doc,.docx,.xlsx,.xls,.txt,.csv"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>

                    <input
                      type="url"
                      placeholder="Ou URL directe du média (https://...)"
                      value={mediaUrl}
                      onChange={(e) => {
                        setMediaUrl(e.target.value);
                        if (e.target.value.match(/\.(jpeg|jpg|png|webp|gif)$/i)) {
                          setMediaType('image');
                        } else {
                          setMediaType('document');
                        }
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}
              </div>

              {/* Associated CTA Link Section */}
              <div className="space-y-1.5 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Lien associé / CTA (Optionnel)</span>
                </label>
                <input
                  type="url"
                  placeholder="Ex: https://innoica.com/promo-speciale ou https://wa.me/..."
                  value={associatedLink}
                  onChange={(e) => setAssociatedLink(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                />
                <p className="text-[10px] text-slate-500">
                  Ce lien sera automatiquement adjoint à la fin du message sous forme d'appel à l'action.
                </p>
              </div>

              {/* Live Preview Card */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    Aperçu en direct WhatsApp (données d'exemple)
                  </span>
                  <span className="text-[10px] text-slate-500 font-medium">
                    {targetType === 'all_contacts'
                      ? 'Tous les contacts'
                      : targetType === 'groups'
                      ? `${selectedGroupJids.length} groupe(s)`
                      : targetType === 'custom_selection'
                      ? `${selectedContactIds.length} contact(s)`
                      : `${selectedTagIds.length} tag(s)`}
                  </span>
                </div>

                {(fileName || mediaUrl) && (
                  <div className="p-2 rounded-lg bg-blue-100/60 border border-blue-200 text-blue-900 flex items-center gap-2">
                    <Paperclip className="h-3.5 w-3.5 text-blue-600" />
                    <span className="font-semibold truncate">{fileName || 'Média attaché'}</span>
                  </div>
                )}

                <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {renderLivePreview(messageTemplate)}
                </p>
              </div>

              {/* Anti-spam delay slider */}
              <div className="space-y-1.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Sliders className="h-3.5 w-3.5 text-blue-600" />
                    <span>Temporisation anti-spam</span>
                  </span>
                  <span className="font-bold text-blue-700 tabular-nums">
                    {delaySeconds} secondes / message
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={1}
                  value={delaySeconds}
                  onChange={(e) => setDelaySeconds(Number(e.target.value))}
                  className="w-full cursor-pointer accent-blue-600"
                />
                <span className="text-[10px] text-slate-500 block">
                  Un délai d'au moins 10 secondes est recommandé par WhatsApp pour éviter d'être identifié comme automate agressif.
                </span>
              </div>

              {/* Test Message & Submit Actions */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowTestModal(true)}
                  disabled={!messageTemplate.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5 text-blue-600" />
                  <span>Tester sur mon WhatsApp</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    Annuler
                  </button>

                  <button
                    type="submit"
                    disabled={submittingCampaign}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shadow-xs"
                  >
                    {submittingCampaign ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                    <span>Créer la campagne</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TEST MESSAGE */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <Send className="h-4 w-4 text-blue-600" />
                <span>Envoyer un message de test</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowTestModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Saisissez votre numéro WhatsApp personnel pour vérifier le rendu réel sur votre téléphone avant de lancer la diffusion groupée.
            </p>

            <form onSubmit={handleSendTestMessage} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Numéro de téléphone test
                </label>
                <input
                  type="text"
                  required
                  placeholder="+237695923604"
                  value={testPhoneNumber}
                  onChange={(e) => setTestPhoneNumber(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              {testFeedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs flex items-center gap-2 ${
                    testFeedback.ok
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {testFeedback.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                  <span>{testFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTestModal(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Fermer
                </button>
                <button
                  type="submit"
                  disabled={sendingTest}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {sendingTest ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  <span>Envoyer maintenant</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: NEW MESSAGE TEMPLATE */}
      {showTemplateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <FileText className="h-4 w-4 text-blue-600" />
                <span>Nouveau Modèle de Message</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTemplate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Titre du modèle</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Relance Devis J+3"
                  value={templateTitle}
                  onChange={(e) => setTemplateTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">Contenu du message</label>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleInsertTemplateVariable('{nom}')}
                      className="rounded bg-slate-100 px-1 py-0.5 hover:bg-blue-50 font-mono"
                    >
                      {'{nom}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertTemplateVariable('{entreprise}')}
                      className="rounded bg-slate-100 px-1 py-0.5 hover:bg-blue-50 font-mono"
                    >
                      {'{entreprise}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleInsertTemplateVariable('{date}')}
                      className="rounded bg-slate-100 px-1 py-0.5 hover:bg-blue-50 font-mono"
                    >
                      {'{date}'}
                    </button>
                  </div>
                </div>
                <textarea
                  rows={4}
                  required
                  placeholder="Bonjour {nom}, nous faisons suite à votre demande..."
                  value={templateContent}
                  onChange={(e) => setTemplateContent(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTemplateModal(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingTemplate}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {savingTemplate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Enregistrer</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER OPT-OUT */}
      {showOptOutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h4 className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <ShieldBan className="h-4 w-4 text-amber-600" />
                <span>Ajouter un Numéro Exclu</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowOptOutModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterOptOut} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Numéro WhatsApp à exclure
                </label>
                <input
                  type="text"
                  required
                  placeholder="+237690000000"
                  value={newOptOutPhone}
                  onChange={(e) => setNewOptOutPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Motif de l'exclusion
                </label>
                <input
                  type="text"
                  value={optOutReason}
                  onChange={(e) => setOptOutReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOptOutModal(false)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingOptOut}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {savingOptOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Exclure ce numéro</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
