// ====================================================================
// INNOICA Universal Natural-Language Automation Engine — Zod Schemas
// Client-safe Zod validation schemas.
// ZERO node:* imports and ZERO duplicate TS type exports (TS2308-safe).
// ====================================================================

import { z } from 'zod';
import {
  EXECUTION_STATUSES,
  INTERLOCUTOR_ROLES,
  EXECUTION_ACTOR_ROLES,
  PROCESS_STATUSES,
  PROCESS_TRIGGER_TYPES,
  PENDING_WAIT_STATUSES,
  EXPECTED_RESPONSE_TYPES,
  AUTOMATION_TOOL_CATEGORIES,
  AUTOMATION_APPROVAL_STATUSES,
  INTERNAL_TASK_PRIORITIES,
  INTERNAL_TASK_STATUSES,
  EXECUTION_EVENT_TYPES,
  ACTION_LEDGER_STATUSES,
  INTERPRET_RESPONSE_STATUSES,
  ROUTE_EVENT_ACTIONS,
} from '../types/automation-engine';

export const toolNameRegex = /^[a-z][a-z0-9_]{1,63}$/;

const CRON_MINUTE_PART =
  '(?:\\*(?:\\/(?:[1-9]|[1-5][0-9]))?|(?:[0-9]|[1-5][0-9])(?:-(?:[0-9]|[1-5][0-9]))?(?:\\/(?:[1-9]|[1-5][0-9]))?)';
const CRON_HOUR_PART =
  '(?:\\*(?:\\/(?:[1-9]|1[0-9]|2[0-3]))?|(?:[0-9]|1[0-9]|2[0-3])(?:-(?:[0-9]|1[0-9]|2[0-3]))?(?:\\/(?:[1-9]|1[0-9]|2[0-3]))?)';
const CRON_DOM_PART =
  '(?:\\*(?:\\/(?:[1-9]|[12][0-9]|3[01]))?|(?:[1-9]|[12][0-9]|3[01])(?:-(?:[1-9]|[12][0-9]|3[01]))?(?:\\/(?:[1-9]|[12][0-9]|3[01]))?)';
const CRON_MONTH_PART =
  '(?:\\*(?:\\/(?:[1-9]|1[0-2]))?|(?:[1-9]|1[0-2])(?:-(?:[1-9]|1[0-2]))?(?:\\/(?:[1-9]|1[0-2]))?)';
const CRON_DOW_PART =
  '(?:\\*(?:\\/[1-7])?|[0-7](?:-[0-7])?(?:\\/[1-7])?)';

export const cronExpressionRegex = new RegExp(
  `^${CRON_MINUTE_PART}(?:,${CRON_MINUTE_PART})* ` +
    `${CRON_HOUR_PART}(?:,${CRON_HOUR_PART})* ` +
    `${CRON_DOM_PART}(?:,${CRON_DOM_PART})* ` +
    `${CRON_MONTH_PART}(?:,${CRON_MONTH_PART})* ` +
    `${CRON_DOW_PART}(?:,${CRON_DOW_PART})*$`
);

export const FORBIDDEN_TOOL_NAMES = new Set<string>([
  'raw_sql',
  'exec_sql',
  'execute_sql',
  'sql_query',
  'run_sql',
  'direct_sql',
  'eval',
  'exec_code',
  'run_code',
  'shell_exec',
]);

const FORBIDDEN_TOOL_TOKEN_PATTERN = /(^|_)(sql|eval|shell|bash|exec|script)(_|$)/;

export const FORBIDDEN_TOOL_ARG_KEYS = new Set<string>([
  'rawsql',
  'raw_sql',
  'sql',
  'sqlquery',
  'sql_query',
  'evalcode',
  'eval_code',
  'script',
  'shell',
  'bash',
  '__proto__',
  'constructor',
  'prototype',
]);

export function isSafeToolName(name: string): boolean {
  return (
    toolNameRegex.test(name) &&
    !FORBIDDEN_TOOL_NAMES.has(name) &&
    !FORBIDDEN_TOOL_TOKEN_PATTERN.test(name)
  );
}

