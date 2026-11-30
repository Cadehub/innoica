'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { AutoGrowTextarea } from '@/components/auto-grow-textarea';
import { PlanSlug } from '@innoica/shared';
import {
  MessageSquare,
  Search,
  Bot,
  User,
  Send,
  Loader2,
  CheckCheck,
  PauseCircle,
  PlayCircle,
  AlertTriangle,
  ArrowLeft,
  PanelRight,
  Brain,
  Plus,
  Trash2,
  X,
  Phone,
  CornerDownLeft,
  CornerUpLeft,
  ChevronUp,
  Mic,
  Tag as TagIcon,
  Users,
  Filter,
  FileText,
  Check,
  Image as ImageIcon,
  Play,
  Pause,
  Download,
  ExternalLink,
  Maximize2,
  Volume2,
  UserCheck,
} from 'lucide-react';

export interface ContactTag {
  id: string;
  name: string;
  color: string;
}

export interface MessageTag {
  id: string;
  name: string;
  color: string;
}

interface InboxClientProps {
  workspaceId: string;
  initialConversations: any[];
  initialReplyCounts: Record<string, number>;
  workspaceAgents: any[];
  initialContactTags: ContactTag[];
  initialContactMappings: { contact_id: string; tag_id: string }[];
  initialMessageTags: MessageTag[];
  planSlug: PlanSlug;
  maxRepliesPerConv: number | null;
  maxNewConvs: number | null;
  usedNewConvs: number;
}

const PAGE_SIZE = 60;

const PRESET_TAG_COLORS = [
  '#3b82f6', // blue
  '#ef4444', // red
  '#10b981', // green
  '#f59e0b', // amber
  '#8b5cf6', // purple
  '#ec4899', // pink
  '#06b6d4', // cyan
  '#64748b', // slate
];

