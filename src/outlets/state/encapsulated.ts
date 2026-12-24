import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { WfState } from '../types';
import {
    consumeViaOverride,
    isOverridden,
    persistViaOverride,
} from './override';
import type {
    WfConsumedEntry,
    WfPersistedEntry,
    WfStateStrategy,
} from './strategy';
import { appliedExpiry } from './ttl';
import type { WfPersistOptions } from './ttl';

export interface EncapsulatedStateConfig {
    /** Encryption secret — 32 bytes as hex string or Buffer */
    secret: string | Buffer;
    /** Default TTL in ms. 0 = no expiry. */
    defaultTtl?: number;
}

/** The encrypted JSON is padded with spaces to a multiple of this many bytes. */
const BLOCK = 256;

/**
 * Self-contained AES-256-GCM encrypted state strategy.
 *
 * Workflow state is encrypted into a base64url token that travels with the
 * transport (cookie, URL param, hidden field). No server-side storage needed.
 *
 * Token format: `base64url(iv[12] + authTag[16] + ciphertext)`
 *
 * The state is padded before encryption, so the length of a token tells its
 * holder the size of the state only in steps of 256 bytes. A small difference
 * can still cross a step: keep what the holder must not learn (whether an
 * account exists) out of the state, or use `HandleStateStrategy`. The padding
 * adds up to about 340 characters: a large state in a cookie can reach the
 * browser's limit of 4096 bytes, so use `HandleStateStrategy` there.
 *
 * ## Security warning — replay
 *
 * This strategy is STATELESS. It cannot enforce single-use semantics:
 * `consume()` is a no-op alias for `retrieve()` because there is no
 * server-side record to delete. Anyone who obtains a copy of the token
 * (browser history, server logs, shoulder-surfing, intermediate proxy,
 * shared device) can replay it until the TTL expires.
 *
 * Use `EncapsulatedStateStrategy` ONLY when BOTH of the following hold:
 *
 * 1. Every workflow step is idempotent — re-executing a step with the same
 *    input produces no harmful side effects (pure data collection,
 *    validation-only steps).
 * 2. The flow is not security-sensitive — no credential changes, financial
 *    operations, account provisioning, permission grants, or any other
 *    privileged action.
 *
 * For auth flows (login, password reset, invite accept), financial
 * operations, or anything with meaningful side effects, use
 * `HandleStateStrategy` with a durable `WfStateStore`. `HandleStateStrategy`
 * supports true single-use tokens via atomic `getAndDelete` at the store
 * layer.
 *
 * @example
 * const strategy = new EncapsulatedStateStrategy({
 *     secret: crypto.randomBytes(32),
 *     defaultTtl: 3600_000, // 1 hour
 * });
 * const token = await strategy.persist(state);
 * const recovered = await strategy.retrieve(token);
 */
export class EncapsulatedStateStrategy implements WfStateStrategy {
    private key: Buffer;

    /** @throws if secret is not exactly 32 bytes */
    constructor(private config: EncapsulatedStateConfig) {
        this.key =
            typeof config.secret === 'string'
                ? Buffer.from(config.secret, 'hex')
                : config.secret;
        if (this.key.length !== 32) {
            throw new Error(
                'EncapsulatedStateStrategy: secret must be exactly 32 bytes',
            );
        }
    }

    /** The strategy's default TTL in ms (a value that is not positive and finite means no expiry). */
    get defaultTtl(): number | undefined {
        return this.config.defaultTtl;
    }

    /**
     * The expiry `persist()` would apply to `options` (`0` = never,
     * `undefined` = unknown: `persist()` is overridden). See `WfStateStrategy.expiresAtFor`.
     */
    expiresAtFor(options?: WfPersistOptions, now?: number): number | undefined {
        if (isOverridden(this, EncapsulatedStateStrategy, 'persist'))
            return undefined;
        return appliedExpiry(options, this.config.defaultTtl, now);
    }

