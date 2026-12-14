import mongoose from 'mongoose';
import * as E from './enums.js';

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;
const opts = { timestamps: true };
const errorInfo = new Schema({ message: String, code: String, stack: String, at: Date }, { _id: false });

const ProjectSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { type: String, required: true, unique: true, match: /^[a-z0-9-]+$/ },
  concept: { type: String, required: true, maxlength: 8000 },
  genre: { type: String, maxlength: 80 },
  platform: { type: String, default: 'roblox', enum: ['roblox'] },
  template: { type: String, enum: E.TEMPLATES, default: 'custom' },
  visualStyle: { type: String, maxlength: 2000, default: 'Low-poly stylized, flat shading, simple geometry, consistent palette, minimal textures' },
  mechanics: [{ type: String, maxlength: 300 }],
  multiplayer: { mode: { type: String, enum: ['single', 'coop', 'pvp', 'mmo'], default: 'coop' }, maxPlayers: { type: Number, min: 1, max: 700, default: 12 } },
  targetAudience: { type: String, maxlength: 300 },
  production: {
    autoAdvance: { type: Boolean, default: true },
    requireStageApproval: { type: Boolean, default: false },
    maxTaskAttempts: { type: Number, min: 1, max: 5, default: 2 },
    agentModel: { type: String, maxlength: 80 },
    agentEffort: { type: String, enum: ['', 'low', 'medium', 'high', 'xhigh', 'max'] },
  },
  assetSettings: {
    maxTriangles: { type: Number, min: 50, max: 20000, default: 2000 },
    reuseFirst: { type: Boolean, default: true },
    exportFormats: { type: [String], default: ['fbx', 'obj'] },
  },
  status: { type: String, enum: E.PROJECT_STATUS, default: 'draft', index: true },
  pipelineStatus: { type: String, enum: E.PIPELINE_STATUS, default: 'idle', index: true },
  workflow: { key: String, version: Number },
  directory: { type: String, required: true },
  duplicatedFrom: { type: ObjectId, ref: 'Project' },
  archivedAt: Date,
}, opts);

const WorkflowDefinitionSchema = new Schema({
  key: { type: String, required: true },
  version: { type: Number, required: true, min: 1 },
  name: String,
  stages: [{
    _id: false,
    key: { type: String, required: true },
    name: String,
    order: Number,
    tasks: [{
      _id: false,
      key: { type: String, required: true },
      title: String,
      type: { type: String, enum: E.TASK_TYPES, required: true },
      agent: { type: String, enum: E.AGENT_ROLES },
      dependsOn: [String],
      artifacts: [String],
      lock: { type: String, enum: ['project', 'blender', 'none'], default: 'project' },
      maxAttempts: Number,
      timeoutMs: Number,
      params: Schema.Types.Mixed,
    }],
  }],
}, opts);
WorkflowDefinitionSchema.index({ key: 1, version: 1 }, { unique: true });

const PipelineStageSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', required: true, index: true },
  key: { type: String, required: true },
  name: String,
  order: { type: Number, required: true },
  status: { type: String, enum: E.STAGE_STATUS, default: 'pending' },
  startedAt: Date,
  completedAt: Date,
  error: errorInfo,
}, opts);
PipelineStageSchema.index({ project: 1, key: 1 }, { unique: true });

const TaskSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', required: true },
  stage: { type: ObjectId, ref: 'PipelineStage', required: true },
  key: { type: String, required: true },
  seq: { type: Number, default: 0 },
  title: { type: String, required: true },
  type: { type: String, enum: E.TASK_TYPES, required: true },
  agent: { type: String, enum: E.AGENT_ROLES },
  dependsOn: [{ type: ObjectId, ref: 'Task' }],
  artifacts: [String],
  lock: { type: String, enum: ['project', 'blender', 'none'], default: 'project' },
  params: Schema.Types.Mixed,
  status: { type: String, enum: E.TASK_STATUS, default: 'blocked' },
  attempts: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 2, min: 1, max: 10 },
  timeoutMs: { type: Number, default: 30 * 60_000 },
  nextRunAt: Date,
  lease: { owner: String, expiresAt: Date },
  startedAt: Date,
  completedAt: Date,
  result: Schema.Types.Mixed,
  verifiedArtifacts: [{ _id: false, path: String, bytes: Number, sha256: String }],
  history: [{ _id: false, at: Date, status: String, attempt: Number, message: String }],
  error: errorInfo,
}, opts);
TaskSchema.index({ project: 1, key: 1 }, { unique: true });
TaskSchema.index({ status: 1, nextRunAt: 1 });

const AgentRunSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', required: true, index: true },
  task: { type: ObjectId, ref: 'Task', index: true },
  agent: { type: String, required: true },
  attempt: Number,
  sessionId: String,
  pid: Number,
  args: [String],
  status: { type: String, enum: E.RUN_STATUS, default: 'starting', index: true },
  startedAt: Date,
  endedAt: Date,
  lastHeartbeatAt: Date,
  exitCode: Number,
  resultText: String,
  costUsd: Number,
  numTurns: Number,
  usage: { inputTokens: Number, outputTokens: Number, cacheReadTokens: Number, cacheCreationTokens: Number },
  model: String,
  effort: String,
  // Plan utilization (0..1) of the 5-hour and 7-day windows, first and last reading during the run.
  limits: { type: Schema.Types.Mixed },
  logFile: String,
  error: errorInfo,
}, opts);

