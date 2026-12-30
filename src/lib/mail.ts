import "server-only";
import { eq } from "drizzle-orm";
import { emailLogo } from "@/brand/email-logo";
import nodemailer, { type Transporter } from "nodemailer";
import { db } from "@/db";
import { company, mailSettings } from "@/db/schema";
import { unlock } from "./secret";

/** `strict` refuses to send a password over an open connection. */
export type MailServer = { strict?: boolean; host: string; port: number; username: string | null; password: string | null; from: string | { name: string; address: string } };

/** Where the email settings come from. "locked" means the setup code changed, so the saved password can't be read any more. */
export async function findMail(): Promise<{ source: "server" | "app"; server: MailServer } | { source: "none" | "locked"; server: null }> {
    const { SMTP_HOST: host, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM } = process.env;
    if (host === "log") return { source: "none", server: null };
    if (host) return { source: "server", server: { host, port: Number(SMTP_PORT || 587), username: SMTP_USER || null, password: SMTP_PASSWORD || null, from: MAIL_FROM! } };
    const [saved] = await db.select({ mail: mailSettings, name: company.name }).from(mailSettings).innerJoin(company, eq(company.id, mailSettings.id));
    if (!saved) return { source: "none", server: null };
    const { mail, name } = saved;
    const password = mail.password && unlock(mail.password);
    if (mail.password && password === null) return { source: "locked", server: null };
    return { source: "app", server: { strict: true, host: mail.host, port: mail.port, username: mail.username, password, from: { name, address: mail.sender } } };
}

export const mailConfigured = async () => (await findMail()).server !== null;

let last: { key: string; transport: Transporter } | undefined;

function getTransport({ host, port, username, password, strict }: MailServer) {
    const key = JSON.stringify([host, port, username, password, strict]);
    if (last?.key === key) return last.transport;
    const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: Boolean(strict && username),
        auth: username ? { user: username, pass: password ?? "" } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
    });
    last = { key, transport };
    return transport;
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

/** Sends one email. Without email settings it prints the email to the server log. `using` tries settings that aren't saved yet. */
export async function sendMail({ to, bcc, subject, lines, action, footnote }: Mail, using?: MailServer) {
    const server = using ?? (await findMail()).server;
    const text = [...lines, action && `${action.label}: ${action.url}`, footnote].filter(Boolean).join("\n\n");
    if (!server) {
        console.log(`\n[email not sent: email isn't set up]\nTo: ${[to, ...(bcc ?? [])].join(", ")}\nSubject: ${subject}\n\n${text}\n`);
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
    await getTransport(server).sendMail({
        from: server.from, to, bcc, subject: subject.replace(/[\r\n]+/g, " "), text, html,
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
