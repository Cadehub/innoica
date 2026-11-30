// ====================================================================
// INNOICA Universal Natural-Language Automation Engine — Domain Types
// Client-safe TypeScript types, enum tuples, and transition helpers.
// ZERO node:* imports allowed in this file.
// ====================================================================

export const EXECUTION_STATUSES = [
  'draft',
  'ready',
  'running',
  'waiting_event',
  'waiting_human',
  'paused',
  'retrying',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const;

export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];

export const TERMINAL_EXECUTION_STATUSES = [
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const;

export type TerminalExecutionStatus = (typeof TERMINAL_EXECUTION_STATUSES)[number];

export const ALLOWED_EXECUTION_TRANSITIONS: Record<ExecutionStatus, readonly ExecutionStatus[]> = {
  draft: ['ready', 'running', 'cancelled'],
  ready: ['running', 'paused', 'cancelled', 'expired'],
  running: [
    'waiting_event',
    'waiting_human',
    'paused',
    'retrying',
    'completed',
    'failed',
    'cancelled',
    'expired',
  ],
  waiting_event: [
    'running',
    'waiting_human',
    'paused',
    'retrying',
    'completed',
    'failed',
    'cancelled',
    'expired',
  ],
  waiting_human: ['running', 'paused', 'completed', 'failed', 'cancelled', 'expired'],
  paused: ['ready', 'running', 'waiting_event', 'waiting_human', 'cancelled', 'expired'],
  retrying: ['running', 'waiting_event', 'waiting_human', 'paused', 'failed', 'cancelled', 'expired'],
  completed: [],
  failed: [],
  cancelled: [],
  expired: [],
};

export function isTerminalExecutionStatus(status: ExecutionStatus): boolean {
  return (TERMINAL_EXECUTION_STATUSES as readonly string[]).includes(status);
}

export function isValidExecutionTransition(from: ExecutionStatus, to: ExecutionStatus): boolean {
  const allowed = ALLOWED_EXECUTION_TRANSITIONS[from];
  return Array.isArray(allowed) ? allowed.includes(to) : false;
}

export const INTERLOCUTOR_ROLES = [
  'client',
  'fournisseur',
  'responsable',
  'collaborateur',
  'transporteur',
] as const;

export type InterlocutorRole = (typeof INTERLOCUTOR_ROLES)[number];

export const EXECUTION_ACTOR_ROLES = [
  'client',
  'fournisseur',
  'responsable',
  'collaborateur',
  'transporteur',
  'system',
] as const;

export type ExecutionActorRole = (typeof EXECUTION_ACTOR_ROLES)[number];

export const PROCESS_STATUSES = ['draft', 'ready', 'paused', 'archived'] as const;

export type ProcessStatus = (typeof PROCESS_STATUSES)[number];

export const PROCESS_TRIGGER_TYPES = [
  'inbound_message',
  'cron',
  'interval',
  'manual',
] as const;

export type ProcessTriggerType = (typeof PROCESS_TRIGGER_TYPES)[number];

export const PENDING_WAIT_STATUSES = [
  'active',
  'matched',
  'expired',
  'cancelled',
] as const;

export type PendingWaitStatus = (typeof PENDING_WAIT_STATUSES)[number];

export const EXPECTED_RESPONSE_TYPES = [
  'text',
  'confirmation',
  'quote',
  'availability',
  'document',
  'any',
] as const;

export type ExpectedResponseType = (typeof EXPECTED_RESPONSE_TYPES)[number];

export const AUTOMATION_TOOL_CATEGORIES = [
  'catalog',
  'orders',
  'contacts',
  'messaging',
  'tasks',
  'approvals',
  'scheduling',
] as const;

export type AutomationToolCategory = (typeof AUTOMATION_TOOL_CATEGORIES)[number];

export const AUTOMATION_APPROVAL_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'expired',
] as const;

export type AutomationApprovalStatus = (typeof AUTOMATION_APPROVAL_STATUSES)[number];

export const INTERNAL_TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;

export type InternalTaskPriority = (typeof INTERNAL_TASK_PRIORITIES)[number];

export const INTERNAL_TASK_STATUSES = [
  'pending',
  'in_progress',
  'completed',
  'cancelled',
  'overdue',
] as const;

export type InternalTaskStatus = (typeof INTERNAL_TASK_STATUSES)[number];

