import { describe, expect, it } from 'vitest';
import { createStep, StepRetriableError, Workflow } from './';
import { TWorkflowItem, TWorkflowSchema } from './types';

type Ctx = Record<string, any>;

/** `ask`-like step: pauses without input, else stores the answer. */
function harness(
    schema: TWorkflowSchema<Ctx>,
    handlers: Record<string, (ctx: Ctx, input: any) => unknown> = {},
) {
    const log: string[] = [];
    const evaluated: string[] = [];
    const ids = new Set<string>();
    const collect = (items: TWorkflowItem<Ctx>[]) => {
        for (const i of items) {
            if (typeof i === 'string') ids.add(i);
            else if ('id' in i && i.id) ids.add(i.id);
            else if ('steps' in i && i.steps) collect(i.steps);
        }
    };
    collect(schema);
    const flow = new Workflow<Ctx, unknown>(
        [...ids].map((id) =>
            createStep<Ctx>(id, {
                handler: (ctx, input) => {
                    if (log.length > 50) throw new Error('RUNAWAY');
                    log.push(input === undefined ? id : `${id}:${input}`);
                    return handlers[id]?.(ctx, input) as any;
                },
            }),
        ),
    );
    flow.register('f', schema);
    flow.attachSpy((event, val) => {
        if (event.startsWith('eval-') && typeof val === 'object') {
            evaluated.push(`${val.fn} -> ${val.result}`);
        }
    });
    /** Resumes through a serialized copy, as a state store does. */
    const resume = (state: unknown, input?: unknown) => {
        log.length = 0;
        evaluated.length = 0;
        return flow.resume(JSON.parse(JSON.stringify(state)), input);
    };
    return { flow, log, evaluated, resume };
}

const pause = { inputRequired: 'code' };