export function hasForbiddenArgKeysDeep(
  value: unknown,
  visited: WeakSet<object> = new WeakSet<object>(),
  depth = 0,
  maxDepth = 32
): boolean {
  if (depth > maxDepth) {
    return true;
  }
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const obj = value as object;
  if (visited.has(obj)) {
    return false;
  }
  visited.add(obj);

  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) {
      if (hasForbiddenArgKeysDeep(obj[i], visited, depth + 1, maxDepth)) {
        return true;
      }
    }
    return false;
  }

  if (!Array.isArray(obj)) {
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      return true;
    }
  }

  const keys = new Set<string>([...Object.keys(obj), ...Object.getOwnPropertyNames(obj)]);
  for (const key of keys) {
    if (FORBIDDEN_TOOL_ARG_KEYS.has(key.toLowerCase())) {
      return true;
    }
    const child = (obj as Record<string, unknown>)[key];
    if (hasForbiddenArgKeysDeep(child, visited, depth + 1, maxDepth)) {
      return true;
    }
  }
  return false;
}

const safePayloadRecordSchema = z
  .unknown()
  .refine(
    (val): val is Record<string, unknown> =>
      val !== null &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      !hasForbiddenArgKeysDeep(val),
    {
      message: 'Arguments interdits (SQL brut, evaluation de code ou cles prototype non autorises)',
    }
  );

const safeToolNameSchema = z
  .string()
  .trim()
  .refine((value) => isSafeToolName(value), {
    message:
      'Nom d outil invalide ou interdit (snake_case requis, execution SQL directe ou eval interdite)',
  });

const isoDatetimeSchema = z.string().datetime({ offset: true });

export const executionStatusSchema = z.enum(EXECUTION_STATUSES);
export const interlocutorRoleSchema = z.enum(INTERLOCUTOR_ROLES);
export const executionActorRoleSchema = z.enum(EXECUTION_ACTOR_ROLES);
export const processStatusSchema = z.enum(PROCESS_STATUSES);
export const processTriggerTypeSchema = z.enum(PROCESS_TRIGGER_TYPES);
export const pendingWaitStatusSchema = z.enum(PENDING_WAIT_STATUSES);
export const expectedResponseTypeSchema = z.enum(EXPECTED_RESPONSE_TYPES);
export const automationToolCategorySchema = z.enum(AUTOMATION_TOOL_CATEGORIES);
export const automationApprovalStatusSchema = z.enum(AUTOMATION_APPROVAL_STATUSES);
export const internalTaskPrioritySchema = z.enum(INTERNAL_TASK_PRIORITIES);
export const internalTaskStatusSchema = z.enum(INTERNAL_TASK_STATUSES);
export const executionEventTypeSchema = z.enum(EXECUTION_EVENT_TYPES);
export const actionLedgerStatusSchema = z.enum(ACTION_LEDGER_STATUSES);
export const interpretResponseStatusSchema = z.enum(INTERPRET_RESPONSE_STATUSES);
export const routeEventActionSchema = z.enum(ROUTE_EVENT_ACTIONS);

export const processTriggerSpecSchema = z
  .object({
    type: processTriggerTypeSchema,
    cronExpression: z
      .string()
      .trim()
      .regex(cronExpressionRegex, 'Expression cron invalide (5 champs attendus)')
      .nullable()
      .optional(),
    intervalSeconds: z.number().int().min(10).max(31536000).nullable().optional(),
    filterRoles: z.array(interlocutorRoleSchema).optional(),
    keywords: z.array(z.string().trim().min(1).max(80)).optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'cron' && (!val.cronExpression || val.cronExpression.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['cronExpression'],
        message: 'cronExpression est requis lorsque trigger.type vaut cron',
      });
    }
    if (val.type === 'interval' && (val.intervalSeconds === null || val.intervalSeconds === undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['intervalSeconds'],
        message: 'intervalSeconds est requis lorsque trigger.type vaut interval',
      });
    }
  });

export const processActorSpecSchema = z.object({
  role: interlocutorRoleSchema,
  description: z.string().trim().min(2).max(300),
  resolutionHint: z.string().trim().max(300).nullable().optional(),
  required: z.boolean().optional(),
});

export const processConditionSpecSchema = z.object({
  id: z.string().trim().min(1).max(80),
  description: z.string().trim().min(2).max(500),
  expression: z.string().trim().max(500).nullable().optional(),
  targetRole: interlocutorRoleSchema.nullable().optional(),
});

