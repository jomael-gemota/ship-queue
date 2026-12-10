import HHOrderGroup, {
  HHDetailsStatus,
  IHHChildOrder,
  IHHOrderGroup,
  rollupHhCartStatus,
  rollupHhDetailsStatus,
} from '../models/HHOrderGroup';
import {
  HhScAuthError,
  HhScNotFoundError,
  HhScRateLimitError,
  composeSellerNoteWithPo,
  fetchScBuyerInfo,
  fetchScOrder,
  loadSellerCentralCookie,
  updateScSellerNotes,
} from '../lib/hhSellerCentral';
import { HhScFill, mapScFill } from '../lib/hhScDetails';
import { mergeHhItemExclusions } from '../lib/hhLineItems';
import { releaseHhSkuRuleExclusions } from '../lib/hhSkuExclude';
import { withHhGroupLock } from '../lib/hhGroupLock';
import { enqueueHhCartDraft } from './hhCartDraft';
import { childCanVerify, enqueueHhCartVerify, invalidateHhCartVerification } from './hhCartVerify';

const LOG = '[hh-sc-sync]';
const MAX_ERROR_LEN = 1000;

export interface HhScSyncRunResult {
  synced: number;
  flagged: number;
  failed: number;
}

export interface HhScSyncRuntime {
  running: boolean;
  currentGroupId: string | null;
  currentOrderId: string | null;
  queuedGroups: number;
  queuedGroupIds: string[];
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastRun: HhScSyncRunResult | null;
}

interface HhScSyncJob {
  groupId: string;
  childId?: string;
  autoDraft: boolean;
  stampSellerNotes: boolean;
}

const queue: HhScSyncJob[] = [];
let draining = false;
let currentGroupId: string | null = null;
let currentOrderId: string | null = null;
let lastRunAt: Date | null = null;
let lastSuccessAt: Date | null = null;
let lastError: string | null = null;
let lastRun: HhScSyncRunResult | null = null;

function jobLabel(job: HhScSyncJob): string {
  return job.childId ? `${job.groupId} order ${job.childId}` : job.groupId;
}

function jobCovers(existing: HhScSyncJob, incoming: HhScSyncJob): boolean {
  if (existing.groupId !== incoming.groupId) return false;
  if (!existing.childId) return true;
  return existing.childId === incoming.childId;
}

const EMPTY_FILL: HhScFill = {
  customerName: '',
  customerEmail: '',
  customerPhone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'US',
  items: [],
  sellerNotes: '',
};

function truncateError(message: string): string {
  if (message.length <= MAX_ERROR_LEN) return message;
  return `${message.slice(0, MAX_ERROR_LEN)}…`;
}

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function queuedGroupIds(jobs: Array<{ groupId: string }>): string[] {
  return [...new Set(jobs.map((job) => job.groupId))];
}

export function getHhScSyncRuntime(): HhScSyncRuntime {
  return {
    running: draining,
    currentGroupId,
    currentOrderId,
    queuedGroups: queue.length,
    queuedGroupIds: queuedGroupIds(queue),
    lastRunAt: iso(lastRunAt),
    lastSuccessAt: iso(lastSuccessAt),
    lastError,
    lastRun,
  };
}

export async function countUnsyncedHhOrders(brand?: string): Promise<number> {
  const rows = await HHOrderGroup.aggregate<{ count: number }>([
    ...(brand ? [{ $match: { brand } }] : []),
    { $unwind: '$children' },
    { $match: { 'children.detailsStatus': 'pending' } },
    { $count: 'count' },
  ]);
  return rows[0]?.count ?? 0;
}

function applyFill(child: IHHChildOrder, fill: HhScFill, detailsStatus: HHDetailsStatus): void {
  if (child.cartStatus === 'placed') return;
  child.customerName = fill.customerName;
  child.customerEmail = fill.customerEmail;
  child.customerPhone = fill.customerPhone;
  child.addressLine1 = fill.addressLine1;
  child.addressLine2 = fill.addressLine2;
  child.city = fill.city;
  child.state = fill.state;
  child.postalCode = fill.postalCode;
  child.country = fill.country || 'US';
  const nextItems = mergeHhItemExclusions(child.items, fill.items);
  releaseHhSkuRuleExclusions(nextItems);
  const items = child.items as unknown as { splice: (start: number, del: number, ...rest: typeof nextItems) => void };
  items.splice(0, (child.items as unknown[]).length, ...nextItems);
  child.detailsStatus = detailsStatus;
  if (detailsStatus === 'synced') {
    child.detailsError = '';
    invalidateHhCartVerification(child);
  }
}

function applyGroupRollup(group: IHHOrderGroup): void {
  group.detailsStatus = rollupHhDetailsStatus(group.children.map((child) => child.detailsStatus));
  group.cartStatus = rollupHhCartStatus(group.children.map((child) => child.cartStatus));
}

