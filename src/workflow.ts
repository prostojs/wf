import {
    TFlowOutput,
    TFlowState,
    TFlowSpyData,
    TWorkflowItem,
    TWorkflowSchema,
    TWorkflowStepConditionFn,
    StepRetriableError,
    TSubWorkflowSchemaObj,
    TWorkflowStepSchemaObj,
    TWorkflowControl,
} from './types';
import { Step } from './step';
import { FtringsPool } from '@prostojs/ftring';
import { TWorkflowSpy } from './spy';

/** Rounds a `while` loop may take without a pause; see `TSubWorkflowSchemaObj.maxRounds`. */
const MAX_LOOP_ROUNDS = 10_000;

interface TFlowMutable<T, IR> {
    state: TFlowState<T>;
    finished: boolean;
    stepId: string;
    inputRequired?: IR;
    interrupt?: boolean;
    break?: boolean;
    error?: Error;
    expires?: number;
    errorList?: unknown;
}

function toFlowOutput<T, IR>(
    result: TFlowMutable<T, IR>,
    resumeFn?: (input: unknown) => Promise<TFlowOutput<T, unknown, IR>>,
): TFlowOutput<T, unknown, IR> {
    if (result.finished) {
        return { finished: true, state: result.state, stepId: result.stepId };
    }
    if (result.error) {
        return {
            finished: false,
            state: result.state,
            stepId: result.stepId,
            error: result.error,
            retry: resumeFn!,
            inputRequired: result.inputRequired,
            expires: result.expires,
            errorList: result.errorList,
        };
    }
    return {
        finished: false,
        state: result.state,
        stepId: result.stepId,
        inputRequired: result.inputRequired!,
        resume: resumeFn!,
        expires: result.expires,
        errorList: result.errorList,
    };
}

/**
 * Workflow container
 *
 * @example
 * const steps = [
 *     createStep('add', {
 *         input: 'number',
 *         handler: 'ctx.result += input',
 *     }),
 *     createStep('mul', {
 *         input: 'number',
 *         handler: 'ctx.result *= input',
 *     }),
 *     createStep('div', {
 *         input: 'number',
 *         handler: 'ctx.result = ctx.result / input',
 *     }),
 *     createStep('error', {
 *         handler: 'ctx.result < 0 ? new StepRetriableError(new Error("test error")) : undefined',
 *     }),
 * ]
 * const flow = new Workflow<{ result: number }>(steps)
 * flow.register('add-mul-div', [
 *     'add', 'mul', 'div',
 * ])
 * const result = await flow.start('add-mul-div', { result: 1 })
 */
export class Workflow<T, IR> {
    protected mappedSteps: Record<string, Step<T, any, IR>> = {};

    protected schemas: Record<string, TWorkflowSchema<T>> = {};

    protected schemaPrefix: Record<string, string> = {};

    protected spies: TWorkflowSpy<T, any, IR>[] = [];

    protected fnPool = new FtringsPool<Promise<boolean>, unknown>();

    constructor(steps: Step<T, any, IR>[]) {
        for (const step of steps) {
            if (this.mappedSteps[step.id]) {
                throw new Error(`Duplicate step id "${step.id}"`);
            }
            this.mappedSteps[step.id] = step;
        }
    }

    protected resolveStep(stepId: string) {
        return this.mappedSteps[stepId];
    }

    public attachSpy<I = any>(fn: TWorkflowSpy<T, I, IR>) {
        this.spies.push(fn);
        return () => this.detachSpy(fn);
    }

    public detachSpy<I = any>(fn: TWorkflowSpy<T, I, IR>) {
        this.spies = this.spies.filter((spy) => spy !== fn);
    }

    public addStep<I>(step: Step<T, I, IR>) {
        if (this.mappedSteps[step.id]) {
            throw new Error(`Duplicate step id "${step.id}"`);
        }
        this.mappedSteps[step.id] = step;
    }