export const processTimeoutPolicySchema = z
  .object({
    defaultWaitMinutes: z.number().int().min(1).max(43200),
    reminderMinutes: z.number().int().min(1).max(10080).nullable().optional(),
    maxReminders: z.number().int().min(0).max(20).optional(),
    maxRetries: z.number().int().min(0).max(10),
    retryBackoffSeconds: z.number().int().min(5).max(86400).optional(),
  })
  .superRefine((val, ctx) => {
    if (
      val.reminderMinutes !== null &&
      val.reminderMinutes !== undefined &&
      val.reminderMinutes >= val.defaultWaitMinutes
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reminderMinutes'],
        message: 'reminderMinutes doit etre strictement inferieur a defaultWaitMinutes',
      });
    }
  });

export const processDefinitionSpecSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    summary: z.string().trim().min(5).max(1000),
    intent: z.string().trim().min(3).max(500),
    trigger: processTriggerSpecSchema,
    actors: z.array(processActorSpecSchema).min(1),
    conditions: z.array(processConditionSpecSchema).default([]),
    allowedTools: z.array(safeToolNameSchema),
    sensitiveActions: z.array(safeToolNameSchema),
    timeouts: processTimeoutPolicySchema,
    instructions: z.string().trim().min(10).max(8000),
    successCriteria: z.array(z.string().trim().min(2).max(300)).min(1),
    metadata: safePayloadRecordSchema.optional(),
  })
  .strict();

export const pendingWaitContextSchema = z
  .object({
    id: z.string().uuid(),
    workspaceId: z.string().uuid(),
    executionId: z.string().uuid(),
    expectedContactId: z.string().uuid().nullable(),
    expectedContactPhone: z.string().trim().min(6).max(30).nullable(),
    expectedReplyJid: z.string().trim().min(3).max(120).nullable(),
    expectedContactRole: interlocutorRoleSchema,
    outboundMessageId: z.string().trim().min(1).max(200).nullable(),
    correlationId: z.string().trim().min(2).max(200),
    expectedResponseType: expectedResponseTypeSchema,
    expectedCriteria: safePayloadRecordSchema,
    status: pendingWaitStatusSchema,
    reminderCount: z.number().int().min(0),
    nextReminderAt: isoDatetimeSchema.nullable(),
    expiresAt: isoDatetimeSchema,
    createdAt: isoDatetimeSchema,
    updatedAt: isoDatetimeSchema.optional(),
    matchedMessageId: z.string().trim().min(1).max(200).nullable().optional(),
    matchedPayload: z.record(z.string(), z.unknown()).nullable().optional(),
    matchedAt: isoDatetimeSchema.nullable().optional(),
    resolutionNote: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (Date.parse(val.expiresAt) <= Date.parse(val.createdAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiresAt'],
        message: 'expiresAt doit etre posterieur a createdAt',
      });
    }
  });

export const toolDefinitionMetadataSchema = z.object({
  name: safeToolNameSchema,
  description: z.string().trim().min(5).max(1000),
  category: automationToolCategorySchema,
  requiresApproval: z.boolean(),
  isIdempotent: z.boolean(),
  hasSideEffects: z.boolean(),
  allowedRoles: z.array(interlocutorRoleSchema).min(1),
  inputSchemaDescription: z.record(z.string(), z.unknown()),
  outputSchemaDescription: z.record(z.string(), z.unknown()),
});