async function persistChild(groupId: string, childId: string, mutate: (child: IHHChildOrder) => void): Promise<IHHChildOrder | null> {
  return withHhGroupLock(groupId, async () => {
    const group = await HHOrderGroup.findById(groupId);
    if (!group) return null;
    const child = group.children.id(childId);
    if (!child) return null;
    if (child.cartStatus === 'placed') return child;
    mutate(child);
    applyGroupRollup(group);
    group.markModified('children');
    await group.save();
    return child;
  });
}

class StopGroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StopGroupError';
  }
}

function childNeedsFill(child: IHHChildOrder): boolean {
  if (child.cartStatus === 'placed') return false;
  if (child.detailsStatus === 'pending') return true;
  if (child.detailsStatus === 'failed') return false;
  return (child.items ?? []).some((item) => item.imageUrl == null || typeof item.tax !== 'number');
}

async function fillChild(
  group: IHHOrderGroup,
  child: IHHChildOrder,
  cookie: string,
  run: HhScSyncRunResult,
  options: { autoDraft: boolean; stampSellerNotes: boolean }
): Promise<void> {
  currentOrderId = child.orderId;
  const groupId = String(group._id);
  const childId = String(child._id);
  const scOrder = await fetchScOrder(child.orderId, cookie);
  if (scOrder.sellerNotes && scOrder.sellerNotes !== child.po) {
    console.warn(
      `${LOG} ${child.orderId} sellerNotes "${scOrder.sellerNotes}" does not match spreadsheet PO "${child.po}"`
    );
  }

  if (!scOrder.blob) {
    if (child.detailsStatus !== 'pending') {
      console.warn(`${LOG} Skipped ${child.orderId} — missing order.blob on refresh`);
      return;
    }
    const message = 'Seller Central order is missing order data';
    await persistChild(groupId, childId, (row) => {
      applyFill(row, mapScFill(scOrder, null), 'failed');
      if (row.detailsStatus === 'failed') row.detailsError = truncateError(message);
    });
    run.flagged += 1;
    lastError = truncateError(`${child.orderId}: ${message}`);
    console.warn(`${LOG} Failed ${child.orderId} — missing order.blob`);
    return;
  }

  const buyer = await fetchScBuyerInfo(child.orderId, scOrder.blob, cookie);
  const saved = await persistChild(groupId, childId, (row) =>
    applyFill(row, mapScFill(scOrder, buyer), 'synced')
  );
  run.synced += 1;
  lastSuccessAt = new Date();
  const itemCount = saved?.items.length ?? child.items.length;
  console.log(`${LOG} Synced ${child.orderId} (${itemCount} item${itemCount === 1 ? '' : 's'})`);
  if (saved && !saved.addressLine1.trim()) {
    console.warn(`${LOG} ${child.orderId} synced without a street address`);
  }
  if (saved && saved.detailsStatus === 'synced' && options.stampSellerNotes) {
    const outcome = await stampSellerNotePo(child.orderId, child.po, scOrder.sellerNotes, cookie);
    await persistChild(groupId, childId, (row) => {
      row.sellerNotesResult = outcome.result;
      row.sellerNotesError = outcome.error;
      row.sellerNotesStamped = outcome.result === 'updated' || outcome.result === 'already';
    });
  }
  if (saved && saved.detailsStatus === 'synced' && (saved.items ?? []).length > 0 && options.autoDraft !== false) {
    enqueueHhCartDraft(groupId, childId);
  } else if (saved && childCanVerify(saved)) {
    enqueueHhCartVerify(groupId, childId);
  }
}

async function stampSellerNotePo(
  orderId: string,
  po: string,
  existingNotes: string,
  cookie: string
): Promise<{ result: 'updated' | 'already' | 'failed'; error: string }> {
  const purchaseOrder = po.trim();
  if (!purchaseOrder) {
    console.warn(`${LOG} ${orderId} synced without a PO — skipped Seller Notes`);
    return { result: 'failed', error: 'This order has no PO' };
  }
  const noteText = composeSellerNoteWithPo(existingNotes, purchaseOrder);
  if (noteText == null) {
    console.log(`${LOG} ${orderId} Seller Notes already include PO ${purchaseOrder}`);
    return { result: 'already', error: '' };
  }
  try {
    await updateScSellerNotes(orderId, noteText, cookie);
  } catch (err) {
    const message = truncateError(err instanceof Error ? err.message : String(err));
    console.warn(`${LOG} ${orderId} synced, Seller Notes were not updated: ${message}`);
    return { result: 'failed', error: message };
  }
  console.log(`${LOG} ${orderId} Seller Notes updated with PO ${purchaseOrder}`);
  return { result: 'updated', error: '' };
}

function pickNextChild(group: IHHOrderGroup, job: HhScSyncJob, attempted: Set<string>): IHHChildOrder | undefined {
  return group.children.find((child) => {
    const id = String(child._id);
    if (attempted.has(id)) return false;
    if (job.childId && id !== job.childId) return false;
    return childNeedsFill(child);
  });
}