export function InboxClient({
  workspaceId,
  initialConversations,
  initialReplyCounts,
  workspaceAgents,
  initialContactTags,
  initialContactMappings,
  initialMessageTags,
  planSlug,
  maxRepliesPerConv,
  maxNewConvs,
  usedNewConvs,
}: InboxClientProps) {
  const supabase = useMemo(() => createClient(), []);

  const [conversations, setConversations] = useState<any[]>(initialConversations);
  const [replyCounts, setReplyCounts] = useState<Record<string, number>>(initialReplyCounts);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    initialConversations[0]?.id || null
  );
  const selectedConvIdRef = useRef<string | null>(selectedConvId);
  useEffect(() => {
    selectedConvIdRef.current = selectedConvId;
  }, [selectedConvId]);

  const [showMobileThread, setShowMobileThread] = useState(false);
  const [showInspector, setShowInspector] = useState(true);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<'all' | 'ai_active' | 'human_takeover' | 'paused'>(
    'all'
  );
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [convTypeFilter, setConvTypeFilter] = useState<'all' | 'individual' | 'group'>('all');
  const [contactTagFilter, setContactTagFilter] = useState<string>('all');

  // Contact Tags & Mappings State
  const [contactTags, setContactTags] = useState<ContactTag[]>(initialContactTags);
  const [contactMappings, setContactMappings] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const m of initialContactMappings) {
      if (!map[m.contact_id]) map[m.contact_id] = [];
      map[m.contact_id].push(m.tag_id);
    }
    return map;
  });

  // Message Tags & Mappings State
  const [messageTags, setMessageTags] = useState<MessageTag[]>(initialMessageTags);
  const [messageMappings, setMessageMappings] = useState<Record<string, MessageTag[]>>({});
  const [activeTagMenuMsgId, setActiveTagMenuMsgId] = useState<string | null>(null);

  // New Tag Creation Inputs
  const [newContactTagName, setNewContactTagName] = useState('');
  const [newContactTagColor, setNewContactTagColor] = useState(PRESET_TAG_COLORS[0]);
  const [isCreatingContactTag, setIsCreatingContactTag] = useState(false);

  const [newMessageTagName, setNewMessageTagName] = useState('');
  const [newMessageTagColor, setNewMessageTagColor] = useState(PRESET_TAG_COLORS[1]);
  const [isCreatingMessageTag, setIsCreatingMessageTag] = useState(false);

  // Thread Messages & Pagination
  const [messages, setMessages] = useState<any[]>([]);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Composer & Quoted Replies
  const [replyText, setReplyText] = useState('');
  const [replyingToMessage, setReplyingToMessage] = useState<any | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [enterToSend, setEnterToSend] = useState(true);

  // Inspector Memories
  const [contactMemories, setContactMemories] = useState<any[]>([]);
  const [conversationMemories, setConversationMemories] = useState<any[]>([]);
  const [newMemScope, setNewMemScope] = useState<'contact' | 'conversation'>('contact');
  const [newMemKey, setNewMemKey] = useState('');
  const [newMemValue, setNewMemValue] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);

  const selectedConversation = conversations.find((c) => c.id === selectedConvId) || null;

  useEffect(() => {
    const stored = window.localStorage.getItem('innoica_inbox_enter_to_send');
    if (stored === 'false') setEnterToSend(false);
  }, []);

  const toggleEnterToSend = () => {
    setEnterToSend((prev) => {
      const next = !prev;
      window.localStorage.setItem('innoica_inbox_enter_to_send', next ? 'true' : 'false');
      return next;
    });
  };

  // Media Viewer & Lightbox State
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    caption?: string;
    fileName?: string;
  } | null>(null);

  // Close lightbox on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lightboxImage) {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxImage]);

  // Audio Playback State & Controls
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioProgress, setAudioProgress] = useState<Record<string, number>>({});
  const [audioDurations, setAudioDurations] = useState<Record<string, { current: number; total: number }>>({});
  const audioElementsRef = useRef<Record<string, HTMLAudioElement>>({});

  const toggleAudio = (msgId: string, src: string) => {
    if (playingAudioId === msgId) {
      const active = audioElementsRef.current[msgId];
      if (active) {
        active.pause();
      }
      setPlayingAudioId(null);
      return;
    }

    if (playingAudioId && audioElementsRef.current[playingAudioId]) {
      audioElementsRef.current[playingAudioId].pause();
    }

    let audio = audioElementsRef.current[msgId];
    if (!audio) {
      audio = new Audio(src);
      audioElementsRef.current[msgId] = audio;

      audio.ontimeupdate = () => {
        if (!audio.duration) return;
        const pct = (audio.currentTime / audio.duration) * 100;
        setAudioProgress((prev) => ({ ...prev, [msgId]: pct }));
        setAudioDurations((prev) => ({
          ...prev,
          [msgId]: { current: audio.currentTime, total: audio.duration },
        }));
      };

      audio.onended = () => {
        setPlayingAudioId(null);
        setAudioProgress((prev) => ({ ...prev, [msgId]: 0 }));
      };

      audio.onerror = () => {
        setPlayingAudioId(null);
      };
    }

    audio.play().catch(() => setPlayingAudioId(null));
    setPlayingAudioId(msgId);
  };

  const seekAudio = (msgId: string, percent: number) => {
    const audio = audioElementsRef.current[msgId];
    if (audio && audio.duration) {
      audio.currentTime = (percent / 100) * audio.duration;
      setAudioProgress((prev) => ({ ...prev, [msgId]: percent }));
    }
  };

  // Clean up audio elements on unmount
  useEffect(() => {
    return () => {
      Object.values(audioElementsRef.current).forEach((audio) => {
        audio.pause();
        audio.src = '';
      });
    };
  }, []);

  const formatAudioTime = (sec?: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Group & Individual conversation counts
  const { individualCount, groupCount } = useMemo(() => {
    let individual = 0;
    let group = 0;
    for (const c of conversations) {
      const p = c.contacts?.phone_number || '';
      const isG = p.includes('@g.us') || p.includes('-') || Boolean(c.is_group);
      if (isG) group++;
      else individual++;
    }
    return { individualCount: individual, groupCount: group };
  }, [conversations]);

  // Load message tag mappings for visible messages
  const loadMessageTagMappings = async (msgIds: string[]) => {
    if (!msgIds.length) return;
    try {
      const { data } = await supabase
        .from('message_tag_mappings')
        .select('message_id, tag_id, message_tags(*)')
        .in('message_id', msgIds);

      if (data) {
        const map: Record<string, MessageTag[]> = {};
        for (const item of data) {
          if (!map[item.message_id]) map[item.message_id] = [];
          if (item.message_tags) {
            const tags = Array.isArray(item.message_tags)
              ? item.message_tags
              : [item.message_tags];
            map[item.message_id].push(...(tags as unknown as MessageTag[]));
          }
        }
        setMessageMappings((prev) => ({ ...prev, ...map }));
      }
    } catch {
      // ignore
    }
  };

  // Load selected conversation messages + mark read + load memories
  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      return;
    }

    const activeConv = conversations.find((c) => c.id === selectedConvId);
    setSendError(null);
    setReplyingToMessage(null);

    let active = true;

    const loadInitial = async () => {
      setLoadingMessages(true);
      const { data } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', selectedConvId)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE + 1);

      if (!active) return;
      const rows = data || [];
      setHasOlderMessages(rows.length > PAGE_SIZE);
      const ordered = rows.slice(0, PAGE_SIZE).reverse();
      setMessages(ordered);
      setLoadingMessages(false);

      if (ordered.length > 0) {
        loadMessageTagMappings(ordered.map((m) => m.id));
      }

      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
      });

      if (activeConv?.unread_count > 0) {
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConvId ? { ...c, unread_count: 0 } : c))
        );
        fetch('/api/conversations/mode', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId: selectedConvId, markRead: true }),
        }).catch(() => null);
      }

      if (activeConv?.contact_id) {
        fetch(
          `/api/memories?contactId=${encodeURIComponent(
            activeConv.contact_id
          )}&conversationId=${encodeURIComponent(selectedConvId)}`
        )
          .then((r) => r.json())
          .then((mem) => {
            if (!active || !mem.success) return;
            setContactMemories(mem.contactMemories || []);
            setConversationMemories(mem.conversationMemories || []);
          })
          .catch(() => null);
      }
    };

    loadInitial();

    const msgChannel = supabase
      .channel(`inbox-msg-${selectedConvId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${selectedConvId}`,
        },
        (payload: any) => {
          const row = payload.new;
          if (!row?.id) return;
          setMessages((prev) => {
            const exists = prev.some((m) => m.id === row.id);
            if (exists) {
              return prev.map((m) => (m.id === row.id ? { ...m, ...row } : m));
            }
            return [...prev, row];
          });
          if (payload.eventType === 'INSERT' && (row.sender_type === 'agent' || row.sender_type === 'ai')) {
            setReplyCounts((prev) => ({
              ...prev,
              [selectedConvId]: (prev[selectedConvId] || 0) + 1,
            }));
          }
          requestAnimationFrame(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(msgChannel);
    };
  }, [selectedConvId, supabase]);

  // Global conversation real-time sync
  useEffect(() => {
    const convChannel = supabase
      .channel('inbox-conversations-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        async (payload: any) => {
          const updated = payload.new;
          if (!updated?.id) return;

          setConversations((prev) => {
            const exists = prev.some((c) => c.id === updated.id);
            if (exists) {
              return prev
                .map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
                .sort(
                  (a, b) =>
                    new Date(b.last_message_at || b.updated_at).getTime() -
                    new Date(a.last_message_at || a.updated_at).getTime()
                );
            }
            return prev;
          });
        }
      )
      .subscribe();

    const globalMsgChannel = supabase
      .channel('inbox-global-messages-sync')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload: any) => {
          const newMsg = payload.new;
          if (!newMsg?.conversation_id) return;

          const isCurrentActive = newMsg.conversation_id === selectedConvIdRef.current;
          const isContactMsg =
            newMsg.sender_type === 'contact' || newMsg.direction === 'inbound';

          setConversations((prev) => {
            const target = prev.find((c) => c.id === newMsg.conversation_id);
            if (!target) {
              // Hydrate new conversation asynchronously
              supabase
                .from('conversations')
                .select('*, contacts(*), agents(id, name, workspace_id, status)')
                .eq('id', newMsg.conversation_id)
                .maybeSingle()
                .then(({ data: fullConv }) => {
                  if (fullConv) {
                    setConversations((current) => {
                      if (current.some((c) => c.id === fullConv.id)) return current;
                      return [
                        {
                          ...fullConv,
                          unread_count: isCurrentActive ? 0 : isContactMsg ? 1 : 0,
                          last_message_at: newMsg.created_at,
                        },
                        ...current,
                      ];
                    });
                  }
                });
              return prev;
            }

            const updatedConv = {
              ...target,
              last_message_at: newMsg.created_at,
              unread_count: isCurrentActive
                ? 0
                : (target.unread_count || 0) + (isContactMsg ? 1 : 0),
            };

            return [updatedConv, ...prev.filter((c) => c.id !== target.id)];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(convChannel);
      supabase.removeChannel(globalMsgChannel);
    };
  }, [supabase]);

  const handleLoadOlderMessages = async () => {
    if (!selectedConvId || loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    const oldest = messages[0];
    const { data } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', selectedConvId)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE + 1);

    const rows = data || [];
    setHasOlderMessages(rows.length > PAGE_SIZE);
    const olderSlice = rows.slice(0, PAGE_SIZE).reverse();
    setMessages((prev) => [...olderSlice, ...prev]);
    if (olderSlice.length > 0) {
      loadMessageTagMappings(olderSlice.map((m) => m.id));
    }
    setLoadingOlder(false);
  };

  const handleChangeControlMode = async (newMode: 'ai_active' | 'human_takeover' | 'paused') => {
    if (!selectedConvId) return;
    const oldMode = selectedConversation?.control_mode;
    setConversations((prev) =>
      prev.map((c) => (c.id === selectedConvId ? { ...c, control_mode: newMode } : c))
    );
    try {
      const res = await fetch('/api/conversations/mode', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedConvId,
          controlMode: newMode,
          mode: newMode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur mise à jour mode');
      }
      if (data.conversation) {
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConvId ? { ...c, control_mode: data.conversation.control_mode } : c))
        );
      }
    } catch {
      // rollback
      if (oldMode) {
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConvId ? { ...c, control_mode: oldMode } : c))
        );
      }
    }
  };

  const handleSendManualReply = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const content = replyText.trim();
    if (!content || !selectedConversation || sendingReply) return;

    const draft = content;
    const currentQuote = replyingToMessage;
    const tempId = `optimistic-${Date.now()}`;
    const optimisticMessage = {
      id: tempId,
      conversation_id: selectedConversation.id,
      sender_type: 'operator',
      direction: 'outbound',
      content: draft,
      quoted_message_id: currentQuote?.id || null,
      quoted_content: currentQuote?.content?.slice(0, 300) || null,
      quoted_sender: currentQuote?.sender_type || null,
      created_at: new Date().toISOString(),
      status: 'sending',
    };

    setReplyText('');
    setReplyingToMessage(null);
    setSendingReply(true);
    setSendError(null);
    setMessages((prev) => [...prev, optimisticMessage]);
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });

    try {
      const res = await fetch('/api/conversations/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: selectedConversation.id,
          content: draft,
          quotedMessageId: currentQuote?.id || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erreur lors de l'envoi du message");
      }

      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedConversation.id
            ? {
                ...c,
                control_mode: 'human_takeover',
                last_message_at: new Date().toISOString(),
              }
            : c
        )
      );

      if (data.message) {
        setMessages((prev) => prev.map((m) => (m.id === tempId ? data.message : m)));
      }

      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    } catch (err: any) {
      setSendError(err.message);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyText(draft);
      setReplyingToMessage(currentQuote);
    } finally {
      setSendingReply(false);
    }
  };

  // Tag Management Functions
  const handleAssignContactTag = async (contactId: string, tagId: string) => {
    const existing = contactMappings[contactId] || [];
    if (existing.includes(tagId)) {
      // Unassign
      setContactMappings((prev) => ({
        ...prev,
        [contactId]: (prev[contactId] || []).filter((id) => id !== tagId),
      }));
      await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unassign', type: 'contact', contactId, tagId }),
      }).catch(() => {});
    } else {
      // Assign
      setContactMappings((prev) => ({
        ...prev,
        [contactId]: [...(prev[contactId] || []), tagId],
      }));
      await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assign', type: 'contact', contactId, tagId }),
      }).catch(() => {});
    }
  };

  const handleCreateContactTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newContactTagName.trim();
    const contactId = selectedConversation?.contacts?.id || selectedConversation?.contact_id;
    if (!name) return;
    setIsCreatingContactTag(true);
    try {
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          type: 'contact',
          name,
          color: newContactTagColor,
          contactId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.tag) {
        setContactTags((prev) => [...prev, data.tag]);
        if (contactId) {
          setContactMappings((prev) => ({
            ...prev,
            [contactId]: [...(prev[contactId] || []), data.tag.id],
          }));
        }
        setNewContactTagName('');
      }
    } finally {
      setIsCreatingContactTag(false);
    }
  };

  const handleToggleMessageTag = async (messageId: string, tag: MessageTag) => {
    const currentTags = messageMappings[messageId] || [];
    const hasTag = currentTags.some((t) => t.id === tag.id);

    if (hasTag) {
      setMessageMappings((prev) => ({
        ...prev,
        [messageId]: (prev[messageId] || []).filter((t) => t.id !== tag.id),
      }));
      await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unassign', type: 'message', messageId, tagId: tag.id }),
      }).catch(() => {});
    } else {
      setMessageMappings((prev) => ({
        ...prev,
        [messageId]: [...(prev[messageId] || []), tag],
      }));
      await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'assign', type: 'message', messageId, tagId: tag.id }),
      }).catch(() => {});
    }
  };

  const handleCreateMessageTag = async (e: React.FormEvent, messageId: string) => {
    e.preventDefault();
    const name = newMessageTagName.trim();
    if (!name) return;
    setIsCreatingMessageTag(true);
    try {
      const res = await fetch('/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          type: 'message',
          name,
          color: newMessageTagColor,
          messageId,
        }),
      });
      const data = await res.json();
      if (res.ok && data.tag) {
        setMessageTags((prev) => [...prev, data.tag]);
        setMessageMappings((prev) => ({
          ...prev,
          [messageId]: [...(prev[messageId] || []), data.tag],
        }));
        setNewMessageTagName('');
      }
    } finally {
      setIsCreatingMessageTag(false);
    }
  };

  // Memories
  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemKey.trim() || !newMemValue.trim() || !selectedConversation) return;

    setSavingMemory(true);
    try {
      const res = await fetch('/api/memories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scope: newMemScope,
          contactId: selectedConversation.contact_id || selectedConversation.contacts?.id,
          conversationId: selectedConvId,
          key: newMemKey.trim(),
          value: newMemValue.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.memory) {
        if (newMemScope === 'contact') {
          setContactMemories((prev) => [
            data.memory,
            ...prev.filter((m) => m.id !== data.memory.id),
          ]);
        } else {
          setConversationMemories((prev) => [
            data.memory,
            ...prev.filter((m) => m.id !== data.memory.id),
          ]);
        }
        setNewMemKey('');
        setNewMemValue('');
      }
    } finally {
      setSavingMemory(false);
    }
  };

  const handleDeleteMemory = async (scope: 'contact' | 'conversation', id: string) => {
    const res = await fetch('/api/memories', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope, id }),
    });
    if (res.ok) {
      if (scope === 'contact') {
        setContactMemories((prev) => prev.filter((m) => m.id !== id));
      } else {
        setConversationMemories((prev) => prev.filter((m) => m.id !== id));
      }
    }
  };

  // Filter conversations
  const filteredConversations = conversations.filter((conv) => {
    if (modeFilter !== 'all' && conv.control_mode !== modeFilter) return false;
    if (agentFilter !== 'all' && conv.agent_id !== agentFilter) return false;

    const phone = conv.contacts?.phone_number || '';
    const isGroup = phone.includes('@g.us') || phone.includes('-') || Boolean(conv.is_group);
    if (convTypeFilter === 'individual' && isGroup) return false;
    if (convTypeFilter === 'group' && !isGroup) return false;

    if (contactTagFilter !== 'all') {
      const cId = conv.contact_id || conv.contacts?.id;
      const assigned = contactMappings[cId] || [];
      if (!assigned.includes(contactTagFilter)) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const contactName = (
        conv.contacts?.display_name ||
        conv.contacts?.push_name ||
        conv.group_name ||
        conv.metadata?.group_name ||
        conv.metadata?.subject ||
        conv.metadata?.name ||
        ''
      ).toLowerCase();
      const agentName = (conv.agents?.name || '').toLowerCase();
      if (!contactName.includes(q) && !phone.toLowerCase().includes(q) && !agentName.includes(q)) {
        return false;
      }
    }
    return true;
  });

  const formatDoualaTime = (iso?: string) => {
    if (!iso) return '';
    return new Date(iso).toLocaleTimeString('fr-FR', {
      timeZone: 'Africa/Douala',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getInitials = (conv: any) => {
    const label =
      conv.contacts?.display_name ||
      conv.contacts?.push_name ||
      conv.contacts?.phone_number ||
      'C';
    return String(label).trim().slice(0, 2).toUpperCase();
  };

  const selectedContactId =
    selectedConversation?.contacts?.id || selectedConversation?.contact_id;
  const currentContactTagIds = selectedContactId ? contactMappings[selectedContactId] || [] : [];

  // Inspector Panel (Notes complètement retirées!)
  const inspectorPanel = selectedConversation && (
    <div className="flex flex-col h-full bg-white">
      <div className="p-4 border-b border-slate-100 flex items-center justify-between shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Détails & Tags Contact
        </span>
        <button
          type="button"
          onClick={() => {
            setShowInspector(false);
            setMobileInspectorOpen(false);
          }}
          className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5 text-xs">
        {/* Contact Identity */}
        <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-2">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center shrink-0">
              {getInitials(selectedConversation)}
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 truncate">
                {selectedConversation.contacts?.display_name ||
                  selectedConversation.contacts?.push_name ||
                  'Contact WhatsApp'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono flex items-center gap-1">
                <Phone className="h-3 w-3" />
                {selectedConversation.contacts?.phone_number}
              </div>
            </div>
          </div>
          <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Agent assigné :</span>
            <span className="font-semibold text-slate-800">{selectedConversation.agents?.name}</span>
          </div>
          {planSlug === 'free' && maxRepliesPerConv !== null && (
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500">Réponses IA aujourd'hui :</span>
              <span
                className={`font-bold ${
                  (replyCounts[selectedConversation.id] || 0) >= maxRepliesPerConv
                    ? 'text-red-600'
                    : 'text-blue-600'
                }`}
              >
                {replyCounts[selectedConversation.id] || 0} / {maxRepliesPerConv}
              </span>
            </div>
          )}
          {selectedConversation.preferred_language && (
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500">Langue détectée :</span>
              <span className="rounded bg-blue-50 px-1.5 py-0.5 font-bold uppercase text-blue-700">
                {selectedConversation.preferred_language}
              </span>
            </div>
          )}
        </div>

        {/* Contact Tags Section */}
        <div className="space-y-2.5 rounded-xl border border-blue-100 bg-blue-50/30 p-3.5">
          <div className="flex items-center justify-between">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <TagIcon className="h-3.5 w-3.5 text-blue-600" />
              <span>Tags Contact</span>
            </div>
            <span className="text-[10px] text-slate-500">
              {currentContactTagIds.length} assigné(s)
            </span>
          </div>

          {/* Active Contact Tag Pills */}
          <div className="flex flex-wrap gap-1.5">
            {contactTags.length === 0 ? (
              <span className="text-[11px] text-slate-400">Aucun tag créé.</span>
            ) : (
              contactTags.map((tag) => {
                const isAssigned = currentContactTagIds.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() =>
                      selectedContactId && handleAssignContactTag(selectedContactId, tag.id)
                    }
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-all cursor-pointer ${
                      isAssigned
                        ? 'text-white shadow-2xs'
                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                    }`}
                    style={isAssigned ? { backgroundColor: tag.color } : undefined}
                  >
                    {isAssigned && <Check className="h-3 w-3" />}
                    <span>{tag.name}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Inline Create Contact Tag Form */}
          <form onSubmit={handleCreateContactTag} className="pt-2 border-t border-blue-100 space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Nouveau tag (ex: VIP, Prospect)..."
                value={newContactTagName}
                onChange={(e) => setNewContactTagName(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isCreatingContactTag || !newContactTagName.trim()}
                className="rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {isCreatingContactTag ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
              </button>
            </div>
            {/* Color swatches */}
            <div className="flex items-center gap-1">
              {PRESET_TAG_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setNewContactTagColor(c)}
                  className={`h-4 w-4 rounded-full transition-transform cursor-pointer ${
                    newContactTagColor === c ? 'scale-125 ring-2 ring-blue-500' : 'opacity-80'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </form>
        </div>

        {/* Clarification Context */}
        {selectedConversation.clarification_state && (
          <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3 space-y-2 text-[11px]">
            <div className="font-bold text-amber-900 flex items-center justify-between">
              <span>Contexte & Clarifications</span>
              {selectedConversation.clarification_state.awaitingConfirmation && (
                <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  Confirmation attendue
                </span>
              )}
            </div>
            {Array.isArray(selectedConversation.clarification_state.validatedFacts) &&
              selectedConversation.clarification_state.validatedFacts.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-600 mb-1">Éléments validés :</div>
                  <div className="flex flex-wrap gap-1">
                    {selectedConversation.clarification_state.validatedFacts.map((f: string) => (
                      <span
                        key={f}
                        className="rounded-md bg-white border border-amber-200 px-1.5 py-0.5 text-slate-700"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            {Array.isArray(selectedConversation.clarification_state.ambiguousPoints) &&
              selectedConversation.clarification_state.ambiguousPoints.length > 0 && (
                <div className="text-amber-800">
                  <span className="font-semibold">À préciser : </span>
                  {selectedConversation.clarification_state.ambiguousPoints.join(', ')}
                </div>
              )}
          </div>
        )}

        {/* Add Memory */}
        <form onSubmit={handleAddMemory} className="space-y-2 pt-2 border-t border-slate-100">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <Brain className="h-3.5 w-3.5 text-violet-600" />
            <span>Ajouter une mémoire</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setNewMemScope('contact')}
              className={`rounded-lg py-1 text-[11px] font-semibold border cursor-pointer ${
                newMemScope === 'contact'
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              Contact durable
            </button>
            <button
              type="button"
              onClick={() => setNewMemScope('conversation')}
              className={`rounded-lg py-1 text-[11px] font-semibold border cursor-pointer ${
                newMemScope === 'conversation'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 text-slate-600 border-slate-200'
              }`}
            >
              Conversation
            </button>
          </div>
          <input
            type="text"
            placeholder="Clé (ex: ville, budget)"
            value={newMemKey}
            onChange={(e) => setNewMemKey(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Valeur (ex: Douala)"
            value={newMemValue}
            onChange={(e) => setNewMemValue(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            disabled={savingMemory || !newMemKey.trim() || !newMemValue.trim()}
            className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3 w-3" /> Enregistrer
          </button>
        </form>

        {/* Contact Memories */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Mémoire durable contact ({contactMemories.length})
          </div>
          {contactMemories.length === 0 ? (
            <p className="text-[11px] text-slate-400">Aucune information mémorisée.</p>
          ) : (
            contactMemories.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200/70 p-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-800 truncate">{m.key}</div>
                  <div className="text-slate-600 break-words">{m.value}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMemory('contact', m.id)}
                  className="text-slate-400 hover:text-red-600 p-1 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Conversation Memories */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Contexte conversation ({conversationMemories.length})
          </div>
          {conversationMemories.length === 0 ? (
            <p className="text-[11px] text-slate-400">Aucun élément de fil enregistré.</p>
          ) : (
            conversationMemories.map((m) => (
              <div
                key={m.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-blue-50/60 border border-blue-100 p-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-blue-900 truncate">{m.key}</div>
                  <div className="text-blue-800 break-words">{m.value}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteMemory('conversation', m.id)}
                  className="text-slate-400 hover:text-red-600 p-1 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="h-full w-full flex overflow-hidden bg-white">
      {/* LEFT PANE: Conversations List with Enhanced Filters */}
      <section
        className={`${
          showMobileThread ? 'hidden md:flex' : 'flex'
        } w-full md:w-84 lg:w-92 shrink-0 flex-col border-r border-slate-200 bg-white min-h-0`}
      >
        <div className="p-3.5 border-b border-slate-100 space-y-2.5 shrink-0 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <h1 className="text-sm font-bold text-slate-900">Inbox WhatsApp</h1>
            {planSlug === 'free' && (
              <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                10 rép. IA / jour
              </span>
            )}
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher contact, groupe, numéro ou agent..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          {/* Type Filter (Tous / Individuels / Groupes) */}
          <div className="grid grid-cols-3 gap-1 bg-slate-200/60 p-0.5 rounded-lg text-[11px] font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => setConvTypeFilter('all')}
              className={`py-1 rounded-md transition-colors cursor-pointer ${
                convTypeFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              Tous ({conversations.length})
            </button>
            <button
              type="button"
              onClick={() => setConvTypeFilter('individual')}
              className={`py-1 rounded-md transition-colors cursor-pointer ${
                convTypeFilter === 'individual' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              Individuels ({individualCount})
            </button>
            <button
              type="button"
              onClick={() => setConvTypeFilter('group')}
              className={`py-1 rounded-md transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                convTypeFilter === 'group' ? 'bg-white text-slate-900 shadow-2xs' : 'hover:text-slate-900'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>Groupes ({groupCount})</span>
            </button>
          </div>

          {/* Agent Filter & Tag Filter Dropdowns */}
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:outline-none"
            >
              <option value="all">Tous les agents</option>
              {workspaceAgents.map((ag) => (
                <option key={ag.id} value={ag.id}>
                  {ag.name}
                </option>
              ))}
            </select>

            <select
              value={contactTagFilter}
              onChange={(e) => setContactTagFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:outline-none"
            >
              <option value="all">Tous les tags</option>
              {contactTags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  Tag: {tag.name}
                </option>
              ))}
            </select>
          </div>

          {/* Mode Pill Filter */}
          <div className="flex items-center gap-1 overflow-x-auto studio-scroll py-0.5 shrink-0">
            {(
              [
                { id: 'all', label: 'Toutes' },
                { id: 'ai_active', label: 'IA' },
                { id: 'human_takeover', label: 'Humain' },
                { id: 'paused', label: 'Pause' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setModeFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap min-w-max transition-colors ${
                  modeFilter === f.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conversations List Items */}
        <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-slate-100">
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Aucune conversation ne correspond à vos filtres.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const isSelected = conv.id === selectedConvId;
              const todayReplies = replyCounts[conv.id] || 0;
              const contactId = conv.contact_id || conv.contacts?.id;
              const assignedTagIds = contactId ? contactMappings[contactId] || [] : [];
              const assignedTags = contactTags.filter((t) => assignedTagIds.includes(t.id));
              const isGroup =
                conv.contacts?.phone_number?.includes('@g.us') ||
                conv.contacts?.phone_number?.includes('-') ||
                Boolean(conv.is_group);

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setSelectedConvId(conv.id);
                    setShowMobileThread(true);
                  }}
                  className={`w-full text-left px-3 py-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-zinc-100 border-l-2 border-l-zinc-900' : 'hover:bg-zinc-50'
                  }`}
                >
                  <div
                    className={`h-9 w-9 rounded-lg font-medium text-xs flex items-center justify-center shrink-0 ${
                      isGroup
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {isGroup ? <Users className="h-4 w-4" /> : getInitials(conv)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-900 truncate">
                        {isGroup
                          ? conv.group_name ||
                            conv.metadata?.group_name ||
                            conv.metadata?.subject ||
                            conv.contacts?.display_name ||
                            'Groupe WhatsApp'
                          : conv.contacts?.display_name ||
                            conv.contacts?.push_name ||
                            conv.contacts?.phone_number ||
                            'Inconnu'}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-zinc-400 shrink-0">
                        {formatDoualaTime(conv.last_message_at || conv.updated_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-[11px] text-zinc-500 truncate">
                        {conv.agents?.name}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {conv.unread_count > 0 && (
                          <span className="rounded bg-zinc-900 px-1.5 py-0.2 text-[10px] font-mono tabular-nums text-white">
                            {conv.unread_count}
                          </span>
                        )}
                        {planSlug === 'free' && maxRepliesPerConv !== null && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[9px] font-mono tabular-nums text-zinc-600">
                            {todayReplies}/{maxRepliesPerConv}
                          </span>
                        )}
                        <span
                          className={`h-2 w-2 rounded-full ${
                            conv.control_mode === 'human_takeover'
                              ? 'bg-amber-500'
                              : conv.control_mode === 'paused'
                              ? 'bg-zinc-400'
                              : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Contact Tag Chips in Conversation Item */}
                    {assignedTags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {assignedTags.map((t) => (
                          <span
                            key={t.id}
                            className="rounded px-1.5 py-0.2 text-[9px] font-semibold text-white"
                            style={{ backgroundColor: t.color }}
                          >
                            {t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* CENTER PANE: Active Thread */}
      <section
        className={`${
          showMobileThread ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 min-h-0 flex-col bg-[#efeae2]/35`}
      >
        {selectedConversation ? (
          <>
            {/* Fixed Thread Header */}
            <header className="shrink-0 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowMobileThread(false)}
                  className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
                  aria-label="Retour aux conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                {(() => {
                  const phone = selectedConversation.contacts?.phone_number || '';
                  const isGroup = phone.includes('@g.us') || phone.includes('-') || Boolean(selectedConversation.is_group);
                  return (
                    <>
                      <div
                        className={`h-9 w-9 rounded-xl text-xs font-bold flex items-center justify-center shrink-0 ${
                          isGroup ? 'bg-amber-100 text-amber-800' : 'bg-zinc-900 text-white'
                        }`}
                      >
                        {isGroup ? <Users className="h-4 w-4" /> : getInitials(selectedConversation)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-zinc-900 truncate flex items-center gap-2">
                          <span className="truncate">
                            {isGroup
                              ? selectedConversation.group_name ||
                                selectedConversation.metadata?.group_name ||
                                selectedConversation.metadata?.subject ||
                                selectedConversation.contacts?.display_name ||
                                'Groupe WhatsApp'
                              : selectedConversation.contacts?.display_name ||
                                selectedConversation.contacts?.push_name ||
                                selectedConversation.contacts?.phone_number}
                          </span>
                          {isGroup && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                              Groupe
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 truncate flex items-center gap-1.5">
                          <span>{selectedConversation.contacts?.phone_number}</span>
                          <span>•</span>
                          <span>{selectedConversation.agents?.name}</span>
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>


              <div className="flex items-center gap-2 shrink-0">
                {selectedConversation.control_mode === 'ai_active' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('paused')}
                      title="Mettre l'agent en pause sur cette conversation"
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0 transition-colors"
                    >
                      <PauseCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                      <span className="hidden xl:inline whitespace-nowrap">Mettre en pause</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('human_takeover')}
                      title="Reprendre la main (Human Takeover)"
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer shrink-0 transition-colors"
                    >
                      <UserCheck className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span className="hidden xl:inline whitespace-nowrap">Prendre la main</span>
                    </button>
                  </>
                ) : selectedConversation.control_mode === 'paused' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('ai_active')}
                      title="Réactiver l’IA sur cette conversation"
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0 transition-colors shadow-2xs"
                    >
                      <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                      <span className="whitespace-nowrap">Réactiver l’IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('human_takeover')}
                      title="Passer en prise en main manuelle"
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100 cursor-pointer shrink-0 transition-colors"
                    >
                      <UserCheck className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span className="hidden xl:inline whitespace-nowrap">Prendre la main</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('ai_active')}
                      title="Rendre la main à l’IA"
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0 transition-colors shadow-2xs"
                    >
                      <PlayCircle className="h-3.5 w-3.5 shrink-0" />
                      <span className="whitespace-nowrap">Rendre la main à l’IA</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleChangeControlMode('paused')}
                      title="Mettre l'agent en pause"
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0 transition-colors"
                    >
                      <PauseCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
                      <span className="hidden xl:inline whitespace-nowrap">Mettre en pause</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 1024) {
                      setMobileInspectorOpen(true);
                    } else {
                      setShowInspector((v) => !v);
                    }
                  }}
                  title={
                    showInspector
                      ? 'Masquer le volet Détails & Tags'
                      : 'Afficher le volet Détails & Tags'
                  }
                  className={`p-2 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                    showInspector
                      ? 'border-zinc-300 bg-zinc-100 text-zinc-900 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <PanelRight className="h-4 w-4 shrink-0" />
                </button>
              </div>
            </header>

            {/* Status Notification Banner for Paused and Human Takeover Modes */}
            {selectedConversation.control_mode === 'paused' && (
              <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 flex items-center justify-between text-xs text-rose-800 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <PauseCircle className="h-4 w-4 text-rose-600 shrink-0" />
                  <span className="truncate">
                    <strong>Agent en pause sur cette discussion</strong> — L'IA ne répondra à aucun message.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleChangeControlMode('ai_active')}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0 ml-2 shadow-2xs"
                >
                  Réactiver l'IA
                </button>
              </div>
            )}

            {selectedConversation.control_mode === 'human_takeover' && (
              <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-xs text-amber-900 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="h-4 w-4 text-amber-600 shrink-0" />
                  <span className="truncate">
                    <strong>Prise en main manuelle temporaire</strong> — L'IA reprendra automatiquement après 15 min d'inactivité ou sur nouvelle demande client.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleChangeControlMode('ai_active')}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer shrink-0 ml-2 shadow-2xs"
                >
                  Rendre la main à l'IA
                </button>
              </div>
            )}

            {/* Independent Scrollable Message History */}
            <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 py-4 space-y-3">
              {hasOlderMessages && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadOlderMessages}
                    disabled={loadingOlder}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 shadow-2xs cursor-pointer"
                  >
                    {loadingOlder ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ChevronUp className="h-3 w-3" />
                    )}
                    <span>Charger les messages précédents</span>
                  </button>
                </div>
              )}

              {loadingMessages ? (
                <div className="flex items-center justify-center py-12 text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-xs text-slate-400">
                  <MessageSquare className="h-8 w-8 mb-2 opacity-30" />
                  <span>Aucun message enregistré sur cette conversation.</span>
                </div>
              ) : (
                messages.map((msg) => {
                  const isClient = msg.sender_type === 'contact';
                  const isAi = msg.sender_type === 'agent' || msg.sender_type === 'ai';
                  const isHuman = msg.sender_type === 'human' || msg.sender_type === 'operator';
                  const isAudio = msg.message_type === 'audio' || Boolean(msg.voice_metadata);
                  const isDoc = msg.message_type === 'document' || Boolean(msg.document_metadata);
                  const isImage = msg.message_type === 'image' || Boolean(msg.image_metadata) || (msg.content && msg.content.startsWith('[Photo]'));
                  const vm = msg.voice_metadata || null;
                  const dm = msg.document_metadata || null;
                  const im = msg.image_metadata || null;
                  const assignedMsgTags = messageMappings[msg.id] || [];

                  const comprehensionBadge =
                    vm?.blockedReason === 'free_plan'
                      ? { label: 'Plan Free • Vocal non transcrit', cls: 'bg-slate-100 text-slate-600' }
                      : vm?.comprehensionStatus === 'sufficient'
                      ? { label: 'Compréhension claire', cls: 'bg-emerald-50 text-emerald-700' }
                      : vm?.comprehensionStatus === 'partial'
                      ? { label: 'Clarification demandée', cls: 'bg-amber-50 text-amber-800' }
                      : vm?.comprehensionStatus === 'insufficient'
                      ? { label: 'Audio à préciser', cls: 'bg-red-50 text-red-700' }
                      : null;

                  return (
                    <div
                      key={msg.id}
                      id={`msg-${msg.id}`}
                      className={`group flex items-start gap-1.5 transition-all duration-300 rounded-lg p-0.5 ${
                        isClient ? 'justify-start' : 'justify-end'
                      }`}
                    >
                      {/* Left Quick Reply Action for Outbound */}
                      {!isClient && (
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center self-center shrink-0">
                          <button
                            type="button"
                            onClick={() => setReplyingToMessage(msg)}
                            title="Citer / Répondre à ce message"
                            className="p-1 rounded-full bg-white/80 hover:bg-white text-slate-600 shadow-xs border border-slate-200 cursor-pointer"
                          >
                            <CornerUpLeft className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      <div
                        className={`max-w-[85%] sm:max-w-[72%] rounded-xl px-3 py-2 text-xs shadow-2xs ${
                          isClient
                            ? 'bg-white text-zinc-900 border border-zinc-200/80 rounded-tl-xs'
                            : isAi
                            ? 'bg-[#d9fdd3] text-zinc-900 border border-emerald-200/60 rounded-tr-xs'
                            : 'bg-zinc-900 text-white rounded-tr-xs'
                        }`}
                      >
                        <div
                          className={`flex items-center gap-1.5 text-[10px] font-medium mb-1 ${
                            isClient ? 'text-zinc-500' : isAi ? 'text-emerald-800' : 'text-zinc-400'
                          }`}
                        >
                          {isAi && <Bot className="h-3 w-3" />}
                          {isHuman && <User className="h-3 w-3" />}
                          {isAudio && <Mic className="h-3 w-3 text-emerald-600" />}
                          {isDoc && <FileText className="h-3 w-3 text-blue-600" />}
                          {isImage && <ImageIcon className="h-3 w-3 text-blue-500" />}
                          <span>
                            {isClient
                              ? isAudio
                                ? 'Client WhatsApp • Message vocal'
                                : isDoc
                                ? 'Client WhatsApp • Document'
                                : isImage
                                ? 'Client WhatsApp • Photo'
                                : 'Client WhatsApp'
                              : isAi
                              ? 'Agent IA'
                              : 'Opérateur Humain'}
                          </span>
                          {isAudio && vm?.durationSeconds ? (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.2 text-[9px] font-mono tabular-nums text-zinc-600">
                              {Math.round(Number(vm.durationSeconds))}s
                            </span>
                          ) : null}
                          {isAudio && vm?.detectedLanguage && vm.detectedLanguage !== 'unknown' ? (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.2 text-[9px] font-mono uppercase text-zinc-700">
                              {vm.detectedLanguage}
                            </span>
                          ) : null}
                        </div>

                        {/* Quoted Message Render with Click to Scroll */}
                        {(msg.quoted_content || msg.quoted_message_id) && (
                          <div
                            onClick={() => {
                              if (msg.quoted_message_id) {
                                const target = document.getElementById(`msg-${msg.quoted_message_id}`);
                                if (target) {
                                  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  target.classList.add('ring-2', 'ring-blue-500');
                                  setTimeout(() => target.classList.remove('ring-2', 'ring-blue-500'), 1500);
                                }
                              }
                            }}
                            className={`mb-2 p-2 rounded-lg border-l-3 text-[11px] cursor-pointer transition-colors ${
                              isHuman
                                ? 'bg-white/10 border-blue-400 text-white/90 hover:bg-white/15'
                                : 'bg-slate-100/90 border-blue-600 text-slate-700 hover:bg-slate-200/90'
                            }`}
                            title="Cliquer pour défiler jusqu'au message cité"
                          >
                            <div className="font-semibold text-[10px] text-blue-600 dark:text-blue-400">
                              {msg.quoted_sender === 'contact'
                                ? 'Client'
                                : msg.quoted_sender
                                ? 'Agent / Opérateur'
                                : 'Message cité'}
                            </div>
                            <div className="truncate text-slate-600 dark:text-slate-300">
                              {msg.quoted_content || 'Message WhatsApp cité'}
                            </div>
                          </div>
                        )}

                        {/* Image message rendering with lightbox click */}
                        {isImage && (
                          <div className="mb-2">
                            {im?.dataUrl || im?.mediaUrl ? (
                              <div
                                onClick={() =>
                                  setLightboxImage({
                                    src: im.dataUrl || im.mediaUrl!,
                                    caption:
                                      im.caption ||
                                      (msg.content && msg.content.startsWith('[Photo]')
                                        ? msg.content.replace(/^\[Photo\]\s*/, '')
                                        : msg.content),
                                  })
                                }
                                className="relative group/img cursor-pointer overflow-hidden rounded-xl border border-black/10 bg-black/5 hover:opacity-95 transition-opacity max-w-sm"
                              >
                                <img
                                  src={im.dataUrl || im.mediaUrl!}
                                  alt={im.caption || 'Image WhatsApp'}
                                  className="w-full max-h-72 object-cover rounded-xl"
                                  loading="lazy"
                                />
                                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white">
                                  <span className="p-1.5 rounded-full bg-black/60 backdrop-blur-xs">
                                    <Maximize2 className="h-4 w-4" />
                                  </span>
                                  <span className="text-xs font-semibold">Agrandir</span>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-100/90 border border-slate-200 text-slate-700">
                                <ImageIcon className="h-5 w-5 text-blue-600 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <div className="font-semibold text-xs truncate">Image WhatsApp</div>
                                  {im?.fileSizeBytes && (
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      {Math.round(im.fileSizeBytes / 1024)} KB
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Audio message rendering with interactive audio player */}
                        {isAudio && (
                          <div className="mb-2 space-y-1.5">
                            {vm?.audioDataUrl || vm?.mediaUrl ? (
                              <div
                                className={`flex items-center gap-2.5 p-2 rounded-xl border transition-all ${
                                  isHuman
                                    ? 'bg-white/10 border-white/20 text-white'
                                    : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-950'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleAudio(msg.id, vm.audioDataUrl || vm.mediaUrl!)}
                                  className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer shadow-xs ${
                                    isHuman
                                      ? 'bg-white text-zinc-900 hover:bg-zinc-100'
                                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  }`}
                                  title={playingAudioId === msg.id ? 'Pause' : 'Écouter le vocal'}
                                >
                                  {playingAudioId === msg.id ? (
                                    <Pause className="h-4 w-4 fill-current" />
                                  ) : (
                                    <Play className="h-4 w-4 fill-current ml-0.5" />
                                  )}
                                </button>

                                <div className="flex-1 min-w-0 space-y-1">
                                  <div
                                    className="relative h-2 w-full rounded-full bg-slate-200/80 overflow-hidden cursor-pointer"
                                    onClick={(e) => {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const clickX = e.clientX - rect.left;
                                      const pct = Math.max(0, Math.min(100, (clickX / rect.width) * 100));
                                      seekAudio(msg.id, pct);
                                    }}
                                  >
                                    <div
                                      className={`h-full rounded-full transition-all duration-100 ${
                                        isHuman ? 'bg-blue-400' : 'bg-emerald-600'
                                      }`}
                                      style={{ width: `${audioProgress[msg.id] || 0}%` }}
                                    />
                                  </div>

                                  <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                                    <span>{formatAudioTime(audioDurations[msg.id]?.current || 0)}</span>
                                    <span>
                                      {formatAudioTime(
                                        audioDurations[msg.id]?.total || vm.durationSeconds || 0
                                      )}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ) : null}

                            {comprehensionBadge && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${comprehensionBadge.cls}`}
                                >
                                  {comprehensionBadge.label}
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Document attachment card */}
                        {isDoc && dm && (
                          <div
                            className={`mb-2 p-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                              isHuman
                                ? 'bg-white/10 border-white/20 text-white'
                                : 'bg-blue-50/80 border-blue-200 text-blue-950'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div className="h-9 w-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                                <FileText className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold truncate text-[11px]">{dm.fileName || 'Document'}</div>
                                <div className="text-[10px] text-blue-700 font-mono">
                                  {dm.format?.toUpperCase()} • {Math.round((dm.fileSizeBytes || 0) / 1024)} KB
                                </div>
                              </div>
                            </div>
                            {(dm.dataUrl || dm.mediaUrl) && (
                              <a
                                href={dm.dataUrl || dm.mediaUrl!}
                                download={dm.fileName || 'document'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg bg-white shadow-xs border border-blue-200 text-blue-700 hover:bg-blue-50 transition-colors shrink-0 cursor-pointer"
                                title="Télécharger le document"
                              >
                                <Download className="h-4 w-4" />
                              </a>
                            )}
                          </div>
                        )}

                        {/* Message text content */}
                        {(() => {
                          let textToDisplay = msg.content;
                          if (isImage && textToDisplay) {
                            if (textToDisplay.trim() === '[Photo]') return null;
                            if (textToDisplay.startsWith('[Photo]')) {
                              textToDisplay = textToDisplay.replace(/^\[Photo\]\s*/, '');
                            }
                          }
                          if (isDoc && textToDisplay && textToDisplay.startsWith('[Document:')) {
                            const parts = textToDisplay.split(']');
                            textToDisplay = parts.slice(1).join(']').trim();
                            if (!textToDisplay) return null;
                          }
                          if (!textToDisplay) return null;
                          return (
                            <p className="whitespace-pre-wrap break-words leading-relaxed">
                              {textToDisplay}
                            </p>
                          );
                        })()}

                        {/* Message Tags Display */}
                        {assignedMsgTags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {assignedMsgTags.map((tag) => (
                              <span
                                key={tag.id}
                                className="rounded px-1.5 py-0.2 text-[9px] font-bold text-white shadow-2xs"
                                style={{ backgroundColor: tag.color }}
                              >
                                {tag.name}
                              </span>
                            ))}
                          </div>
                        )}

                        {isAudio && Array.isArray(vm?.extractedFacts) && vm.extractedFacts.length > 0 && (
                          <div className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap gap-1">
                            {vm.extractedFacts.map((fact: string) => (
                              <span
                                key={fact}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700"
                              >
                                {fact}
                              </span>
                            ))}
                          </div>
                        )}

                        <div
                          className={`mt-1 flex items-center justify-between gap-1 text-[10px] ${
                            isClient ? 'text-slate-400' : 'text-white/70'
                          }`}
                        >
                          <div className="flex items-center gap-1">
                            {/* Message Tag Button */}
                            <button
                              type="button"
                              onClick={() =>
                                setActiveTagMenuMsgId((prev) => (prev === msg.id ? null : msg.id))
                              }
                              title="Gérer les tags du message"
                              className="opacity-70 hover:opacity-100 p-0.5 rounded cursor-pointer"
                            >
                              <TagIcon className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <span>{formatDoualaTime(msg.created_at)}</span>
                            {!isClient && <CheckCheck className="h-3 w-3" />}
                          </div>
                        </div>

                        {/* Interactive Message Tag Popover */}
                        {activeTagMenuMsgId === msg.id && (
                          <div className="mt-2 pt-2 border-t border-slate-200/50 space-y-2 text-slate-900 bg-white/95 rounded-lg p-2 text-xs shadow-md">
                            <div className="flex items-center justify-between font-bold text-[10px] text-slate-500 uppercase">
                              <span>Tags de ce message</span>
                              <button
                                type="button"
                                onClick={() => setActiveTagMenuMsgId(null)}
                                className="text-slate-400 hover:text-slate-600"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {messageTags.map((t) => {
                                const has = assignedMsgTags.some((at) => at.id === t.id);
                                return (
                                  <button
                                    key={t.id}
                                    type="button"
                                    onClick={() => handleToggleMessageTag(msg.id, t)}
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-all ${
                                      has
                                        ? 'text-white shadow-2xs'
                                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                    style={has ? { backgroundColor: t.color } : undefined}
                                  >
                                    {has && <Check className="h-2.5 w-2.5" />}
                                    <span>{t.name}</span>
                                  </button>
                                );
                              })}
                            </div>
                            {/* Create Message Tag */}
                            <form
                              onSubmit={(e) => handleCreateMessageTag(e, msg.id)}
                              className="flex items-center gap-1 pt-1 border-t border-slate-100"
                            >
                              <input
                                type="text"
                                placeholder="Nouveau tag (ex: Urgent)..."
                                value={newMessageTagName}
                                onChange={(e) => setNewMessageTagName(e.target.value)}
                                className="flex-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-800"
                              />
                              <button
                                type="submit"
                                disabled={isCreatingMessageTag || !newMessageTagName.trim()}
                                className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold text-white"
                              >
                                +
                              </button>
                            </form>
                          </div>
                        )}
                      </div>

                      {/* Right Quick Reply Action for Inbound */}
                      {isClient && (
                        <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center self-center shrink-0">
                          <button
                            type="button"
                            onClick={() => setReplyingToMessage(msg)}
                            title="Citer / Répondre à ce message"
                            className="p-1 rounded-full bg-white/80 hover:bg-white text-slate-600 shadow-xs border border-slate-200 cursor-pointer"
                          >
                            <CornerUpLeft className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Fixed Bottom Composer with Quoted Reply Preview */}
            <form
              onSubmit={handleSendManualReply}
              className="shrink-0 bg-white border-t border-slate-200 p-3 space-y-2"
            >
              {sendError && (
                <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-1.5 text-[11px] text-red-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{sendError}</span>
                </div>
              )}

              {/* Quoted Message Preview Banner */}
              {replyingToMessage && (
                <div className="flex items-center justify-between rounded-xl bg-blue-50/80 border border-blue-200/80 px-3 py-2 text-xs text-slate-700 animate-in fade-in slide-in-from-bottom-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <CornerUpLeft className="h-4 w-4 text-blue-600 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-blue-900 block truncate text-[11px]">
                        Réponse à{' '}
                        {replyingToMessage.sender_type === 'contact'
                          ? 'Client WhatsApp'
                          : replyingToMessage.sender_type === 'agent' ||
                            replyingToMessage.sender_type === 'ai'
                          ? 'Agent IA'
                          : 'Opérateur'}
                      </span>
                      <span className="text-[11px] text-slate-600 truncate block">
                        {replyingToMessage.content?.slice(0, 100) || '[Document / Média]'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingToMessage(null)}
                    title="Annuler la citation"
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-blue-100 cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex items-end gap-2">
                <AutoGrowTextarea
                  minHeight={42}
                  maxHeight={160}
                  submitOnEnter={enterToSend}
                  onEnterSubmit={() => handleSendManualReply()}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={
                    replyingToMessage
                      ? 'Écrire une réponse citée...'
                      : 'Écrire une réponse manuelle...'
                  }
                  className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs focus:bg-white focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  title="Envoyer"
                >
                  {sendingReply ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-[10px] text-slate-500 px-1">
                <span className="truncate min-w-0">
                  Répondre coupe l’IA automatiquement sur ce fil (Human Takeover).
                </span>
                <button
                  type="button"
                  onClick={toggleEnterToSend}
                  title={
                    enterToSend
                      ? 'Touche Entrée = Envoyer • Shift+Entrée = Saut de ligne'
                      : 'Bouton = Envoyer • Entrée = Saut de ligne'
                  }
                  className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-blue-600 cursor-pointer shrink-0 min-w-max ml-auto text-[10px]"
                >
                  <CornerDownLeft className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">
                    {enterToSend
                      ? 'Entrée = Envoyer • Shift+Entrée = Ligne'
                      : 'Bouton = Envoyer • Entrée = Ligne'}
                  </span>
                  <span className="sm:hidden">
                    {enterToSend ? 'Entrée = Envoyer' : 'Bouton = Envoyer'}
                  </span>
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8 text-center">
            <MessageSquare className="h-12 w-12 opacity-20 mb-3" />
            <div className="text-sm font-semibold text-slate-600">
              Sélectionnez une conversation WhatsApp
            </div>
            <p className="text-xs mt-1">
              Suivez vos échanges en direct et reprenez la main à tout moment.
            </p>
          </div>
        )}
      </section>

      {/* RIGHT PANE: Collapsible Inspector with Contact Tags */}
      {showInspector && selectedConversation && (
        <aside className="hidden lg:flex w-72 xl:w-80 shrink-0 flex-col border-l border-slate-200 min-h-0 bg-white transition-all duration-200 ease-in-out overflow-hidden">
          {inspectorPanel}
        </aside>
      )}

      {mobileInspectorOpen && selectedConversation && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end bg-slate-900/40 backdrop-blur-xs animate-fade-in">
          <div className="w-80 max-w-full h-full bg-white shadow-xl animate-fade-in-up">
            {inspectorPanel}
          </div>
        </div>
      )}

      {/* Lightbox Modal for Image / Media Fullscreen View */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-md p-4 animate-in fade-in cursor-default"
          onClick={() => setLightboxImage(null)}
        >
          <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
            <a
              href={lightboxImage.src}
              download={lightboxImage.fileName || 'whatsapp-image.jpg'}
              onClick={(e) => e.stopPropagation()}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Télécharger"
            >
              <Download className="h-5 w-5" />
            </a>
            <a
              href={lightboxImage.src}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Ouvrir dans un nouvel onglet"
            >
              <ExternalLink className="h-5 w-5" />
            </a>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              title="Fermer (Échap)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            className="relative max-h-[85vh] max-w-[90vw] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxImage.src}
              alt={lightboxImage.caption || 'Image WhatsApp'}
              className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
            {lightboxImage.caption && (
              <div className="mt-3 max-w-xl text-center text-xs text-white/90 bg-black/60 backdrop-blur-sm px-4 py-2 rounded-xl">
                {lightboxImage.caption}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