export const reactStepDecisionSchema = z
  .discriminatedUnion('type', [
    z.object({
      type: z.literal('tool_call'),
      reasoning: z.string().trim().min(2).max(2000),
      toolName: safeToolNameSchema,
      arguments: safePayloadRecordSchema,
      idempotencyKey: z.string().trim().min(4).max(200),
    }),
    z.object({
      type: z.literal('wait_for_event'),
      reasoning: z.string().trim().min(2).max(2000),
      expectedContactId: z.string().uuid().nullable().optional(),
      expectedContactPhone: z.string().trim().min(6).max(30).nullable().optional(),
      expectedReplyJid: z.string().trim().min(3).max(120).nullable().optional(),
      expectedContactRole: interlocutorRoleSchema,
      outboundMessageId: z.string().trim().min(1).max(200).nullable().optional(),
      correlationId: z.string().trim().min(2).max(200),
      expectedResponseType: expectedResponseTypeSchema,
      expectedCriteria: safePayloadRecordSchema,
      timeoutMinutes: z.number().int().min(1).max(43200),
      reminderMinutes: z.number().int().min(1).max(10080).nullable().optional(),
    }),
    z.object({
      type: z.literal('request_human_approval'),
      reasoning: z.string().trim().min(2).max(2000),
      actionType: safeToolNameSchema,
      toolName: safeToolNameSchema.optional(),
      title: z.string().trim().min(3).max(200),
      summary: z.string().trim().min(5).max(1500),
      payload: safePayloadRecordSchema,
      requiredRole: z.enum(['owner', 'admin', 'responsable']).optional(),
      expiresInMinutes: z.number().int().min(1).max(43200).nullable().optional(),
    }),
    z.object({
      type: z.literal('complete'),
      reasoning: z.string().trim().min(2).max(2000),
      summary: z.string().trim().min(3).max(2000),
      outputs: safePayloadRecordSchema.optional(),
    }),
    z.object({
      type: z.literal('fail'),
      reasoning: z.string().trim().min(2).max(2000),
      errorCode: z.string().trim().min(2).max(100),
      errorMessage: z.string().trim().min(3).max(2000),
      retryable: z.boolean(),
    }),
    z.object({
      type: z.literal('clarify'),
      reasoning: z.string().trim().min(2).max(2000),
      targetRole: interlocutorRoleSchema,
      targetContactId: z.string().uuid().nullable().optional(),
      targetReplyJid: z.string().trim().min(3).max(120).nullable().optional(),
      question: z.string().trim().min(3).max(1500),
      ambiguousCandidates: z.array(z.string().trim().min(1).max(300)).optional(),
    }),
  ])
  .superRefine((val, ctx) => {
    if (val.type === 'wait_for_event') {
      if (
        val.reminderMinutes !== null &&
        val.reminderMinutes !== undefined &&
        val.reminderMinutes >= val.timeoutMinutes
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reminderMinutes'],
          message: 'reminderMinutes doit etre strictement inferieur a timeoutMinutes',
        });
      }
      const hasAnchor = Boolean(
        val.expectedContactId ||
          val.expectedContactPhone ||
          val.expectedReplyJid ||
          val.outboundMessageId
      );
      if (!hasAnchor) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['expectedContactId'],
          message:
            'Au moins un ancrage est requis (expectedContactId, expectedContactPhone, expectedReplyJid ou outboundMessageId)',
        });
      }
    }
  });

export const automationApprovalSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  executionId: z.string().uuid(),
  actionType: safeToolNameSchema,
  toolName: safeToolNameSchema,
  title: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(3).max(2000),
  payload: safePayloadRecordSchema,
  idempotencyKey: z.string().trim().min(1).max(200).nullable().optional(),
  status: automationApprovalStatusSchema,
  requestedByExecution: z.string().uuid(),
  requestedByRole: z.string().trim().max(50).nullable().optional(),
  decidedBy: z.string().uuid().nullable(),
  decisionComment: z.string().trim().max(2000).nullable(),
  decidedAt: isoDatetimeSchema.nullable(),
  expiresAt: isoDatetimeSchema.nullable(),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

export const internalTaskSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  executionId: z.string().uuid().nullable(),
  assignedContactId: z.string().uuid().nullable(),
  assignedUserId: z.string().uuid().nullable(),
  assigneeRole: interlocutorRoleSchema,
  assigneeName: z.string().trim().max(150).nullable().optional(),
  assigneePhone: z.string().trim().max(30).nullable().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).nullable(),
  priority: internalTaskPrioritySchema,
  status: internalTaskStatusSchema,
  dueAt: isoDatetimeSchema.nullable(),
  completedAt: isoDatetimeSchema.nullable(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: isoDatetimeSchema,
  updatedAt: isoDatetimeSchema,
});