    /**
     * Encrypt workflow state into a self-contained token.
     *
     * NOTE: the `overrides.handle` hint from `WfStateStrategy` is silently
     * ignored — the encapsulated token IS the ciphertext of the state, so a
     * fixed handle cannot map to changing state. Callers that need handle
     * stability across calls must use `HandleStateStrategy`.
     *
     * @param state — workflow state to persist
     * @param options.ttl — time-to-live in ms (overrides defaultTtl)
     * @param options.expiresAt — absolute expiry (ms timestamp, 0 = never);
     *                            the earlier of `ttl`/`expiresAt` wins
     * @returns base64url-encoded encrypted token
     */
    async persist(
        state: WfState,
        options?: WfPersistOptions,
        _overrides?: { handle?: string },
    ): Promise<string> {
        return this.encrypt(state, options).token;
    }

    /** `persist()` plus the expiry applied. See `WfStateStrategy.persistEntry`. */
    async persistEntry(
        state: WfState,
        options?: WfPersistOptions,
        overrides?: { handle?: string },
    ): Promise<WfPersistedEntry> {
        if (isOverridden(this, EncapsulatedStateStrategy, 'persist')) {
            return persistViaOverride(this, state, options, overrides);
        }
        return this.encrypt(state, options);
    }

    private encrypt(
        state: WfState,
        options: WfPersistOptions | undefined,
    ): WfPersistedEntry {
        const exp = appliedExpiry(options, this.config.defaultTtl);
        const json = JSON.stringify({ s: state, e: exp });
        const size = Buffer.byteLength(json);
        // JSON.parse() ignores the trailing spaces
        const payload = json + ' '.repeat((BLOCK - (size % BLOCK)) % BLOCK);

        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this.key, iv);
        const encrypted = Buffer.concat([
            cipher.update(payload, 'utf8'),
            cipher.final(),
        ]);
        const tag = cipher.getAuthTag();

        // Format: base64url(iv + tag + ciphertext)
        const token = Buffer.concat([iv, tag, encrypted]).toString('base64url');
        return { token, expiresAt: exp };
    }

    /** Decrypt and return workflow state. Returns null if token is invalid, expired, or tampered. */
    async retrieve(token: string): Promise<WfState | null> {
        return this.decrypt(token)?.state ?? null;
    }

    /**
     * Stateless — CANNOT invalidate the token. Returns identical result to
     * `retrieve()`. See the class-level security warning.
     *
     * This method exists only to satisfy the `WfStateStrategy` contract.
     * Callers that need true single-use semantics must use
     * `HandleStateStrategy`.
     */
    async consume(token: string): Promise<WfState | null> {
        // Stateless — cannot invalidate. Same as retrieve.
        return this.decrypt(token)?.state ?? null;
    }

    /** `consume()` plus the token's expiry; stateless (the token stays valid). See `WfStateStrategy.consumeEntry`. */
    async consumeEntry(token: string): Promise<WfConsumedEntry | null> {
        if (isOverridden(this, EncapsulatedStateStrategy, 'consume')) {
            return consumeViaOverride(this, token);
        }
        return this.decrypt(token);
    }

    private decrypt(token: string): WfConsumedEntry | null {
        try {
            const buf = Buffer.from(token, 'base64url');
            if (buf.length < 28) return null; // 12 (iv) + 16 (tag) minimum

            const iv = buf.subarray(0, 12);
            const tag = buf.subarray(12, 28);
            const ciphertext = buf.subarray(28);

            const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
            decipher.setAuthTag(tag);
            const decrypted = Buffer.concat([
                decipher.update(ciphertext),
                decipher.final(),
            ]);

            const { s: state, e: exp } = JSON.parse(decrypted.toString('utf8'));
            if (exp > 0 && Date.now() > exp) return null; // expired

            return { state: state as WfState, expiresAt: exp > 0 ? exp : 0 };
        } catch {
            return null; // tampered, corrupted, or wrong key
        }
    }
}
