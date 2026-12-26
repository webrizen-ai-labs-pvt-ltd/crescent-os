"use client";

import { useState } from "react";
import type { Answers, Question } from "@/lib/questions";
import { cx } from "@/utils/cx";
import type { Action } from "./action-form";
import { ChatForm } from "./chat-form";
import { Face } from "./face";
import { LiveLight } from "./live-light";
import { CrescentLogo } from "./logo";

/** Adding someone, while their badge prints beside the conversation. */
export function HireChat({ action, questions, companyName }: { action: Action; questions: Question[]; companyName: string }) {
    const [answers, setAnswers] = useState<Answers>({});
    const text = (name: string) => String(answers[name] ?? "");
    const label = (name: string) => questions.find((question) => question.name === name)?.options?.find((option) => option.value && option.value === answers[name])?.label;
    const [first, last] = [text("firstName"), text("lastName")];
    const line = (value: string | undefined, blank: string, look: string) => (value ? <span className={cx("block truncate", look)}>{value}</span> : <span className={cx("block h-3 rounded-full bg-neutral-950/10 dark:bg-white/15", blank)} />);
    return (
        <div className="grid gap-7 lg:h-[calc(100dvh-15.5rem)] lg:min-h-130 lg:grid-cols-[1.25fr_1fr]">
            <section className="flex h-[min(44rem,calc(100dvh-10rem))] min-h-110 flex-col pane p-5 sm:p-8 lg:h-full lg:min-h-0">
                <ChatForm className="flex-1" action={action} questions={questions} submit="Add person" intro="Let's add someone to the team." onAnswers={setAnswers} />
            </section>
            <div aria-hidden="true" className="relative flex items-center justify-center overflow-hidden rounded-[1.75rem] max-lg:hidden">
                <LiveLight art="iris" className="absolute inset-0" />
                <div className="relative flex w-72 flex-col items-center rounded-[2rem] bg-linear-to-b from-white/85 to-white/60 px-7 pt-6 pb-8 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/.9),0_40px_60px_-24px_rgb(15_12_40/.75)] backdrop-blur-xl dark:from-black/65 dark:to-black/45 dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/.2),0_40px_60px_-24px_#000]">
                    <span className="h-3 w-16 rounded-full bg-neutral-950/70 shadow-[inset_0_2px_3px_#000]" />
                    <CrescentLogo className="mt-6 h-5" />
                    <span className="mt-8 [&>span]:size-28 [&>span]:text-display-sm">{first ? <Face person={{ firstName: first, lastName: last }} size="xl" /> : <span className="block rounded-full bg-neutral-950/10 dark:bg-white/15" />}</span>
                    <span className="mt-6 flex w-full flex-col items-center gap-2">
                        {line(`${first} ${last}`.trim(), "w-36", "max-w-full text-xl font-semibold tracking-tight text-primary")}
                        {line(text("jobTitle"), "w-24", "max-w-full text-md text-secondary")}
                    </span>
                    <span className="mt-6 rule-fade w-full" />
                    <span className="mt-5 flex w-full flex-col gap-1 text-sm text-secondary"><span className="font-medium text-primary">{companyName}</span>{label("departmentId")}</span>
                </div>
            </div>
        </div>
    );
}