export const executionEventSchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  executionId: z.string().uuid(),
  eventType: executionEventTypeSchema,
  actorRole: z
    .enum([...EXECUTION_ACTOR_ROLES, 'ai', 'human', 'operator'])
    .nullable()
    .optional(),
  fromStatus: executionStatusSchema.nullable().optional(),
  toStatus: executionStatusSchema.nullable().optional(),
  summary: z.string().trim().min(1).max(2000),
  payload: z.record(z.string(), z.unknown()),
  createdAt: isoDatetimeSchema,
});

export const actionLedgerEntrySchema = z.object({
  id: z.string().uuid(),
  workspaceId: z.string().uuid(),
  executionId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(4).max(200),
  actionType: safeToolNameSchema,
  status: actionLedgerStatusSchema,
  requestPayload: safePayloadRecordSchema,
  responsePayload: z.record(z.string(), z.unknown()).nullable(),
  externalMessageId: z.string().trim().min(1).max(255).nullable(),
  errorMessage: z.string().trim().max(2000).nullable(),
  attemptCount: z.number().int().min(1),
  claimedAt: isoDatetimeSchema,
  confirmedAt: isoDatetimeSchema.nullable(),
  createdAt: isoDatetimeSchema.optional(),
  updatedAt: isoDatetimeSchema.optional(),
});

export const naturalLanguageInterpretMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});

export const naturalLanguageInterpretRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  prompt: z.string().trim().min(5, 'La description du processus est trop courte').max(4000),
  agentId: z.string().uuid().nullable().optional(),
  language: z.enum(['fr', 'en']).optional(),
  conversationHistory: z.array(naturalLanguageInterpretMessageSchema).max(20).optional(),
  existingSpec: processDefinitionSpecSchema.nullable().optional(),
});

export const naturalLanguageInterpretResponseSchema = z
  .object({
    status: interpretResponseStatusSchema,
    spec: processDefinitionSpecSchema.nullable(),
    clarificationQuestions: z.array(z.string().trim().min(1).max(500)),
    missingFields: z.array(z.string().trim().min(1).max(120)),
    warnings: z.array(z.string().trim().min(1).max(500)),
    rejectionReason: z.string().trim().max(1000).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.status === 'ready' && val.spec === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['spec'],
        message: 'spec est requis lorsque status vaut ready',
      });
    }
    if (val.status === 'needs_clarification' && val.clarificationQuestions.length < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['clarificationQuestions'],
        message: 'Au moins une question de clarification est requise lorsque status vaut needs_clarification',
      });
    }
    if (val.status === 'rejected' && (!val.rejectionReason || val.rejectionReason.trim().length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejectionReason'],
        message: 'rejectionReason est requis lorsque status vaut rejected',
      });
    }
  });

export const routeEventRequestSchema = z.object({
  workspaceId: z.string().uuid(),
  agentId: z.string().uuid(),
  conversationId: z.string().uuid(),
  contactId: z.string().uuid(),
  contactPhoneNumber: z.string().trim().min(6).max(40),
  replyJid: z.string().trim().min(3).max(120),
  messageId: z.string().uuid(),
  waMessageId: z.string().trim().max(200).nullable().optional(),
  quotedWaMessageId: z.string().trim().max(200).nullable().optional(),
  messageType: z.enum(['text', 'audio', 'image']),
  content: z.string().max(10000),
  controlMode: z.enum(['ai_active', 'human_takeover', 'paused']),
});

export const routeEventResponseSchema = z.object({
  handled: z.boolean(),
  action: routeEventActionSchema,
  executionId: z.string().uuid().nullable().optional(),
  waitContextId: z.string().uuid().nullable().optional(),
});

export const approvalResolutionInputSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().trim().max(2000).optional(),
});

export const executionActionInputSchema = z.object({
  action: z.enum(['pause', 'resume', 'cancel']),
});

export const createProcessInputSchema = z.object({
  agentId: z.string().uuid().nullable().optional(),
  naturalLanguagePrompt: z.string().trim().min(5).max(4000),
  spec: processDefinitionSpecSchema,
  activate: z.boolean().default(true),
});

export const startExecutionInputSchema = z.object({
  processId: z.string().uuid(),
  agentId: z.string().uuid().nullable().optional(),
  triggerPayload: z.record(z.string(), z.unknown()).default({}),
  initialContext: z.record(z.string(), z.unknown()).default({}),
});