describe('resume re-enters exactly the paused step', () => {
    describe('input is delivered once', () => {
        it('a wrong answer in a `while` pauses again after one call', async () => {
            const { flow, log, resume } = harness(
                [{ while: '!ok', steps: ['ask'] }, 'done'],
                {
                    ask: (ctx, input) => {
                        if (input === undefined) return pause;
                        if (input === 'good') ctx.ok = true;
                    },
                },
            );
            const r1 = await flow.start('f', { ok: false });
            const r2 = await resume(r1.state, 'bad');
            expect(r2.finished).toBe(false);
            expect(r2.inputRequired).toBe('code');
            expect(log).toEqual(['ask:bad', 'ask']);
            const r3 = await resume(r2.state, 'good');
            expect(r3.finished).toBe(true);
            expect(log).toEqual(['ask:good', 'done']);
        });

        it('one wrong answer uses one attempt', async () => {
            const { flow, resume } = harness(
                [{ while: 'attempts < 3 && !ok', steps: ['ask'] }],
                {
                    ask: (ctx, input) => {
                        if (input === undefined) return pause;
                        ctx.attempts++;
                        if (input === 'good') ctx.ok = true;
                    },
                },
            );
            let r = await flow.start('f', { attempts: 0, ok: false });
            r = await resume(r.state, 'bad');
            expect(r.state.context.attempts).toBe(1);
            expect(r.finished).toBe(false);
            r = await resume(r.state, 'bad');
            expect(r.state.context.attempts).toBe(2);
            expect(r.finished).toBe(false);
            r = await resume(r.state, 'good');
            expect(r.finished).toBe(true);
            expect(r.state.context).toEqual({ attempts: 3, ok: true });
        });

        it('start input skips steps whose condition is false, not a group', async () => {
            const no = { id: 'no', condition: 'false' };
            const step = harness([no, 'a']);
            await step.flow.start('f', {}, 'IN');
            expect(step.log).toEqual(['a:IN']);
            const group = harness([{ steps: [no] }, 'a']);
            await group.flow.start('f', {}, 'IN');
            expect(group.log).toEqual(['a']);
        });

        it('start input reaches the first iteration only; schema input reaches each', async () => {
            const { flow, log } = harness(
                [{ while: 'n < 3', steps: ['a', { id: 'b', input: 'S' }] }],
                { a: (ctx) => void ctx.n++ },
            );
            const r = await flow.start('f', { n: 0 }, 'IN');
            expect(r.finished).toBe(true);
            expect(log).toEqual(['a:IN', 'b:S', 'a', 'b:S', 'a', 'b:S']);
        });
    });

    describe('the condition of the paused step', () => {
        const verify = {
            verify: (ctx: Ctx, input: any) => {
                if (input === undefined) {
                    ctx.sent = true;
                    return pause;
                }
                if (input !== 'good') {
                    throw new StepRetriableError(new Error('bad code'));
                }
                ctx.ok = true;
            },
        };
        const item = { id: 'verify', condition: '!sent' };

        it.each<[string, TWorkflowSchema<Ctx>]>([
            ['at the top level', [item, 'grant']],
            ['in a group', [{ steps: ['pre', item] }, 'grant']],
            [
                'in a conditional group of a loop',
                [
                    {
                        while: '!sent',
                        steps: [{ condition: '!sent', steps: [item] }],
                    },
                    'grant',
                ],
            ],
        ])('is not asked again (%s)', async (_, schema) => {
            const { flow, log, evaluated, resume } = harness(schema, verify);
            const r1 = await flow.start('f', { sent: false });
            const bad = await resume(r1.state, 'WRONG');
            expect(bad.finished).toBe(false);
            expect(bad.error?.message).toBe('bad code');
            expect(log).toEqual(['verify:WRONG']);
            expect(evaluated).toEqual([]);
            const good = await resume(bad.state, 'good');
            expect(good.finished).toBe(true);
            expect(log).toEqual(['verify:good', 'grant']);
        });

        it('is asked on a fresh start and for every later step', async () => {
            const { flow, log, resume } = harness(
                [
                    { id: 'skipped', condition: 'no' },
                    'ask',
                    { id: 'skipped', condition: 'no' },
                    { condition: 'no', steps: ['skipped'] },
                    'end',
                ],
                { ask: (_ctx, input) => (input ? undefined : pause) },
            );
            const r = await flow.start('f', { no: false });
            expect(log).toEqual(['ask']);
            const r2 = await resume(r.state, 'x');
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['ask:x', 'end']);
        });

        it('is asked again in a later iteration', async () => {
            const { flow, log, resume } = harness(
                [
                    {
                        while: 'n < 2',
                        steps: [{ id: 'ask', condition: 'n === 0' }, 'inc'],
                    },
                ],
                {
                    ask: (_ctx, input) => (input ? undefined : pause),
                    inc: (ctx) => void ctx.n++,
                },
            );
            const r = await flow.start('f', { n: 0 });
            const r2 = await resume(r.state, 'x');
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['ask:x', 'inc', 'inc']);
        });

        it('is still asked when its evaluation is what failed', async () => {
            let fail = true;
            const condition = (ctx: Ctx) => {
                if (fail) throw new StepRetriableError(new Error('db down'));
                return !!ctx.allowed;
            };
            for (const schema of [
                ['a', { id: 'guarded', condition }, 'end'],
                ['a', { condition, steps: ['guarded'] }, 'end'],
                [{ steps: ['a', { id: 'guarded', condition }] }, 'end'],
            ] as TWorkflowSchema<Ctx>[]) {
                fail = true;
                const { flow, resume, log } = harness(schema);
                const r = await flow.start('f', {});
                expect(r.error?.message).toBe('db down');
                const again = await resume(r.state);
                expect(again.error?.message).toBe('db down');
                fail = false;
                const r2 = await resume(again.state);
                expect(r2.finished).toBe(true);
                expect(log).toEqual(['end']);
            }
        });

        it('its answer does not reach another step when it is now false', async () => {
            for (const nested of [false, true]) {
                let fail = true;
                const guarded = {
                    id: 'guarded',
                    condition: (ctx: Ctx) => {
                        if (fail)
                            throw new StepRetriableError(new Error('down'));
                        return !!ctx.allowed;
                    },
                };
                const schema: TWorkflowSchema<Ctx> = nested
                    ? ['a', { steps: [guarded, 'next'] }, 'end']
                    : ['a', guarded, 'next', 'end'];
                const { flow, resume, log } = harness(schema);
                const r = await flow.start('f', {});
                fail = false;
                await resume(r.state, 'X');
                expect(log).toEqual(['next', 'end']);
                r.state.context.allowed = true;
                await resume(r.state, 'X');
                expect(log).toEqual(['guarded:X', 'next', 'end']);
            }
        });

        it('is still asked when a plain error left the state on it', async () => {
            let fail = true;
            const { flow, log } = harness(
                [
                    'ask',
                    {
                        id: 'guarded',
                        condition: () => {
                            if (fail) throw new Error('db down');
                            return false;
                        },
                    },
                    'end',
                ],
                { ask: (_ctx, input) => (input ? undefined : pause) },
            );
            const { state } = await flow.start('f', {});
            await expect(flow.resume(state, 'x')).rejects.toThrow('db down');
            fail = false;
            log.length = 0;
            const r = await flow.resume(state, undefined);
            expect(r.finished).toBe(true);
            expect(log).toEqual(['end']);
        });
    });

    describe('the enclosing `while`', () => {
        it('does not drop the last allowed answer, nor steps of the next group', async () => {
            const { flow, log, resume } = harness(
                [
                    { while: 'attempts < 1', steps: ['pre', 'ask'] },
                    { steps: ['x', 'y', 'z'] },
                ],
                {
                    ask: (ctx, input) => {
                        if (input !== undefined) return;
                        ctx.attempts++;
                        return pause;
                    },
                },
            );
            const r = await flow.start('f', { attempts: 0 });
            expect(r.state.indexes).toEqual([0, 1]);
            const r2 = await resume(r.state, '123');
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['ask:123', 'x', 'y', 'z']);
        });

        it('is asked again before the second pass after a resume', async () => {
            const { flow, evaluated, resume } = harness(
                [{ while: 'n < 2', steps: ['ask', 'inc'] }],
                {
                    ask: (_ctx, input) => (input ? undefined : pause),
                    inc: (ctx) => void ctx.n++,
                },
            );
            const r = await flow.start('f', { n: 0 });
            const r2 = await resume(r.state, 'x');
            expect(evaluated).toEqual(['n < 2 -> true']);
            const r3 = await resume(r2.state, 'x');
            expect(evaluated).toEqual(['n < 2 -> false']);
            expect(r3.finished).toBe(true);
        });

        it('is skipped once at every nesting depth', async () => {
            const { flow, log, evaluated, resume } = harness(
                [
                    {
                        while: 'outer < 1',
                        steps: [
                            'open',
                            {
                                condition: 'inner < 1',
                                while: 'inner < 1',
                                steps: ['pre', { steps: ['ask', 'post'] }],
                            },
                            'close',
                        ],
                    },
                    { steps: ['x', { steps: ['y'] }] },
                ],
                {
                    ask: (ctx, input) => {
                        if (input !== undefined) return;
                        ctx.outer++;
                        ctx.inner++;
                        return pause;
                    },
                },
            );
            const r = await flow.start('f', { outer: 0, inner: 0 });
            expect(r.state.indexes).toEqual([0, 1, 1, 0]);
            const r2 = await resume(r.state, 'A');
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['ask:A', 'post', 'close', 'x', 'y']);
            expect(evaluated).toEqual([
                'inner < 1 -> false',
                'outer < 1 -> false',
            ]);
        });

        it('`break` and `continue` after the paused step still apply', async () => {
            const make = (control: TWorkflowItem<Ctx>) =>
                harness(
                    [
                        { while: 'n < 3', steps: ['ask', control, 'tail'] },
                        { steps: ['x', 'y'] },
                    ],
                    {
                        ask: (ctx, input) => {
                            if (input === undefined) return pause;
                            ctx.n++;
                        },
                    },
                );
            const b = make({ break: 'n === 1' });
            let r = await b.flow.start('f', { n: 0 });
            r = await b.resume(r.state, 'A');
            expect(r.finished).toBe(true);
            expect(b.log).toEqual(['ask:A', 'x', 'y']);

            const c = make({ continue: 'n === 1' });
            r = await c.flow.start('f', { n: 0 });
            r = await c.resume(r.state, 'A');
            expect(r.finished).toBe(false);
            expect(c.log).toEqual(['ask:A', 'ask']);
            r = await c.resume(r.state, 'B');
            expect(c.log).toEqual(['ask:B', 'tail', 'ask']);
        });

        it('is still asked when its evaluation is what failed', async () => {
            let fail = false;
            const { flow, log, resume } = harness(
                [
                    {
                        while: (ctx) => {
                            if (fail) {
                                throw new StepRetriableError(new Error('down'));
                            }
                            return ctx.n < 1;
                        },
                        steps: ['inc'],
                    },
                    'end',
                ],
                {
                    inc: (ctx) => {
                        ctx.n++;
                        fail = true;
                    },
                },
            );
            const r = await flow.start('f', { n: 0 });
            expect(r.error?.message).toBe('down');
            fail = false;
            const r2 = await resume(r.state);
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['end']);
        });

        it('a retriable error in a loop retries the step, not the loop check', async () => {
            const { flow, log, evaluated, resume } = harness(
                [
                    { while: '!tried', steps: ['pre', 'call'] },
                    { steps: ['x', 'y'] },
                ],
                {
                    call: (ctx, input) => {
                        ctx.tried = true;
                        if (input !== 'go') {
                            throw new StepRetriableError(new Error('later'));
                        }
                    },
                },
            );
            const r = await flow.start('f', { tried: false });
            expect(r.error?.message).toBe('later');
            const r2 = await resume(r.state, 'go');
            expect(r2.finished).toBe(true);
            expect(log).toEqual(['call:go', 'x', 'y']);
            expect(evaluated).toEqual(['!tried -> false']);
        });
    });

    it('an index of a group that is not entered does not leak into the next one', async () => {
        const { flow, log } = harness(['a', { steps: ['x', 'y', 'z'] }]);
        // paused inside a group that the schema has since replaced by a step
        const r = await flow.resume(
            { schemaId: 'f', context: {}, indexes: [0, 2] },
            undefined,
        );
        expect(r.finished).toBe(true);
        expect(log).toEqual(['a', 'x', 'y', 'z']);
        expect(r.state.indexes).toEqual([]);
    });

    it('a `break` ends its enclosing `steps` list only', async () => {
        const { flow, log } = harness(
            [
                {
                    while: 'n < 2',
                    steps: [{ steps: ['a', { break: 'true' }, 'b'] }, 'inc'],
                },
            ],
            { inc: (ctx) => void ctx.n++ },
        );
        const r = await flow.start('f', { n: 0 });
        expect(r.finished).toBe(true);
        expect(log).toEqual(['a', 'inc', 'a', 'inc']);
    });

    // WHY: a step that returns without pausing while its loop condition stays
    // true held the process: one request, forever.
    it('a loop that never pauses fails after 10 000 rounds', async () => {
        let runs = 0;
        const flow = new Workflow<Ctx, unknown>([
            createStep<Ctx>('a', { handler: () => void runs++ }),
        ]);
        flow.register('f', [{ steps: ['a', { while: 'true', steps: ['a'] }] }]);
        await expect(flow.start('f', {})).rejects.toThrow(
            'The loop at [0, 1] of "f" ran 10000 rounds without a pause',
        );
        expect(runs).toBe(10_001);
    });

    it('`maxRounds` sets the limit; reaching it exactly is fine', async () => {
        const schema = (maxRounds: number) => [
            { while: 'n < 3', maxRounds, steps: ['inc'] },
        ];
        const inc = { inc: (ctx: Ctx) => void ctx.n++ };
        const ok = await harness(schema(3), inc).flow.start('f', { n: 0 });
        expect(ok.finished).toBe(true);
        await expect(
            harness(schema(2), inc).flow.start('f', { n: 0 }),
        ).rejects.toThrow('ran 2 rounds');
    });

    it('a pause starts the count anew', async () => {
        const { flow } = harness(
            [{ while: 'true', maxRounds: 2, steps: ['ask'] }],
            { ask: (_ctx, input) => (input ? undefined : pause) },
        );
        let r = await flow.start('f', {});
        for (let i = 0; i < 5; i++) {
            r = await flow.resume(r.state, 'yes');
            expect(r.inputRequired).toBe('code');
        }
    });
});