async function fillGroup(job: HhScSyncJob): Promise<void> {
  lastRunAt = new Date();
  const run: HhScSyncRunResult = { synced: 0, flagged: 0, failed: 0 };
  let cookie: string;
  try {
    cookie = await loadSellerCentralCookie();
  } catch (err) {
    lastError = truncateError(err instanceof Error ? err.message : String(err));
    console.warn(`${LOG} ${lastError}`);
    lastRun = run;
    throw new StopGroupError(lastError);
  }

  const attempted = new Set<string>();
  console.log(`${LOG} Filling ${jobLabel(job)}`);

  try {
    while (true) {
      const group = await HHOrderGroup.findById(job.groupId);
      if (!group) {
        console.warn(`${LOG} Group ${job.groupId} was deleted before fill started`);
        return;
      }

      const child = pickNextChild(group, job, attempted);
      if (!child) {
        if (attempted.size === 0) {
          console.log(`${LOG} Group ${job.groupId} has no orders to fill`);
        }
        break;
      }

      attempted.add(String(child._id));
      try {
        await fillChild(group, child, cookie, run, job);
      } catch (err) {
        if (err instanceof HhScAuthError || err instanceof HhScRateLimitError) {
          throw new StopGroupError(`${child.orderId}: ${err.message}`);
        }
        if (err instanceof HhScNotFoundError) {
          if (child.detailsStatus !== 'pending') {
            console.warn(`${LOG} Skipped ${child.orderId} — ${err.message}`);
            continue;
          }
          await persistChild(String(group._id), String(child._id), (row) => {
            applyFill(row, { ...EMPTY_FILL, country: row.country || 'US' }, 'failed');
            if (row.detailsStatus === 'failed') row.detailsError = truncateError(err.message);
          });
          run.flagged += 1;
          lastError = truncateError(`${child.orderId}: ${err.message}`);
          console.warn(`${LOG} Failed ${child.orderId} — ${err.message}`);
          continue;
        }
        const message = err instanceof Error ? err.message : String(err);
        run.failed += 1;
        lastError = truncateError(`${child.orderId}: ${message}`);
        try {
          await persistChild(String(group._id), String(child._id), (row) => {
            if (row.detailsStatus !== 'pending') return;
            row.detailsStatus = 'failed';
            row.detailsError = truncateError(message);
          });
        } catch (persistErr) {
          console.error(
            `${LOG} Could not save sync error for ${child.orderId}: ${
              persistErr instanceof Error ? persistErr.message : String(persistErr)
            }`
          );
        }
        console.error(`${LOG} ${child.orderId} failed: ${lastError}`);
      }
    }
  } catch (err) {
    lastError = truncateError(err instanceof Error ? err.message : String(err));
    console.warn(`${LOG} Stopped group ${job.groupId}: ${lastError}`);
    if (err instanceof StopGroupError) throw err;
  }

  lastRun = run;
  if (run.synced > 0 && run.failed === 0 && run.flagged === 0) lastError = null;
  console.log(
    `${LOG} Group ${job.groupId} done — synced ${run.synced}, flagged ${run.flagged}, failed ${run.failed}`
  );
}

async function drainQueue(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (queue.length > 0) {
      const job = queue.shift();
      if (!job) break;
      currentGroupId = job.groupId;
      currentOrderId = null;
      try {
        await fillGroup(job);
      } catch (err) {
        if (err instanceof StopGroupError) {
          queue.length = 0;
          console.warn(`${LOG} Stopped the sync queue: ${lastError ?? err.message}`);
        } else {
          lastError = truncateError(err instanceof Error ? err.message : String(err));
          console.error(`${LOG} Group ${job.groupId} failed: ${lastError}`);
        }
      }
    }
  } finally {
    currentGroupId = null;
    currentOrderId = null;
    draining = false;
    if (queue.length > 0) void drainQueue();
  }
}

/** Starts filling pending (and image/tax backfill) Order IDs. Safe to call after the HTTP response. */
export function enqueueHhGroupScSync(
  groupId: string,
  childId?: string,
  options?: { autoDraft?: boolean; stampSellerNotes?: boolean }
): void {
  if (!groupId) return;
  const autoDraft = options?.autoDraft !== false;
  const stampSellerNotes = options?.stampSellerNotes === true;
  const job: HhScSyncJob = { groupId, childId, autoDraft, stampSellerNotes };

  const existing = queue.find((queued) => jobCovers(queued, job));
  if (existing) {
    if (autoDraft) existing.autoDraft = true;
    if (stampSellerNotes) existing.stampSellerNotes = true;
    console.log(`${LOG} Group ${jobLabel(job)} is already queued`);
    return;
  }

  if (!job.childId) {
    for (let i = queue.length - 1; i >= 0; i -= 1) {
      if (queue[i].groupId === job.groupId) queue.splice(i, 1);
    }
  }

  queue.push(job);
  console.log(`${LOG} Queued ${jobLabel(job)} (${queue.length} waiting)`);
  void drainQueue();
}