const AssetSchema = new Schema({
  assetId: { type: String, required: true, unique: true, match: /^[a-z0-9-]+$/ },
  name: { type: String, required: true, maxlength: 120 },
  category: { type: String, enum: E.ASSET_CATEGORIES, required: true, index: true },
  description: { type: String, maxlength: 2000 },
  tags: { type: [String], index: true },
  generator: { name: String, params: Schema.Types.Mixed },
  fingerprint: { type: String, index: true },
  currentVersion: { type: Number, default: 1 },
  projects: [{ type: ObjectId, ref: 'Project' }],
  shared: { type: Boolean, default: true },
  deletedAt: Date,
}, opts);
AssetSchema.index({ name: 'text', description: 'text', tags: 'text' });

const AssetVersionSchema = new Schema({
  asset: { type: ObjectId, ref: 'Asset', required: true },
  version: { type: Number, required: true },
  sourceFile: String,
  exportFiles: [{ _id: false, format: String, path: String, bytes: Number }],
  previewFile: String,
  collisionFile: String,
  blenderVersion: String,
  dimensions: { x: Number, y: Number, z: Number },
  polyCount: Number,
  triCount: Number,
  materials: [String],
  validation: { passed: Boolean, issues: [String], warnings: [String] },
  stats: { type: Schema.Types.Mixed },
  createdByRun: { type: ObjectId, ref: 'AgentRun' },
  notes: String,
}, opts);
AssetVersionSchema.index({ asset: 1, version: 1 }, { unique: true });

const IntegrationSchema = new Schema({
  key: { type: String, required: true, unique: true },
  name: String,
  status: { type: String, enum: E.INTEGRATION_STATUS, default: 'unknown' },
  version: String,
  path: String,
  lastCheckedAt: Date,
  lastConnectedAt: Date,
  diagnostics: [{ _id: false, level: { type: String, enum: E.LOG_LEVELS }, message: String }],
  config: Schema.Types.Mixed,
}, opts);

const BuildSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', required: true, index: true },
  label: String,
  status: { type: String, enum: E.BUILD_STATUS, default: 'pending' },
  gitCommit: String,
  outputFile: String,
  bytes: Number,
  reports: [{ _id: false, kind: String, path: String }],
  approval: { type: ObjectId, ref: 'Approval' },
  error: errorInfo,
}, opts);

const TestResultSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', required: true, index: true },
  task: { type: ObjectId, ref: 'Task' },
  suite: { type: String, required: true },
  kind: { type: String, enum: ['lint', 'format', 'unit', 'playtest', 'validation'], required: true },
  status: { type: String, enum: E.TEST_STATUS, required: true },
  passed: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  durationMs: Number,
  output: { type: String, maxlength: 200_000 },
  failures: [{ _id: false, name: String, message: String, file: String, line: Number }],
  screenshots: [String],
}, opts);

const ActivityLogSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', index: true },
  task: { type: ObjectId, ref: 'Task' },
  level: { type: String, enum: E.LOG_LEVELS, default: 'info' },
  source: { type: String, required: true },
  message: { type: String, required: true, maxlength: 4000 },
  data: Schema.Types.Mixed,
}, { timestamps: { createdAt: true, updatedAt: false } });
ActivityLogSchema.index({ createdAt: -1 });

const ApprovalSchema = new Schema({
  project: { type: ObjectId, ref: 'Project', index: true },
  task: { type: ObjectId, ref: 'Task' },
  kind: { type: String, enum: E.APPROVAL_KINDS, required: true },
  status: { type: String, enum: E.APPROVAL_STATUS, default: 'pending', index: true },
  summary: { type: String, required: true },
  payload: Schema.Types.Mixed,
  decidedAt: Date,
  note: String,
}, opts);

const LockSchema = new Schema({
  key: { type: String, required: true, unique: true },
  owner: { type: String, required: true },
  task: { type: ObjectId, ref: 'Task' },
  expiresAt: { type: Date, required: true },
});
LockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const model = (name, schema) => mongoose.models[name] ?? mongoose.model(name, schema);
export const Project = model('Project', ProjectSchema);
export const WorkflowDefinition = model('WorkflowDefinition', WorkflowDefinitionSchema);
export const PipelineStage = model('PipelineStage', PipelineStageSchema);
export const Task = model('Task', TaskSchema);
export const AgentRun = model('AgentRun', AgentRunSchema);
export const Asset = model('Asset', AssetSchema);
export const AssetVersion = model('AssetVersion', AssetVersionSchema);
export const Integration = model('Integration', IntegrationSchema);
export const Build = model('Build', BuildSchema);
export const TestResult = model('TestResult', TestResultSchema);
export const ActivityLog = model('ActivityLog', ActivityLogSchema);
export const Approval = model('Approval', ApprovalSchema);
export const Lock = model('Lock', LockSchema);
