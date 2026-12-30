"use client";

import { type FormEvent, type ReactNode, startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Edit02, Eye, EyeOff } from "@untitledui/icons";
import { Dialog, DialogTrigger, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button, type ButtonProps } from "@/components/base/buttons/button";
import { isDate } from "@/lib/dates";
import type { FormState } from "@/lib/form";
import type { Answers, Question } from "@/lib/questions";
import { cx } from "@/utils/cx";
import type { Action } from "./action-form";
import { CrescentMark } from "./logo";
import { useToast } from "./toast";

export type ChatProps = {
    action: Action;
    questions: Question[];
    /** What the button at the end says. */
    submit: string;
    /** First message. */
    intro: string;
    /** Sent along without being asked. */
    fixed?: Record<string, string>;
    /** Known answers. The chat then starts from an overview and only asks about what the person wants to change. */
    known?: Answers;
    onDone?: () => void;
    /** Hears every answer, for a preview beside the chat. */
    onAnswers?: (answers: Answers) => void;
    className?: string;
};

/** The company's own zone is always in the list, even when this browser calls it something else. */
const zones = (current: string) => [...new Set([current, "UTC", ...Intl.supportedValuesOf("timeZone")])].map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }));

const Bot = ({ children, alert }: { children: ReactNode; alert?: boolean }) => (
    <div className="flex max-w-[92%] items-end gap-2.5 duration-300 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full pill-glass"><CrescentMark className="size-4" /></span>
        <div role={alert ? "alert" : undefined} className={cx("min-w-0 rounded-[1.35rem] rounded-bl-md px-4 py-2.5 text-md", alert ? "bg-error-primary font-medium text-error-primary" : "pill-glass text-primary")}>{children}</div>
    </div>
);