    protected emit(
        spy: TWorkflowSpy<T, any, IR> | undefined,
        event: string,
        eventOutput:
            | string
            | undefined
            | { fn: string | TWorkflowStepConditionFn<T>; result: boolean },
        flowOutput: TFlowSpyData<T, IR>,
        ms?: number,
    ) {
        if (!spy && this.spies.length === 0) return;
        callSpy(spy);
        for (const s of this.spies) {
            callSpy(s);
        }
        function callSpy(fn: TWorkflowSpy<T, any, IR> | undefined) {
            if (fn) {
                try {
                    fn(event, eventOutput, flowOutput, ms);
                } catch (e) {
                    console.error(
                        (e as Error).message ||
                            'Workflow spy uncaught exception.',
                        (e as Error).stack,
                    );
                }
            }
        }
    }

    /**
     * Validate that schema refers only to existing step IDs
     * @param schemaId
     * @param item
     */
    protected validateSchema(
        schemaId: string,
        item: TWorkflowItem<T>,
        prefix?: string,
    ) {
        const { stepId, steps } = this.normalizeWorkflowItem(item, prefix);
        if (typeof stepId === 'string') {
            if (!this.resolveStep(stepId)) error(stepId);
        } else if (steps) {
            for (const step of steps) {
                this.validateSchema(schemaId, step, prefix);
            }
        }
        function error(id: string) {
            throw new Error(
                `Workflow schema "${schemaId}" refers to an unknown step id "${id}".`,
            );
        }
    }

    /**
     * Register flow (sequence of steps) under ID
     * @param id
     * @param schema
     * @param prefix adds to steps that not starting from '/'
     */
    register(id: string, schema: TWorkflowSchema<T>, prefix?: string) {
        if (!this.schemas[id]) {
            for (const step of schema) {
                this.validateSchema(id, step, prefix);
            }
            this.schemas[id] = schema;
            if (prefix) {
                this.schemaPrefix[id] = prefix;
            }
        } else {
            throw new Error(
                `Workflow schema with id "${id}" already registered.`,
            );
        }
    }

    /**
     * Start flow by ID
     * @param schemaId
     * @param initialContext initial context
     * @param input initial input (for the first step if required)
     * @returns
     */
    async start<I>(
        schemaId: string,
        initialContext: T,
        input?: I,
        spy?: TWorkflowSpy<T, I, IR>,
    ): Promise<TFlowOutput<T, I, IR>> {
        const schema = this.schemas[schemaId];
        if (!schema) {
            throw new Error(`Workflow schema id "${schemaId}" does not exist.`);
        }
        const result = await this.loopInto('workflow', {
            schemaId,
            context: initialContext,
            schema,
            input,
            spy,
        });
        return this.convertToOutput(result, spy) as TFlowOutput<T, I, IR>;
    }

    protected async callConditionFn(
        spy: TWorkflowSpy<T, any, IR> | undefined,
        event: string,
        fn: string | TWorkflowStepConditionFn<T>,
        result: TFlowMutable<T, IR>,
    ): Promise<boolean> {
        let conditionResult = false;
        const now = Date.now();
        if (typeof fn === 'string') {
            conditionResult = await this.fnPool.call(fn, result.state.context);
        } else {
            conditionResult = await fn(result.state.context);
        }
        this.emit(
            spy,
            event,
            { fn, result: conditionResult },
            result,
            Date.now() - now,
        );
        return conditionResult;
    }

