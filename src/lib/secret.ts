import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, scryptSync } from "node:crypto";

type Env = Record<string, string | undefined>;

const derived = new Map<string, string>();

/**
 * Signs sessions and protects the email password. Owners only choose a setup code, and this key is worked out from it.
 * That takes deliberate effort (scrypt), so guessing the code from a leaked signature stays slow.
 * Installations that set AUTH_SECRET keep using it.
 */
export function authSecret(env: Env = process.env) {
    if (env.AUTH_SECRET) return env.AUTH_SECRET;
    const code = env.SETUP_TOKEN || "";
    let found = derived.get(code);
    if (!found) {
        // Without a code nothing works yet, so any unguessable key will do until there is one.
        found = code ? scryptSync(code, "crescent-os/auth", 32, { N: 2 ** 15, maxmem: 64 * 1024 * 1024 }).toString("hex") : randomBytes(32).toString("hex");
        derived.set(code, found);
    }
    return found;
}

const key = (env: Env) => Buffer.from(hkdfSync("sha256", authSecret(env), "", "crescent-os/stored-passwords", 32));

/** For passwords the app must be able to use again. A copy of the database alone can't open them. */
export function lock(text: string, env: Env = process.env) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(env), iv);
    const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

/** Null when it was locked with another key, for example after the setup code changed. */
export function unlock(locked: string, env: Env = process.env) {
    try {
        const bytes = Buffer.from(locked, "base64");
        const cipher = createDecipheriv("aes-256-gcm", key(env), bytes.subarray(0, 12), { authTagLength: 16 });
        cipher.setAuthTag(bytes.subarray(12, 28));
        return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
    } catch {
        return null;
    }
}
