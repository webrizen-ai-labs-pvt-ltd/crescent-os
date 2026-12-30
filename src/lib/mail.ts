import "server-only";
import { emailLogo } from "@/brand/email-logo";
import nodemailer, { type Transporter } from "nodemailer";

export const mailConfigured = () => Boolean(process.env.SMTP_HOST);

let transport: Transporter | undefined;

function getTransport() {
    const port = Number(process.env.SMTP_PORT || 587);
    return (transport ??= nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
    }));
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type Mail = {
    to: string;
    /** More people, who don't see each other's addresses. */
    bcc?: string[];
    subject: string;
    lines: string[];
    action?: { label: string; url: string };
    footnote?: string;
};

/** Sends one email. Without SMTP settings it prints the email to the server log. */
export async function sendMail({ to, bcc, subject, lines, action, footnote }: Mail) {
    const text = [...lines, action && `${action.label}: ${action.url}`, footnote].filter(Boolean).join("\n\n");
    if (!mailConfigured()) {
        console.log(`\n[email not sent: SMTP_HOST is empty]\nTo: ${[to, ...(bcc ?? [])].join(", ")}\nSubject: ${subject}\n\n${text}\n`);
        return;
    }
    const p = (body: string, style = "") => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;${style}">${escape(body)}</p>`;
    const html = `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#414651">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<img src="cid:logo" alt="Crescent OS" height="28" style="display:block;height:28px;margin:0 0 32px">
<h1 style="margin:0 0 24px;font-size:20px;line-height:30px;color:#181d27">${escape(subject)}</h1>
${lines.map((line) => p(line)).join("\n")}
${action ? `<p style="margin:24px 0"><a href="${escape(action.url)}" style="display:inline-block;background:#0a0a0b;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 18px;border-radius:8px">${escape(action.label)}</a></p>` : ""}
${footnote ? p(footnote, "font-size:14px;line-height:20px;color:#717680") : ""}
</div></body></html>`;
    await getTransport().sendMail({
        from: process.env.MAIL_FROM, to, bcc, subject: subject.replace(/[\r\n]+/g, " "), text, html,
        attachments: [{ filename: "crescent-os.png", content: emailLogo, encoding: "base64", cid: "logo", contentDisposition: "inline" }],
    });
}

/** For notifications: a mail problem must not undo the action that triggered it. */
export async function sendMailQuietly(mail: Mail) {
    try {
        await sendMail(mail);
    } catch (error) {
        console.error(`Could not send "${mail.subject}":`, error instanceof Error ? error.message : error);
    }
}