    protected async loopInto<I>(
        event: string,
        opts: {
            schemaId: string;
            schema: TWorkflowSchema<T>;
            context: T;
            input?: I;
            indexes?: number[];
            level?: number;
            spy?: TWorkflowSpy<T, I, IR>;
        },
    ): Promise<TFlowMutable<T, IR>> {
        const prefix = this.schemaPrefix[opts.schemaId];
        const schema = opts.schema;
        const level = opts.level || 0;
        const indexes = (opts.indexes = opts.indexes || []);
        const saved = indexes[level] ?? 0;
        // A negated index marks an item whose condition failed to evaluate:
        // the item was never entered, so a resume must ask the condition.
        const startIndex = saved < 0 ? ~saved : saved;
        // A resume re-enters the paused item: its condition already passed.
        let skipCondition = indexes.length > level && saved >= 0;
        let askingCondition = false;
        indexes[level] = startIndex;
        let input = opts.input;
        let result: TFlowMutable<T, IR> = {
            state: { schemaId: opts.schemaId, context: opts.context, indexes },
            finished: false,
            stepId: '',
        };
        this.emit(
            opts.spy,
            event + '-start',
            event === 'subflow' ? '' : opts.schemaId,
            result,
        );
        try {
            for (let i = startIndex; i < schema.length; i++) {
                // deeper indexes belong to the re-entered item only
                if (i > startIndex) indexes.length = level + 1;
                indexes[level] = i;
                const item = this.normalizeWorkflowItem(schema[i], prefix);
                if (item.continueFn) {
                    if (
                        await this.callConditionFn(
                            opts.spy,
                            'eval-continue-fn',
                            item.continueFn,
                            result,
                        )
                    ) {
                        result.break = false;
                        break;
                    }
                }
                if (item.breakFn) {
                    if (
                        await this.callConditionFn(
                            opts.spy,
                            'eval-break-fn',
                            item.breakFn,
                            result,
                        )
                    ) {
                        result.break = true;
                        break;
                    }
                }
                if (!skipCondition && item.conditionFn) {
                    askingCondition = true;
                    const passed = await this.callConditionFn(
                        opts.spy,
                        'eval-condition-fn',
                        item.conditionFn,
                        result,
                    );
                    askingCondition = false;
                    if (!passed) {
                        // a resumed answer was meant for this item only
                        if (saved < 0) input = undefined;
                        continue;
                    }
                }
                skipCondition = false;
                if (typeof item.stepId === 'string') {
                    result.stepId = item.stepId;
                    const step = this.resolveStep(item.stepId);
                    if (!step) {
                        throw new Error(`Step "${item.stepId}" not found.`);
                    }
                    let mergedInput = input;
                    if (typeof item.input !== 'undefined') {
                        if (typeof input === 'undefined') {
                            mergedInput = item.input as I;
                        } else if (
                            typeof item.input === 'object' &&
                            typeof input === 'object'
                        ) {
                            mergedInput = { ...item.input, ...input } as I;
                        }
                    }
                    const now = Date.now();
                    const stepResult = await step.handle(
                        result.state.context,
                        mergedInput,
                    );
                    const ms = Date.now() - now;
                    if (stepResult && stepResult.inputRequired) {
                        result.interrupt = true;
                        result.inputRequired = stepResult.inputRequired;
                        result.expires = stepResult.expires;
                        result.errorList = stepResult.errorList;
                        this.emit(opts.spy, 'step', item.stepId, result, ms);
                        break;
                    }
                    // String handlers (ftring expressions) return StepRetriableError as a value.
                    // Function handlers throw it — caught below.
                    if (
                        stepResult &&
                        stepResult instanceof StepRetriableError
                    ) {
                        retriableError(stepResult);
                        this.emit(opts.spy, 'step', item.stepId, result, ms);
                        break;
                    }
                    this.emit(opts.spy, 'step', item.stepId, result, ms);
                } else if (item.steps) {
                    // the paused iteration was already allowed by `while`
                    let reentering = indexes.length > level + 1;
                    const maxRounds = item.maxRounds ?? MAX_LOOP_ROUNDS;
                    for (let round = 1; ; round++) {
                        if (item.whileFn && !reentering) {
                            if (
                                !(await this.callConditionFn(
                                    opts.spy,
                                    'eval-while-cond',
                                    item.whileFn,
                                    result,
                                ))
                            )
                                break;
                        }
                        reentering = false;
                        // a loop that neither pauses nor ends would spin forever
                        if (round > maxRounds) {
                            throw new Error(
                                `The loop at [${indexes.slice(0, level + 1).join(', ')}] of "${opts.schemaId}" ran ${maxRounds} rounds without a pause. Raise its "maxRounds" if it needs more.`,
                            );
                        }
                        result = await this.loopInto('subflow', {
                            schemaId: opts.schemaId,
                            schema: item.steps,
                            context: result.state.context,
                            indexes,
                            input,
                            level: level + 1,
                            spy: opts.spy,
                        });
                        input = undefined; // delivered: not for the next iteration
                        if (!item.whileFn || result.break || result.interrupt)
                            break;
                    }
                    result.break = false;
                    if (result.interrupt) break;
                }
                input = undefined;
            }
        } catch (e) {
            if (askingCondition) indexes[level] = ~indexes[level];
            // Function handlers throw StepRetriableError; string handlers return it (handled above).
            if (e instanceof StepRetriableError) {
                retriableError(e as StepRetriableError<IR>);
            } else {
                this.emit(
                    opts.spy,
                    'error',
                    (e as Error).message || '',
                    result,
                );
                throw e;
            }
        }
        function retriableError(e: StepRetriableError<IR>) {
            result.interrupt = true;
            result.error = e.originalError;
            result.inputRequired = e.inputRequired;
            result.errorList = e.errorList;
            result.expires = e.expires;
        }
        if (result.interrupt) {
            this.emit(
                opts.spy,
                event + '-interrupt',
                event === 'subflow' ? '' : opts.schemaId,
                result,
            );
            return result;
        }
        if (level === 0) {
            result.finished = true;
        }
        this.emit(
            opts.spy,
            event + '-end',
            event === 'subflow' ? '' : opts.schemaId,
            result,
        );
        indexes.length = level;
        return result;
    }

