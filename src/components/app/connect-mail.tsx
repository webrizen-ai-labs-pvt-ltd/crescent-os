import { saveMail } from "@/actions/settings";
import { mailQuestions } from "@/lib/questions";
import { ChatModal } from "./chat-form";

export const ConnectMail = ({ again }: { again?: boolean }) => (
    <ChatModal trigger={again ? "Change" : "Connect email"} color={again ? "secondary" : undefined} title="Connect email" action={saveMail} submit="Send a test and save"
        intro="I'll send you a test first. Nothing is saved unless it works." questions={mailQuestions} />
);