export const EXECUTION_EVENT_TYPES = [
  'execution_started',
  'status_changed',
  'step_started',
  'tool_called',
  'tool_succeeded',
  'tool_failed',
  'wait_created',
  'wait_matched',
  'wait_reminded',
  'wait_expired',
  'clarification_requested',
  'approval_requested',
  'approval_resolved',
  'retry_scheduled',
  'error',
  'completed',
  'cancelled',
] as const;

export type ExecutionEventType = (typeof EXECUTION_EVENT_TYPES)[number];

export const ACTION_LEDGER_STATUSES = ['pending', 'confirmed', 'failed'] as const;

export type ActionLedgerStatus = (typeof ACTION_LEDGER_STATUSES)[number];

export const INTERPRET_RESPONSE_STATUSES = [
  'ready',
  'needs_clarification',
  'rejected',
] as const;

export type InterpretResponseStatus = (typeof INTERPRET_RESPONSE_STATUSES)[number];

export const ROUTE_EVENT_ACTIONS = [
  'resumed_execution',
  'triggered_execution',
  'clarification_requested',
  'escalated_human',
  'pass_to_ai',
] as const;

export type RouteEventAction = (typeof ROUTE_EVENT_ACTIONS)[number];

export interface ProcessTriggerSpec {
  type: ProcessTriggerType;
  cronExpression?: string | null;
  intervalSeconds?: number | null;
  filterRoles?: InterlocutorRole[];
  keywords?: string[];
  description?: string | null;
}

export interface ProcessActorSpec {
  role: InterlocutorRole;
  description: string;
  resolutionHint?: string | null;
  required?: boolean;
}

export interface ProcessConditionSpec {
  id: string;
  description: string;
  expression?: string | null;
  targetRole?: InterlocutorRole | null;
}

export interface ProcessTimeoutPolicy {
  defaultWaitMinutes: number;
  reminderMinutes?: number | null;
  maxReminders?: number;
  maxRetries: number;
  retryBackoffSeconds?: number;
}

export interface ProcessDefinitionSpec {
  name: string;
  summary: string;
  intent: string;
  trigger: ProcessTriggerSpec;
  actors: ProcessActorSpec[];
  conditions: ProcessConditionSpec[];
  allowedTools: string[];
  sensitiveActions: string[];
  timeouts: ProcessTimeoutPolicy;
  instructions: string;
  successCriteria: string[];
  metadata?: Record<string, unknown>;
}

export interface PendingWaitContext {
  id: string;
  workspaceId: string;
  executionId: string;
  expectedContactId: string | null;
  expectedContactPhone: string | null;
  expectedReplyJid: string | null;
  expectedContactRole: InterlocutorRole;
  outboundMessageId: string | null;
  correlationId: string;
  expectedResponseType: ExpectedResponseType;
  expectedCriteria: Record<string, unknown>;
  status: PendingWaitStatus;
  reminderCount: number;
  nextReminderAt: string | null;
  expiresAt: string;
  createdAt: string;
  updatedAt?: string;
  matchedMessageId?: string | null;
  matchedPayload?: Record<string, unknown> | null;
  matchedAt?: string | null;
  resolutionNote?: string | null;
}

export interface ToolDefinitionMetadata {
  name: string;
  description: string;
  category: AutomationToolCategory;
  requiresApproval: boolean;
  isIdempotent: boolean;
  hasSideEffects: boolean;
  allowedRoles: InterlocutorRole[];
  inputSchemaDescription: Record<string, unknown>;
  outputSchemaDescription: Record<string, unknown>;
}

export type ReActStepDecision =
  | {
      type: 'tool_call';
      reasoning: string;
      toolName: string;
      arguments: Record<string, unknown>;
      idempotencyKey: string;
    }
  | {
      type: 'wait_for_event';
      reasoning: string;
      expectedContactId?: string | null;
      expectedContactPhone?: string | null;
      expectedReplyJid?: string | null;
      expectedContactRole: InterlocutorRole;
      outboundMessageId?: string | null;
      correlationId: string;
      expectedResponseType: ExpectedResponseType;
      expectedCriteria: Record<string, unknown>;
      timeoutMinutes: number;
      reminderMinutes?: number | null;
    }
  | {
      type: 'request_human_approval';
      reasoning: string;
      actionType: string;
      toolName?: string;
      title: string;
      summary: string;
      payload: Record<string, unknown>;
      requiredRole?: 'owner' | 'admin' | 'responsable';
      expiresInMinutes?: number | null;
    }
  | {
      type: 'complete';
      reasoning: string;
      summary: string;
      outputs?: Record<string, unknown>;
    }
  | {
      type: 'fail';
      reasoning: string;
      errorCode: string;
      errorMessage: string;
      retryable: boolean;
    }
  | {
      type: 'clarify';
      reasoning: string;
      targetRole: InterlocutorRole;
      targetContactId?: string | null;
      targetReplyJid?: string | null;
      question: string;
      ambiguousCandidates?: string[];
    };