    protected prefixStepId(id: string, prefix?: string) {
        if (!id) return id;
        return prefix && id[0] !== '/' ? [prefix, id].join('/') : id;
    }

    protected getItemStepId(
        item: TWorkflowItem<T>,
        prefix?: string,
    ): string | undefined {
        return this.prefixStepId(
            typeof item === 'string'
                ? item
                : (item as TWorkflowStepSchemaObj<T, any>).id,
            prefix,
        );
    }

    protected normalizeWorkflowItem(
        item: TWorkflowItem<T>,
        prefix?: string,
    ): {
        stepId?: string;
        input?: unknown;
        steps?: TWorkflowSchema<T>;
        conditionFn?: string | TWorkflowStepConditionFn<T>;
        continueFn?: string | TWorkflowStepConditionFn<T>;
        breakFn?: string | TWorkflowStepConditionFn<T>;
        whileFn?: string | TWorkflowStepConditionFn<T>;
        maxRounds?: number;
    } {
        const stepId = this.getItemStepId(item, prefix);
        const input =
            typeof item === 'object'
                ? (item as TWorkflowStepSchemaObj<T, any>).input
                : undefined;
        const conditionFn = (typeof item === 'object' &&
            (item as TWorkflowStepSchemaObj<T, any>).condition) as string;
        const continueFn = (typeof item === 'object' &&
            (item as TWorkflowControl<T>).continue) as string;
        const breakFn = (typeof item === 'object' &&
            (item as TWorkflowControl<T>).break) as string;
        const whileFn = (typeof item === 'object' &&
            (item as TSubWorkflowSchemaObj<T>).while) as string;
        const steps = (typeof item === 'object' &&
            (item as TSubWorkflowSchemaObj<T>).steps) as TWorkflowSchema<T>;
        return {
            stepId,
            conditionFn,
            steps,
            continueFn,
            breakFn,
            input,
            whileFn,
            maxRounds: (item as TSubWorkflowSchemaObj<T>).maxRounds,
        };
    }

    protected convertToOutput(
        result: TFlowMutable<T, IR>,
        spy?: TWorkflowSpy<T, any, IR>,
    ): TFlowOutput<T, unknown, IR> {
        const resumeFn = (input: unknown) =>
            this.resume(result.state, input, spy);
        return toFlowOutput(result, resumeFn);
    }

    protected resumeLoop<I>(
        state: TFlowState<T>,
        input: I,
        spy?: TWorkflowSpy<T, I, IR>,
    ): Promise<TFlowMutable<T, IR>> {
        const schema = this.schemas[state.schemaId];
        if (!schema) {
            throw new Error(
                `Workflow schema id "${state.schemaId}" does not exist.`,
            );
        }
        return this.loopInto('resume', {
            schemaId: state.schemaId,
            context: state.context,
            indexes: state.indexes,
            schema,
            input,
            spy,
        });
    }

    /**
     * Resume (re-try) interrupted flow
     * @param state workflow state from a previous TFlowOutput
     * @param input input for the interrupted step
     * @returns
     */
    async resume<I>(
        state: TFlowState<T>,
        input: I,
        spy?: TWorkflowSpy<T, I, IR>,
    ): Promise<TFlowOutput<T, unknown, IR>> {
        const result = await this.resumeLoop(state, input, spy);
        return this.convertToOutput(result, spy);
    }
}
