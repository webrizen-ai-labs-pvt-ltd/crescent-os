import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { setUpCompany } from "@/actions/access";
import { ChatForm } from "@/components/app/chat-form";
import { setupQuestions } from "@/lib/questions";
import { findCompany } from "@/lib/session";

export const metadata: Metadata = { title: "Set up" };

export default async function SetupPage() {
    if (await findCompany()) redirect("/login");
    return (
        <div className="flex h-[min(38rem,calc(100dvh-20rem))] min-h-90 flex-col gap-6">
            <h1 className="text-display-md font-semibold text-primary">Set up your company</h1>
            <ChatForm className="flex-1" action={setUpCompany} questions={setupQuestions} submit="Create company" intro="Hi! A few quick questions and your company is ready. You'll be the first admin." />
        </div>
    );
}