/** A form as a conversation: one question at a time, and every answer can be tapped to change it. */
export function ChatForm({ action, questions, submit, intro, fixed = {}, known, onDone, onAnswers, className }: ChatProps) {
    const toast = useToast();
    const [answers, setAnswers] = useState<Answers>(known ?? {});
    const [changing, setChanging] = useState<string>();
    const end = useRef<HTMLDivElement>(null);
    const shown = questions.filter(({ unless, when }) => (!unless || answers[unless.name] !== unless.is) && (!when || answers[when.name] === when.is));
    const next = shown.find(({ name }) => name === changing) ?? shown.find(({ name }) => answers[name] === undefined);

    const [state, send, pending] = useActionState(async (previous: FormState, data: FormData) => {
        const result = await action(previous, data);
        if (result?.ok) {
            toast(result.ok);
            onDone?.();
        }
        return result ?? {};
    }, {});
    const [seen, setSeen] = useState<FormState>();
    const problem = state !== seen && !pending ? state.error : undefined;

    // Keep the newest message in view, but leave the page alone when it first opens.
    const count = Object.keys(answers).length;
    const first = useRef(true);
    useEffect(() => {
        if (first.current) first.current = false;
        else end.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, [count, changing, problem]);

    const fill = (text: string) => text.replace(/\{(\w+)\}/g, (_, name) => String(answers[name] ?? ""));
    const say = (question: Question, value: string | string[]) => {
        if (question.type === "password") return "•".repeat(Math.min(String(value).length, 12));
        const label = (one: string) => question.options?.find((option) => option.value === one)?.label;
        if (Array.isArray(value)) return value.map((one) => label(one) ?? one).join(", ");
        if (question.type === "yesno") return value === "on" ? "Yes" : "No";
        if (question.type === "date" && value) return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${value}T00:00:00Z`));
        if (question.type === "timezone") return value.replaceAll("_", " ");
        return label(value) ?? (value || "Not added");
    };
    const answer = (question: Question, value: string | string[]) => {
        setSeen(state);
        const all = { ...answers, [question.name]: value };
        setAnswers(all);
        onAnswers?.(all);
        setChanging(undefined);
    };
    const submitAll = () => {
        const data = new FormData();
        for (const [name, value] of Object.entries(fixed)) data.append(name, value);
        for (const { name, type } of shown) {
            const value = answers[name];
            if (value === undefined || (type === "yesno" && value !== "on")) continue;
            for (const one of [value].flat()) data.append(name, one);
        }
        startTransition(() => send(data));
    };

    return (
        <div className={cx("flex min-h-0 flex-col", className)}>
            <div role="log" aria-label="Conversation" className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 scrollbar-hide">
                <Bot>{intro}</Bot>
                {known ? (
                    <ul className="ml-10.5 divide-y divide-secondary overflow-hidden rounded-3xl well">
                        {shown.map((question) => (
                            <li key={question.name}>
                                <button type="button" onClick={() => setChanging(question.name)} className="flex w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left text-sm outline-focus-ring transition hover:bg-secondary_hover focus-visible:outline-2 focus-visible:-outline-offset-2">
                                    <span className="min-w-0 flex-1"><span className="block text-tertiary">{question.label}</span><span className="block font-medium break-words whitespace-pre-line text-primary">{answers[question.name] === undefined ? "Not added" : say(question, answers[question.name])}</span></span>
                                    <Edit02 className="size-4 shrink-0 text-fg-quaternary" aria-hidden="true" /><span className="sr-only">Change</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                ) : shown.filter(({ name }) => answers[name] !== undefined).map((question) => (
                    <div key={question.name} className="contents">
                        <Bot>{fill(question.ask)}</Bot>
                        <button type="button" onClick={() => setChanging(question.name)} title="Change this answer"
                            className="max-w-[85%] cursor-pointer self-end rounded-[1.35rem] rounded-br-md pill-ink px-4 py-2.5 text-left text-md break-words whitespace-pre-line outline-offset-2 outline-focus-ring transition duration-300 animate-in fade-in slide-in-from-bottom-2 hover:brightness-125 focus-visible:outline-2 motion-reduce:animate-none dark:hover:brightness-95">
                            {say(question, answers[question.name])}<span className="sr-only">. Change this answer</span>
                        </button>
                    </div>
                ))}
                {problem && <Bot alert>{problem}</Bot>}
                {next && <Bot key={next.name}><span id="chat-question">{fill(next.ask)}</span>{next.hint && <span className="mt-0.5 block text-sm text-tertiary">{fill(next.hint)}</span>}</Bot>}
                {!next && !known && !problem && <Bot>That's everything. Tap any answer to change it.</Bot>}
                <div ref={end} />
            </div>
            <div className="pt-4">
                {next
                    ? <Composer key={next.name} question={next} value={answers[next.name] ?? (next.copy ? answers[next.copy] : undefined) ?? next.start} onAnswer={(value) => answer(next, value)} onCancel={changing ? () => setChanging(undefined) : undefined} autoFocus={!first.current || changing !== undefined} />
                    : <Button size="xl" className="w-full" onPress={submitAll} isLoading={pending} showTextWhileLoading>{submit}</Button>}
            </div>
        </div>
    );
}

const chip = "cursor-pointer rounded-full px-4.5 py-2.5 text-md font-medium outline-offset-2 outline-focus-ring transition active:scale-97 focus-visible:outline-2";

function Composer({ question, value, onAnswer, onCancel, autoFocus }: { question: Question; value?: string | string[]; onAnswer: (value: string | string[]) => void; onCancel?: () => void; autoFocus: boolean }) {
    const { name, type = "text", options = [], optional } = question;
    const [picked, setPicked] = useState<string[]>(Array.isArray(value) ? value : []);
    const [error, setError] = useState<string>();
    const [reveal, setReveal] = useState(false);
    const [find, setFind] = useState("");
    const box = useRef<HTMLDivElement>(null);
    const list = useMemo(() => (type === "timezone" ? zones(typeof value === "string" && value ? value : Intl.DateTimeFormat().resolvedOptions().timeZone) : options), [type, options, value]);
    useEffect(() => {
        if (autoFocus) box.current?.querySelector<HTMLElement>("[data-first]")?.focus();
    }, [autoFocus]);
    const cancel = onCancel && <Button size="sm" color="tertiary" onPress={onCancel}>Keep it as it is</Button>;

    if (type === "yesno" || (type === "choice" && list.length <= 6)) {
        const choices = type === "yesno" ? [{ value: "on", label: "Yes" }, { value: "", label: "No" }] : list;
        return (
            <div ref={box} role="group" aria-labelledby="chat-question" data-question={name} className="flex flex-wrap items-center gap-2">
                {choices.map((option, index) => <button key={option.value} type="button" data-first={index === 0 || undefined} data-value={option.value} onClick={() => onAnswer(option.value)} className={cx(chip, "pill-glass text-primary hover:brightness-103")}>{option.label}</button>)}
                {cancel}
            </div>
        );
    }
    if (type === "many") {
        // Picked ones come first, so they stay in view in a long list.
        const matching = list.filter(({ label }) => label.toLowerCase().includes(find.trim().toLowerCase()));
        const found = list.length > 12 ? [...matching.filter(({ value: one }) => picked.includes(one)), ...matching.filter(({ value: one }) => !picked.includes(one))].slice(0, 60) : list;
        return (
            <div ref={box} role="group" aria-labelledby="chat-question" data-question={name} className="flex flex-wrap items-center gap-2">
                {list.length > 12 && <input type="search" data-first aria-label="Find in the list" placeholder="Find someone" value={find} onChange={(event) => setFind(event.target.value)} className="w-full rounded-full well px-5 py-2.5 text-md text-primary outline-focus-ring placeholder:text-placeholder focus-visible:outline-2" />}
                <div className="flex max-h-44 w-full flex-wrap gap-2 overflow-y-auto p-1">
                {found.map((option, index) => {
                    const on = picked.includes(option.value);
                    return <button key={option.value} type="button" data-first={index === 0 || undefined} aria-pressed={on} onClick={() => {
                        setPicked(on ? picked.filter((one) => one !== option.value) : [...picked, option.value]);
                        if (find) {
                            setFind(""); // ready for the next name
                            box.current?.querySelector<HTMLElement>("input")?.focus();
                        }
                    }} className={cx(chip, on ? "pill-ink" : "pill-glass text-primary")}>{option.label}</button>;
                })}
                {!found.length && <p className="px-3 py-2 text-sm text-tertiary">Nobody matches.</p>}
                </div>
                <Button size="md" isDisabled={!picked.length} onPress={() => onAnswer(picked)}>{list.length > 12 && picked.length ? `Continue with ${picked.length}` : "Continue"}</Button>{cancel}
            </div>
        );
    }

    const reply = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const field = event.currentTarget.elements.namedItem(name) as HTMLInputElement;
        field.setCustomValidity("");
        const text = field.value.trim();
        if (!text && !optional) return setError(type === "choice" ? "Choose one to go on." : "I need an answer to this one.");
        if (!field.checkValidity()) return setError(type === "email" ? "That doesn't look like an email address." : field.validationMessage);
        if (type === "date" && text && !isDate(text)) return setError("Check the year of that date.");
        onAnswer(text);
    };
    const common = {
        name, id: `chat-${name}`, "data-first": true, "aria-labelledby": "chat-question", "aria-invalid": Boolean(error), "aria-describedby": error ? "chat-error" : undefined,
        className: "min-w-0 flex-1 bg-transparent py-3.5 pl-5 text-md text-primary outline-hidden placeholder:text-placeholder",
    };
    const single = typeof value === "string" ? value : "";
    return (
        <div ref={box} className="flex flex-col gap-2" data-question={name}>
            <form noValidate onSubmit={reply} className="flex items-end gap-2 rounded-[1.75rem] well pr-1.5 outline-focus-ring focus-within:outline-2">
                {type === "textarea" ? <textarea {...common} rows={3} maxLength={question.max ?? 500} defaultValue={single} placeholder={question.placeholder} />
                    : type === "choice" || type === "timezone" ? (
                        <select {...common} defaultValue={single || (type === "timezone" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "")} className={cx(common.className, "cursor-pointer [&>option]:bg-primary")}>
                            {type === "choice" && !list.some((option) => option.value === "") && <option value="">Choose</option>}
                            {list.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    ) : <input {...common} type={reveal ? "text" : type} list={question.suggest?.length ? `suggest-${name}` : undefined} maxLength={type === "date" || type === "time" || type === "number" ? undefined : (question.max ?? 120)} step={type === "number" ? "any" : undefined} defaultValue={single} placeholder={question.placeholder} autoComplete={question.autoComplete ?? "off"} />}
                {type === "password" && <button type="button" onClick={() => setReveal(!reveal)} aria-label={reveal ? "Hide what I typed" : "Show what I typed"} className="flex size-10 shrink-0 cursor-pointer items-center justify-center self-center rounded-full text-fg-quaternary outline-focus-ring focus-visible:outline-2">{reveal ? <EyeOff className="size-5" /> : <Eye className="size-5" />}</button>}
                {question.suggest && question.suggest.length > 0 && <datalist id={`suggest-${name}`}>{question.suggest.map((one) => <option key={one} value={one} />)}</datalist>}
                <button type="submit" aria-label="Send answer" className="my-1.5 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full pill-ink outline-offset-2 outline-focus-ring transition active:scale-95 focus-visible:outline-2"><ArrowUp className="size-5" aria-hidden="true" /></button>
            </form>
            {error && <p id="chat-error" role="alert" className="px-5 text-sm font-medium text-error-primary">{error}</p>}
            {(optional || cancel) && <div className="flex gap-1">{optional && <Button size="sm" color="tertiary" onPress={() => onAnswer("")}>{single ? "Clear it" : "Skip"}</Button>}{cancel}</div>}
        </div>
    );
}

/** The same conversation in a dialog. */
export function ChatModal({ trigger, title, color, size = "sm", ...chat }: Omit<ChatProps, "onDone" | "onAnswers" | "className"> & Pick<ButtonProps, "color" | "size"> & { trigger: ReactNode; title: string }) {
    const [open, setOpen] = useState(false);
    return (
        <DialogTrigger isOpen={open} onOpenChange={setOpen}>
            <Button size={size} color={color}>{trigger}</Button>
            <ModalOverlay isDismissable>
                <Modal className="max-w-135">
                    <Dialog aria-label={title} className="flex h-[min(42rem,calc(100dvh-4rem))] flex-col p-5 sm:p-6">
                        <div className="mb-4 flex items-center justify-between gap-3">
                            <h2 className="text-xl font-semibold tracking-tight text-primary">{title}</h2>
                            <Button size="sm" color="tertiary" onPress={() => setOpen(false)}>Close</Button>
                        </div>
                        <ChatForm {...chat} onDone={() => setOpen(false)} className="flex-1" />
                    </Dialog>
                </Modal>
            </ModalOverlay>
        </DialogTrigger>
    );
}