export interface AutomationApproval {
  id: string;
  workspaceId: string;
  executionId: string;
  actionType: string;
  toolName: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  idempotencyKey?: string | null;
  status: AutomationApprovalStatus;
  requestedByExecution: string;
  requestedByRole?: string | null;
  decidedBy: string | null;
  decisionComment: string | null;
  decidedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InternalTask {
  id: string;
  workspaceId: string;
  executionId: string | null;
  assignedContactId: string | null;
  assignedUserId: string | null;
  assigneeRole: InterlocutorRole;
  assigneeName?: string | null;
  assigneePhone?: string | null;
  title: string;
  description: string | null;
  priority: InternalTaskPriority;
  status: InternalTaskStatus;
  dueAt: string | null;
  completedAt: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ExecutionEvent {
  id: string;
  workspaceId: string;
  executionId: string;
  eventType: ExecutionEventType;
  actorRole?: ExecutionActorRole | 'ai' | 'human' | 'operator' | null;
  fromStatus?: ExecutionStatus | null;
  toStatus?: ExecutionStatus | null;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface ActionLedgerEntry {
  id: string;
  workspaceId: string;
  executionId: string;
  idempotencyKey: string;
  actionType: string;
  status: ActionLedgerStatus;
  requestPayload: Record<string, unknown>;
  responsePayload: Record<string, unknown> | null;
  externalMessageId: string | null;
  errorMessage: string | null;
  attemptCount: number;
  claimedAt: string;
  confirmedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface AutomationProcess {
  id: string;
  workspaceId: string;
  agentId: string | null;
  createdBy: string | null;
  name: string;
  summary: string | null;
  naturalLanguagePrompt: string;
  status: ProcessStatus;
  triggerType: ProcessTriggerType;
  cronExpression: string | null;
  intervalSeconds: number | null;
  nextRunAt: string | null;
  lastRunAt: string | null;
  spec: ProcessDefinitionSpec;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface AutomationExecution {
  id: string;
  workspaceId: string;
  processId: string;
  agentId: string | null;
  status: ExecutionStatus;
  contextState: Record<string, unknown>;
  activeActorRole: ExecutionActorRole | null;
  triggerType: ProcessTriggerType;
  triggerPayload: Record<string, unknown>;
  currentStepSummary: string | null;
  stepCount: number;
  maxSteps: number;
  retryCount: number;
  maxRetries: number;
  nextRunAt: string | null;
  nextRetryAt: string | null;
  lockToken: string | null;
  lockedUntil: string | null;
  errorMessage: string | null;
  correlationKey: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NaturalLanguageInterpretMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface NaturalLanguageInterpretRequest {
  workspaceId: string;
  prompt: string;
  agentId?: string | null;
  language?: 'fr' | 'en';
  conversationHistory?: NaturalLanguageInterpretMessage[];
  existingSpec?: ProcessDefinitionSpec | null;
}

export interface NaturalLanguageInterpretResponse {
  status: InterpretResponseStatus;
  spec: ProcessDefinitionSpec | null;
  clarificationQuestions: string[];
  missingFields: string[];
  warnings: string[];
  rejectionReason?: string | null;
}

export interface RouteEventRequest {
  workspaceId: string;
  agentId: string;
  conversationId: string;
  contactId: string;
  contactPhoneNumber: string;
  replyJid: string;
  messageId: string;
  waMessageId?: string | null;
  quotedWaMessageId?: string | null;
  messageType: 'text' | 'audio' | 'image';
  content: string;
  controlMode: 'ai_active' | 'human_takeover' | 'paused';
}

export interface RouteEventResponse {
  handled: boolean;
  action: RouteEventAction;
  executionId?: string | null;
  waitContextId?: string | null;
}
